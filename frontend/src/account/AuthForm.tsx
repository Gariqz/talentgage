import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  PASSWORD_ERROR_MESSAGE,
  loginAccount,
  passwordValidationError,
  registerAccount,
  validPassword,
  type Session,
} from './session';

export const AUTH_CONFIG = {
  masuk: {
    title: 'Masuk ke TalentGage',
    detail: 'Akses profil, lowongan tersimpan, dan rekomendasi kariermu.',
    submit: 'Masuk',
  },
  daftar: {
    title: 'Buat akun baru',
    detail: 'Daftar dengan email untuk menyimpan lowongan dan melengkapi profilmu.',
    submit: 'Daftar',
  },
} as const;

export type AuthViewKey = keyof typeof AUTH_CONFIG;

export function AccountLink({
  to,
  navigate,
  className,
  children,
}: {
  to: string;
  navigate: (path: string) => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={`#${to}`}
      className={className}
      onClick={event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
          return;
        }
        event.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

export function validatePassword(field: Element | RadioNodeList | null, password: string): boolean {
  if (validPassword(password)) return true;
  if (field instanceof HTMLInputElement) {
    field.setCustomValidity(PASSWORD_ERROR_MESSAGE);
    field.reportValidity();
  }
  return false;
}

type AuthFormProps = {
  view: AuthViewKey;
  email: string;
  csrf: string;
  onDone: (session: Session, email: string) => void;
  onError: (message: string) => void;
  navigate: (path: string) => void;
};

export default function AuthForm({
  view,
  email,
  csrf,
  onDone,
  onError,
  navigate,
}: AuthFormProps) {
  const config = AUTH_CONFIG[view];
  const isRegister = view === 'daftar';
  const [busy, setBusy] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => {
    pending.current?.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;

    const form = event.currentTarget;
    const inputs = new FormData(form);
    const currentEmail = String(inputs.get('email') ?? '').trim();
    const password = String(inputs.get('password') ?? '');
    const name = String(inputs.get('name') ?? '').trim();

    setEmailError('');
    setPasswordError('');
    onError('');

    if (!currentEmail) {
      const message = 'Email wajib diisi.';
      setEmailError(message);
      onError(message);
      emailRef.current?.focus();
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(currentEmail)) {
      const message = 'Masukkan alamat email yang valid.';
      setEmailError(message);
      onError(message);
      emailRef.current?.focus();
      return;
    }

    if (isRegister) {
      const pwError = passwordValidationError(password);
      if (pwError) {
        setPasswordError(pwError);
        onError(pwError);
        passwordRef.current?.focus();
        return;
      }
    } else if (!password.trim()) {
      const message = 'Kata sandi wajib diisi.';
      setPasswordError(message);
      onError(message);
      passwordRef.current?.focus();
      return;
    }

    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);

    try {
      const next = isRegister
        ? await registerAccount(
            {
              email: currentEmail,
              password,
              ...(name ? { name } : {}),
            },
            csrf,
            controller.signal,
          )
        : await loginAccount(
            {
              email: currentEmail,
              password,
            },
            csrf,
            controller.signal,
          );

      if (!controller.signal.aborted) {
        onDone(next, currentEmail);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        onError(
          err instanceof Error
            ? err.message
            : 'Permintaan akun gagal. Silakan coba lagi.',
        );
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <>
      <form className="tg-account-form" onSubmit={submit} noValidate>
        <div className="tg-account-field">
          <label htmlFor="tg-account-email">Email</label>
          <input
            ref={emailRef}
            id="tg-account-email"
            name="email"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={email}
            maxLength={254}
            placeholder="nama@email.com"
            required
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? 'tg-account-email-error' : undefined}
            onInput={() => {
              if (emailError) setEmailError('');
            }}
          />
          {emailError && (
            <small id="tg-account-email-error" style={{ color: 'var(--account-danger)' }}>
              {emailError}
            </small>
          )}
        </div>

        {isRegister && (
          <div className="tg-account-field">
            <label htmlFor="tg-account-name">Nama lengkap (opsional)</label>
            <input
              id="tg-account-name"
              name="name"
              type="text"
              autoComplete="name"
              maxLength={100}
              placeholder="Misalnya: Raka Pratama"
            />
          </div>
        )}

        <div className="tg-account-field">
          <label htmlFor="tg-account-password">Kata sandi</label>
          <input
            ref={passwordRef}
            id="tg-account-password"
            name="password"
            type="password"
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            maxLength={72}
            required
            aria-invalid={passwordError ? true : undefined}
            aria-describedby={
              [
                isRegister ? 'tg-account-password-help' : '',
                passwordError ? 'tg-account-password-error' : '',
              ]
                .filter(Boolean)
                .join(' ') || undefined
            }
            onInput={() => {
              if (passwordError) setPasswordError('');
            }}
          />
          {isRegister && (
            <small id="tg-account-password-help">
              Minimal 8 karakter (hingga 72 karakter).
            </small>
          )}
          {passwordError && (
            <small id="tg-account-password-error" style={{ color: 'var(--account-danger)' }}>
              {passwordError}
            </small>
          )}
        </div>

        <button className="tg-account-primary" type="submit" disabled={busy}>
          {busy ? 'Memproses…' : config.submit}
        </button>
      </form>

      <div className="tg-account-links" aria-label="Pilihan akun">
        {view === 'masuk' ? (
          <AccountLink to="/daftar" navigate={navigate}>
            Buat akun baru
          </AccountLink>
        ) : (
          <AccountLink to="/masuk" navigate={navigate}>
            Sudah punya akun? Masuk
          </AccountLink>
        )}
      </div>
    </>
  );
}
