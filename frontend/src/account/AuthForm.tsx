import type { FormEvent, ReactNode } from 'react';
import { validPassword, type AccountAction, type Session } from './session';

export type AccountMutationAction = Exclude<AccountAction, 'session' | 'status' | 'saved' | 'cv'>;
export type Write = (action: AccountMutationAction, body: object) => Promise<Session | undefined>;

export const AUTH_CONFIG = {
  masuk: {
    title: 'Masuk ke TalentGage',
    detail: 'Buka profil, lowongan tersimpan, dan saran peran Anda.',
    action: 'login',
    submit: 'Masuk',
  },
  daftar: {
    title: 'Buat akun',
    detail: 'Gunakan email dan kata sandi untuk membuat akun.',
    action: 'register',
    submit: 'Daftar',
  },
  verifikasi: {
    title: 'Verifikasi email',
    detail: 'Masukkan kode 8 digit untuk alamat email yang didaftarkan.',
    action: 'verify',
    submit: 'Verifikasi email',
  },
  'lupa-sandi': {
    title: 'Lupa kata sandi',
    detail: 'Masukkan email akun untuk meminta kode reset.',
    action: 'forgot',
    submit: 'Minta kode reset',
  },
  'reset-sandi': {
    title: 'Atur kata sandi baru',
    detail: 'Masukkan kode reset 8 digit dan kata sandi baru.',
    action: 'reset',
    submit: 'Simpan kata sandi baru',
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
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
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
    field.setCustomValidity('Gunakan 12 sampai 72 karakter.');
    field.reportValidity();
  }
  return false;
}

type AuthFormProps = {
  view: AuthViewKey;
  email: string;
  busy: boolean;
  write: Write;
  onDone: (action: AccountMutationAction, session: Session, email: string) => void;
  navigate: (path: string) => void;
};

export default function AuthForm({ view, email, busy, write, onDone, navigate }: AuthFormProps) {
  const config = AUTH_CONFIG[view];
  const newPassword = view === 'daftar' || view === 'reset-sandi';
  const hasCode = view === 'verifikasi' || view === 'reset-sandi';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const inputs = new FormData(form);
    const currentEmail = String(inputs.get('email') ?? '').trim();
    const password = String(inputs.get('password') ?? '');
    const passwordField = form.elements.namedItem('password');
    if (passwordField && !validatePassword(passwordField, password)) return;
    const body = {
      email: currentEmail,
      ...(hasCode && { code: String(inputs.get('code') ?? '') }),
      ...(passwordField && { password }),
    };
    const next = await write(config.action, body);
    if (next) onDone(config.action, next, currentEmail);
  }

  const link = (to: string, text: string) => <AccountLink to={to} navigate={navigate}>{text}</AccountLink>;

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
            pattern=".+[.][Tt][Ee][Ss][Tt]"
            title="Gunakan email berakhiran .test"
            aria-describedby="tg-account-email-help"
            readOnly={view === 'verifikasi'}
            required
          />
          <small id="tg-account-email-help">
            Mode lokal: pakai email berakhiran .test. Kode 8 digit tampil di terminal server dan berkas email-lokal.txt.
          </small>
        </div>

        {hasCode && (
          <label className="tg-account-field">
            {view === 'verifikasi' ? 'Kode verifikasi' : 'Kode reset'}
            <input
              className="tg-account-code"
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{8}"
              maxLength={8}
              title="Masukkan tepat 8 digit (0-9)"
              required
            />
          </label>
        )}

        {(view === 'masuk' || newPassword) && (
          <div className="tg-account-field">
            <label htmlFor="tg-account-password">
              {view === 'reset-sandi' ? 'Kata sandi baru' : 'Kata sandi'}
            </label>
            <input
              id="tg-account-password"
              name="password"
              type="password"
              autoComplete={newPassword ? 'new-password' : 'current-password'}
              maxLength={144}
              required
              aria-describedby={newPassword ? 'tg-account-password-help' : undefined}
              onInput={event => event.currentTarget.setCustomValidity('')}
            />
            {newPassword && (
              <small id="tg-account-password-help">Minimal 12 karakter, maksimal 72 karakter.</small>
            )}
          </div>
        )}

        <button className="tg-account-primary" type="submit" disabled={busy}>
          {busy ? 'Memproses…' : config.submit}
        </button>
      </form>

      <div className="tg-account-links" aria-label="Pilihan akun">
        {view === 'masuk' ? (
          <>
            {link('/lupa-sandi', 'Lupa kata sandi?')}
            {link('/daftar', 'Buat akun')}
            {link('/verifikasi', 'Sudah punya kode verifikasi?')}
          </>
        ) : (
          <>
            {link('/masuk', 'Kembali ke masuk')}
            {view === 'lupa-sandi' && link('/reset-sandi', 'Sudah punya kode reset?')}
            {view === 'reset-sandi' && link('/lupa-sandi', 'Minta kode reset lagi')}
            {view === 'verifikasi' && link('/daftar', 'Kembali ke daftar')}
          </>
        )}
      </div>
    </>
  );
}
