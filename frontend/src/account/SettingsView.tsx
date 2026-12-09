import { useState, type FormEvent } from 'react';
import AiSettings from './AiSettings';
import { AccountLink } from './AuthForm';
import {
  deleteAccount,
  logoutAccount,
  type AuthUser,
  type Capabilities,
  type Session,
} from './session';

type SettingsViewProps = {
  user: AuthUser;
  csrf: string;
  capabilities?: Capabilities;
  navigate: (path: string) => void;
  onSessionChange: (next: Session) => void;
  onExit: (message: string) => void;
  onError: (message: string) => void;
};

export default function SettingsView({
  user,
  csrf,
  capabilities,
  navigate,
  onSessionChange,
  onExit,
  onError,
}: SettingsViewProps) {
  const [busy, setBusy] = useState(false);

  async function handleLogout() {
    if (busy) return;
    setBusy(true);
    onError('');
    try {
      const next = await logoutAccount(csrf);
      onSessionChange(next);
      onExit('Kamu telah keluar dari akun.');
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Gagal keluar dari sesi akun. Silakan coba lagi.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const form = event.currentTarget;
    const password = String(new FormData(form).get('password') ?? '');
    if (!password.trim()) {
      onError('Masukkan kata sandi untuk mengonfirmasi penghapusan akun.');
      return;
    }

    setBusy(true);
    onError('');
    try {
      const next = await deleteAccount(password, csrf);
      onSessionChange(next);
      onExit('Akun telah dihapus.');
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Akun belum dapat dihapus saat ini.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      <section className="tg-account-work" aria-labelledby="tg-settings-account-heading">
        <h2 id="tg-settings-account-heading">Informasi Akun</h2>
        <dl className="tg-account-summary">
          <div>
            <dt>Nama</dt>
            <dd>{user.name || 'Belum diisi'}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{user.email}</dd>
          </div>
          <div>
            <dt>Status profil</dt>
            <dd>{user.profile ? 'Sudah diisi' : 'Belum dilengkapi'}</dd>
          </div>
        </dl>
        <div className="tg-account-actions" style={{ marginTop: '1rem' }}>
          <AccountLink to="/profil" navigate={navigate}>
            Edit Profil &amp; CV
          </AccountLink>
          <AccountLink to="/dashboard" navigate={navigate}>
            Lihat Dasbor
          </AccountLink>
        </div>
      </section>

      <AiSettings
        csrf={csrf}
        capabilities={capabilities}
        onSessionChange={onSessionChange}
      />

      <section className="tg-account-work" aria-labelledby="tg-settings-session-heading">
        <h2 id="tg-settings-session-heading">Sesi &amp; Keamanan Akun</h2>
        <p className="tg-account-status" style={{ marginTop: '.35rem' }}>
          Keluar dari perangkat ini atau hapus akun beserta data profil yang tersimpan.
        </p>

        <div className="tg-account-actions" style={{ marginTop: '1rem' }}>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleLogout()}
          >
            {busy ? 'Memproses…' : 'Keluar dari akun'}
          </button>
        </div>

        <div className="tg-account-footer-links">
          <details className="tg-account-delete">
            <summary>Hapus akun permanen</summary>
            <form className="tg-account-form" onSubmit={handleDelete} noValidate>
              <p>
                Penghapusan akun dan profil tidak bisa dibatalkan. Masukkan kata sandi untuk mengonfirmasi.
              </p>
              <label className="tg-account-field">
                Kata sandi
                <input
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  maxLength={72}
                  required
                />
              </label>
              <button className="tg-account-danger" type="submit" disabled={busy}>
                Hapus akun permanen
              </button>
            </form>
          </details>
        </div>
      </section>
    </div>
  );
}
