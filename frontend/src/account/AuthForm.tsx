import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  loginAccount,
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
    field.setCustomValidity('Kata sandi harus terdiri dari 12 hingga 72 karakter.');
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
    const passwordField = form.elements.namedItem('password');

    if (passwordField && !validatePassword(passwordField, password)) return;

    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    onError('');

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
      <form className="tg-account-form" onSubmit={submit}>
        <div className="tg-account-field">
          <label htmlFor="tg-account-email">Email</label>
          <input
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
          />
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
            id="tg-account-password"
            name="password"
            type="password"
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            maxLength={72}
            required
            aria-describedby={isRegister ? 'tg-account-password-help' : undefined}
            onInput={event => event.currentTarget.setCustomValidity('')}
          />
          {isRegister && (
            <small id="tg-account-password-help">
              Kata sandi harus terdiri dari 12 hingga 72 karakter.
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
