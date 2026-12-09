import { useEffect, useRef, useState } from 'react';
import AuthForm, { AUTH_CONFIG, AccountLink } from './account/AuthForm';
import Dashboard from './account/Dashboard';
import ProfileForm from './account/ProfileForm';
import SettingsView from './account/SettingsView';
import type { AccountView, Session } from './account/session';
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
  const [error, setError] = useState<{ view: AccountView; message: string }>();
  const [notice, setNotice] = useState<{ view: AccountView; message: string }>();
  const [email, setEmail] = useState('');
  const errorBox = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (error?.view === view && error.message) {
      errorBox.current?.focus();
    }
  }, [error, view]);

  function go(to: AccountView, message = '') {
    setError(undefined);
    setNotice(message ? { view: to, message } : undefined);
    navigate(`/${to}`);
  }

  function reportError(message: string) {
    setError(message ? { view, message } : undefined);
  }

  const user = session?.user;
  const isAuthView = view === 'masuk' || view === 'daftar';
  const isWideView = !isAuthView;
  const authConfig = isAuthView ? AUTH_CONFIG[view] : undefined;

  const title =
    authConfig?.title ??
    (view === 'dashboard'
      ? 'Dasbor Saya'
      : view === 'pengaturan'
        ? 'Pengaturan & Hub AI'
        : user?.profile
          ? 'Edit Profil & CV'
          : 'Lengkapi Profil & CV');

  const detail =
    authConfig?.detail ??
    (view === 'dashboard'
      ? 'Kelola lowongan tersimpan, rekomendasi peran, dan wilayah tujuanmu.'
      : view === 'pengaturan'
        ? 'Kelola koneksi AI pribadi, informasi akun, dan sesi masuk.'
        : 'Lengkapi data diri, domisili Jawa Barat, pendidikan, keahlian, dan teks CV untuk rekomendasi dan peluang diterima yang lebih akurat.');

  return (
    <main
      id="main-content"
      className={`tg-account${isWideView ? ' tg-account-wide' : ' tg-account-narrow'}`}
    >
      <header className="tg-account-intro">
        <h1 tabIndex={-1}>{title}</h1>
        <p>{detail}</p>
      </header>

      {notice?.view === view && notice.message && (
        <p className="tg-account-notice" role="status">
          {notice.message}
        </p>
      )}
      {error?.view === view && error.message && (
        <p className="tg-account-error" role="alert" tabIndex={-1} ref={errorBox}>
          {error.message}
        </p>
      )}

      {accountsEnabled === null ? (
        <p role="status">Memuat layanan akun…</p>
      ) : accountsEnabled === false ? (
        <div className="tg-account-work">
          <p>Layanan akun sedang tidak tersedia saat ini.</p>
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
      ) : !isAuthView ? (
        user ? (
          view === 'dashboard' ? (
            <Dashboard
              profile={user.profile}
              savedJobs={user.savedJobs}
              navigate={navigate}
              onToggleSaved={onToggleSaved}
            />
          ) : view === 'pengaturan' ? (
            <SettingsView
              user={user}
              csrf={session.csrf}
              capabilities={session.capabilities}
              navigate={navigate}
              onSessionChange={onSessionChange}
              onExit={message => {
                setEmail('');
                go('masuk', message);
              }}
              onError={reportError}
            />
          ) : (
            <ProfileForm
              initial={user.profile}
              csrf={session.csrf}
              navigate={navigate}
              onSaved={next => {
                onSessionChange(next);
                go('dashboard', 'Profil berhasil disimpan.');
              }}
              onError={reportError}
            />
          )
        ) : (
          <div className="tg-account-work">
            <p>Masuk terlebih dahulu untuk membuka halaman ini.</p>
            <AccountLink to="/masuk" navigate={navigate}>
              Masuk ke akun
            </AccountLink>
          </div>
        )
      ) : (
        <div className="tg-account-auth-single">
          <div className="tg-account-work">
            {user ? (
              <>
                <p>Kamu sudah masuk ke akun.</p>
                <AccountLink to={user.profile ? '/' : '/profil'} navigate={navigate}>
                  {user.profile ? 'Ke beranda' : 'Lengkapi profil'}
                </AccountLink>
              </>
            ) : (
              <AuthForm
                key={view}
                view={view}
                email={email}
                csrf={session.csrf}
                onDone={(next, inputEmail) => {
                  setEmail(next.user?.email ?? inputEmail);
                  onSessionChange(next);
                  if (next.user?.profile) {
                    setError(undefined);
                    setNotice(undefined);
                    navigate('/');
                  } else {
                    go('profil');
                  }
                }}
                onError={reportError}
                navigate={navigate}
              />
            )}
          </div>
        </div>
      )}
    </main>
  );
}
