use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use argon2::password_hash::rand_core::OsRng as ArgonOsRng;
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use base64::engine::general_purpose::{STANDARD as BASE64_STD, URL_SAFE_NO_PAD};
use base64::Engine;
use rand::rngs::OsRng;
use rand::RngCore;
use sha2::{Digest, Sha256};

#[cfg(unix)]
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};

const NONCE_LEN: usize = 12;

/// Loads the 32-byte AES master key from `data_dir/.master.key`, or creates one with mode 0600.
pub fn load_or_create_master_key(data_dir: &Path) -> Result<[u8; 32], String> {
    if !data_dir.exists() {
        fs::create_dir_all(data_dir)
            .map_err(|e| format!("Gagal membuat direktori data: {}", e))?;
        #[cfg(unix)]
        {
            let _ = fs::set_permissions(data_dir, fs::Permissions::from_mode(0o700));
        }
    }

    let key_path = data_dir.join(".master.key");
    if key_path.exists() {
        #[cfg(unix)]
        {
            let _ = fs::set_permissions(&key_path, fs::Permissions::from_mode(0o600));
        }
        let raw = fs::read(&key_path)
            .map_err(|e| format!("Gagal membaca berkas kunci enkripsi: {}", e))?;

        if raw.len() == 32 {
            let mut key = [0u8; 32];
            key.copy_from_slice(&raw);
            return Ok(key);
        }

        let text = String::from_utf8(raw)
            .map_err(|_| "Format berkas kunci enkripsi tidak valid.".to_string())?;
        let trimmed = text.trim();
        if trimmed.len() == 64 {
            let decoded = hex::decode(trimmed)
                .map_err(|_| "Isi hex berkas kunci enkripsi tidak valid.".to_string())?;
            let mut key = [0u8; 32];
            key.copy_from_slice(&decoded);
            return Ok(key);
        }
        return Err("Panjang berkas kunci enkripsi tidak sesuai.".to_string());
    }

    let mut key = [0u8; 32];
    OsRng.fill_bytes(&mut key);
    let hex_key = format!("{}\n", hex::encode(key));

    let mut opts = OpenOptions::new();
    opts.write(true).create_new(true);
    #[cfg(unix)]
    {
        opts.mode(0o600);
    }

    match opts.open(&key_path) {
        Ok(mut file) => {
            file.write_all(hex_key.as_bytes())
                .map_err(|e| format!("Gagal menulis berkas kunci enkripsi: {}", e))?;
            Ok(key)
        }
        Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => {
            load_or_create_master_key(data_dir)
        }
        Err(err) => Err(format!("Gagal membuat berkas kunci enkripsi: {}", err)),
    }
}

/// Encrypts a UTF-8 secret with AES-256-GCM using a random 12-byte nonce, returning base64(nonce || ciphertext).
pub fn encrypt_secret(key: &[u8; 32], plaintext: &str) -> Result<String, String> {
    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|_| "Kunci enkripsi tidak valid.".to_string())?;

    let mut nonce_bytes = [0u8; NONCE_LEN];
    OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);

    let ciphertext = cipher
        .encrypt(nonce, plaintext.as_bytes())
        .map_err(|_| "Gagal mengenkripsi kredensial.".to_string())?;

    let mut combined = Vec::with_capacity(NONCE_LEN + ciphertext.len());
    combined.extend_from_slice(&nonce_bytes);
    combined.extend_from_slice(&ciphertext);
    Ok(BASE64_STD.encode(combined))
}

/// Decrypts a base64(nonce || ciphertext) payload created by `encrypt_secret`.
pub fn decrypt_secret(key: &[u8; 32], encoded: &str) -> Result<String, String> {
    let combined = BASE64_STD
        .decode(encoded.trim())
        .map_err(|_| "Format kredensial terenkripsi tidak valid.".to_string())?;

    if combined.len() <= NONCE_LEN {
        return Err("Data kredensial terenkripsi tidak lengkap.".to_string());
    }

    let (nonce_bytes, ciphertext) = combined.split_at(NONCE_LEN);
    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|_| "Kunci enkripsi tidak valid.".to_string())?;
    let nonce = Nonce::from_slice(nonce_bytes);

    let plaintext = cipher
        .decrypt(nonce, ciphertext)
        .map_err(|_| "Gagal mendekripsi kredensial.".to_string())?;

    String::from_utf8(plaintext)
        .map_err(|_| "Hasil dekripsi bukan teks UTF-8 yang valid.".to_string())
}

/// Hashes a password with Argon2id inside `tokio::task::spawn_blocking`.
pub async fn hash_password(password: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let salt = SaltString::generate(&mut ArgonOsRng);
        let argon2 = Argon2::default();
        argon2
            .hash_password(password.as_bytes(), &salt)
            .map(|h| h.to_string())
            .map_err(|_| "Gagal memproses kata sandi.".to_string())
    })
    .await
    .map_err(|_| "Gagal menjalankan tugas keamanan kata sandi.".to_string())?
}

/// Verifies a password against an Argon2id PHC string inside `tokio::task::spawn_blocking`.
pub async fn verify_password(password: String, hash: String) -> Result<bool, String> {
    tokio::task::spawn_blocking(move || {
        let parsed = PasswordHash::new(&hash)
            .map_err(|_| "Format hash kata sandi tidak valid.".to_string())?;
        match Argon2::default().verify_password(password.as_bytes(), &parsed) {
            Ok(()) => Ok(true),
            Err(argon2::password_hash::Error::Password) => Ok(false),
            Err(_) => Err("Gagal memverifikasi kata sandi.".to_string()),
        }
    })
    .await
    .map_err(|_| "Gagal menjalankan tugas verifikasi kata sandi.".to_string())?
}

/// Generates `bytes` cryptographically secure random bytes encoded as lowercase hex.
pub fn random_hex(bytes: usize) -> String {
    let mut buf = vec![0u8; bytes];
    OsRng.fill_bytes(&mut buf);
    hex::encode(buf)
}

/// Generates an RFC 7636 PKCE `(code_verifier, code_challenge)` pair using S256 without padding.
pub fn generate_pkce_pair() -> (String, String) {
    let mut verifier_bytes = [0u8; 32];
    OsRng.fill_bytes(&mut verifier_bytes);
    let verifier = URL_SAFE_NO_PAD.encode(verifier_bytes);

    let mut hasher = Sha256::new();
    hasher.update(verifier.as_bytes());
    let challenge_digest = hasher.finalize();
    let challenge = URL_SAFE_NO_PAD.encode(challenge_digest);

    (verifier, challenge)
}

/// Masks an API key or secret token for display (e.g. `"sk-o...1a2b"`).
pub fn mask_key(key: &str) -> String {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() <= 8 {
        return "****".to_string();
    }
    let prefix: String = chars.iter().take(4).collect();
    let suffix: String = chars.iter().skip(chars.len() - 4).collect();
    format!("{}...{}", prefix, suffix)
}
