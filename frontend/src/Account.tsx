/// <reference types="vite/client" />
import { useEffect, useRef, useState } from 'react';
import AuthForm, {
  AUTH_CONFIG,
  AccountLink,
  type AccountMutationAction,
  type Write,
} from './account/AuthForm';
import Dashboard from './account/Dashboard';
import ProfileForm from './account/ProfileForm';
import { postAccountAction, type AccountView, type Session } from './account/session';
import './account.css';

export type { AccountView };

export type AccountProps = {
  view: AccountView;
  navigate: (path: string) => void;
  accountsEnabled: boolean | null;
  session?: Session;
  sessionError?: string;
  onRetrySession: () => void;
  onSessionChange: (next: Session) => void;
  onToggleSaved: (jobId: string) => Promise<void> | void;
};

export default function Account({
  view,
  navigate,
  accountsEnabled,
  session,
  sessionError,
  onRetrySession,
  onSessionChange,
  onToggleSaved,
}: AccountProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ view: AccountView; message: string }>();
  const [notice, setNotice] = useState<{ view: AccountView; message: string }>();
  const [email, setEmail] = useState('');
  const pending = useRef<AbortController | undefined>(undefined);
  const errorBox = useRef<HTMLParagraphElement>(null);
  const route = useRef(view);
  route.current = view;

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (error?.view === view) errorBox.current?.focus();
  }, [error, view]);

  const write: Write = async (action, body) => {
    if (!session || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const next = await postAccountAction(action, body, session.csrf, controller.signal);
      if (controller.signal.aborted) return;
      onSessionChange(next);
      if (action === 'profile' && !next.user?.profile) {
        throw new Error('Profil belum dapat dikonfirmasi tersimpan. Coba lagi.');
      }
      return route.current === view ? next : undefined;
    } catch (err) {
      if (!controller.signal.aborted && route.current === view) {
        setError({
          view,
          message: err instanceof Error ? err.message : 'Permintaan akun gagal. Coba lagi.',
        });
      }
    } finally {
      pending.current = undefined;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  function go(to: AccountView, message = '') {
    setError(undefined);
    setNotice(message ? { view: to, message } : undefined);
    navigate(`/${to}`);
  }

  function accountHome(next: Session): AccountView {
    return next.user?.profile ? 'dashboard' : 'onboarding';
  }

  function afterAuth(action: AccountMutationAction, next: Session, inputEmail: string) {
    onSessionChange(next);
    setEmail(next.user?.email ?? inputEmail);
    if (action === 'register') {
      go('verifikasi');
    } else if (action === 'forgot') {
      setEmail(inputEmail);
      go('reset-sandi', 'Jika akun terdaftar, kode reset tersedia di terminal server atau berkas email-lokal.txt.');
    } else if (action === 'reset') {
      go('masuk', 'Kata sandi baru telah disimpan. Masuk dengan kata sandi baru.');
    } else if (next.user?.verified) {
      go(accountHome(next));
    } else if (action === 'verify') {
      go('masuk', 'Email telah diverifikasi. Masuk untuk melanjutkan.');
    } else {
      go('verifikasi');
    }
  }

  const user = session?.user;
  const isProfile = view === 'onboarding' || view === 'dashboard';
  const config = isProfile ? undefined : AUTH_CONFIG[view];
  const title =
    config?.title ??
    (view === 'dashboard'
      ? 'Dasbor kerja Anda'
      : user?.profile
        ? 'Edit profil kerja'
        : 'Siapkan profil kerja');
  const detail =
    config?.detail ??
    (view === 'dashboard'
      ? 'Kelola lowongan tersimpan, saran peran, dan wilayah pilihan Anda.'
      : 'Isi peran, wilayah, dan keterampilan yang relevan lalu tinjau sebelum menyimpan.');

  return (
    <main
      id="main-content"
      className={`tg-account${isProfile ? ' tg-account-wide' : ' tg-account-narrow'}`}
    >
      <header className="tg-account-intro">
        <h1 tabIndex={-1}>{title}</h1>
        <p>{detail}</p>
      </header>

      {notice?.view === view && (
        <p className="tg-account-notice" role="status">
          {notice.message}
        </p>
      )}
      {error?.view === view && (
        <p className="tg-account-error" role="alert" tabIndex={-1} ref={errorBox}>
          {error.message}
        </p>
      )}

      {accountsEnabled === null ? (
        <p role="status">Memuat layanan akun…</p>
      ) : accountsEnabled === false ? (
        <div className="tg-account-work">
          <p>Fitur akun lokal sedang tidak aktif. Jalankan npm start untuk mengaktifkannya.</p>
          <a href="#/lowongan">Kembali ke lowongan</a>
        </div>
      ) : sessionError ? (
        <div className="tg-account-work">
          <p role="alert">{sessionError}</p>
          <button type="button" onClick={onRetrySession}>
            Muat ulang sesi
          </button>
        </div>
      ) : !session ? (
        <p role="status">Memuat sesi akun…</p>
      ) : isProfile ? (
        user?.verified ? (
          view === 'dashboard' ? (
            <Dashboard
              profile={user.profile}
              savedJobs={user.savedJobs}
              busy={busy}
              write={write}
              navigate={navigate}
              onExit={message => {
                setEmail('');
                go('masuk', message);
              }}
              onToggleSaved={onToggleSaved}
            />
          ) : (
            <ProfileForm
              initial={user.profile}
              busy={busy}
              cvEnabled={session.capabilities?.cv ?? false}
              csrf={session.csrf}
              write={write}
              navigate={navigate}
              onSaved={() => go('dashboard', 'Profil disimpan.')}
            />
          )
        ) : (
          <div className="tg-account-work">
            <p>{user ? 'Verifikasi email untuk membuka profil.' : 'Masuk terlebih dahulu untuk membuka profil.'}</p>
            <AccountLink to={user ? '/verifikasi' : '/masuk'} navigate={navigate}>
              {user ? 'Verifikasi email' : 'Masuk ke akun'}
            </AccountLink>
          </div>
        )
      ) : (
        <div className="tg-account-auth-single">
          <div className="tg-account-work">
            {user?.verified && (view === 'masuk' || view === 'daftar' || view === 'verifikasi') ? (
              <>
                <p>Anda sudah masuk.</p>
                <AccountLink to={`/${accountHome(session)}`} navigate={navigate}>
                  Lanjut ke akun
                </AccountLink>
              </>
            ) : view === 'verifikasi' && !user ? (
              <>
                <p>Masuk dengan akun yang didaftarkan sebelum memasukkan kode verifikasi.</p>
                <AccountLink to="/masuk" navigate={navigate}>
                  Masuk untuk verifikasi
                </AccountLink>
              </>
            ) : (
              <AuthForm
                key={view}
                view={view}
                email={view === 'verifikasi' ? user?.email ?? email : email || user?.email || ''}
                busy={busy}
                write={write}
                onDone={afterAuth}
                navigate={navigate}
              />
            )}
          </div>
        </div>
      )}
    </main>
  );
}
