import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Landing from './Landing';
import AuthenticatedHome from './AuthenticatedHome';
import Account from './Account';
import Portal from './Portal';
import Subscription from './Subscription';
import TeamPage from './TeamPage';
import GagiChatWidget from './components/GagiChatWidget';
import {
  CareerPortalIcon,
  LogoutIcon,
  SettingsGearIcon,
  SparkleAiIcon,
  UserProfileIcon,
} from './components/BrandIcons';
import { ACCOUNT_TITLES, buildJobsUrl, readHashRoute, type HashRoute } from './data/constants';
import {
  exchangeOpenRouterCode,
  fetchSession,
  logoutAccount,
  toggleSavedJob,
  type Session,
} from './account/session';
import { scrollInstant, useLenisScroll } from './motion/useMotion';
import './public.css';

function getInitials(name: string, email: string): string {
  const cleanName = name.trim();
  if (cleanName) {
    const parts = cleanName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
    }
    return cleanName.slice(0, 2).toUpperCase();
  }
  const prefix = email.split('@')[0]?.trim() ?? '';
  return prefix ? prefix.slice(0, 2).toUpperCase() : 'TG';
}

const sections = [
  ['lowongan', 'Lowongan'],
  ['perusahaan', 'Perusahaan'],
  ['data-tenaga-kerja', 'Data tenaga kerja'],
] as const;

type ToastState = {
  message: string;
  tone: 'success' | 'error';
};

export default function PublicApp() {
  const [route, setRoute] = useState<HashRoute>(() => readHashRoute(location.hash));
  const [session, setSession] = useState<Session>();
  const [sessionError, setSessionError] = useState('');
  const [sessionVersion, setSessionVersion] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [chatOpenTrigger, setChatOpenTrigger] = useState(0);

  const prior = useRef<HashRoute>(route);
  const saved = useRef<{ path: string; href: string; y: number } | null>(null);
  const mountedRef = useRef(true);
  const handledOAuthCode = useRef<string | null>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const profileTriggerRef = useRef<HTMLButtonElement>(null);

  useLenisScroll(true);

  function navigate(url: string) {
    location.hash = url.replace(/^#/, '');
  }

  async function refreshSession() {
    const next = await fetchSession();
    if (mountedRef.current) {
      setSession(next);
    }
  }

  function focusPage() {
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setSessionError('');
    fetchSession(controller.signal)
      .then(next => {
        if (!controller.signal.aborted) setSession(next);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setSessionError(
            error instanceof Error && error.message
              ? error.message
              : 'Status masuk belum bisa dimuat. Coba muat ulang halaman.',
          );
        }
      });
    return () => controller.abort();
  }, [sessionVersion]);

  useEffect(() => {
    if (!session?.csrf) return;
    const code = new URLSearchParams(window.location.search).get('code');
    if (!code || handledOAuthCode.current === code) return;
    handledOAuthCode.current = code;

    void exchangeOpenRouterCode(code, session.csrf)
      .then(async () => {
        window.history.replaceState({}, '', `${window.location.pathname}#/pengaturan`);
        const refreshed = await fetchSession();
        if (!mountedRef.current) return;
        setSession(refreshed);
        setToast({
          message: 'OpenRouter berhasil terhubung ke akunmu.',
          tone: 'success',
        });
        navigate('/pengaturan');
      })
      .catch((error: unknown) => {
        window.history.replaceState(
          {},
          '',
          `${window.location.pathname}${window.location.hash || '#/pengaturan'}`,
        );
        if (!mountedRef.current) return;
        setToast({
          message:
            error instanceof Error && error.message
              ? error.message
              : 'Otorisasi OpenRouter belum dapat diselesaikan.',
          tone: 'error',
        });
      });
  }, [session?.csrf]);

  useEffect(() => {
    setProfileMenuOpen(false);
  }, [route.path]);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProfileMenuOpen(false);
        profileTriggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const onHash = () => {
      const next = readHashRoute(location.hash);
      const old = prior.current;
      if (
        next.kind === 'portal' &&
        next.detailId &&
        old.kind === 'portal' &&
        !old.detailId &&
        old.view === next.view
      ) {
        saved.current = { path: old.path, href: `#${next.path}`, y: window.scrollY };
      }
      setRoute(next);
    };
    const scrollRestoration = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    window.addEventListener('hashchange', onHash);
    return () => {
      history.scrollRestoration = scrollRestoration;
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  useLayoutEffect(() => {
    const sectionLabel =
      route.kind === 'portal' ? sections.find(([key]) => key === route.view)?.[1] : undefined;
    document.title =
      route.kind === 'landing'
        ? 'TalentGage | Lowongan & Data Kerja Jawa Barat'
        : route.kind === 'portal' && sectionLabel
          ? `${sectionLabel} | TalentGage`
          : route.kind === 'account'
            ? `${ACCOUNT_TITLES[route.accountView]} | TalentGage`
            : route.kind === 'subscription'
              ? 'Langganan | TalentGage'
              : route.kind === 'team'
                ? 'Tim Pengembang | TalentGage'
                : 'Halaman tidak ditemukan | TalentGage';

    const old = prior.current;
    prior.current = route;
    if (route.path === old.path) return;

    if (
      old.kind === 'portal' &&
      old.detailId &&
      route.kind === 'portal' &&
      !route.detailId &&
      route.path === saved.current?.path
    ) {
      const { href, y } = saved.current;
      const link = [...document.querySelectorAll<HTMLAnchorElement>('main a[href]')].find(
        a => a.getAttribute('href') === href,
      );
      if (link) link.focus({ preventScroll: true });
      else focusPage();
      scrollInstant(y);
      return;
    }

    const viewChanged =
      old.kind !== route.kind ||
      (route.kind === 'portal' &&
        old.kind === 'portal' &&
        (old.view !== route.view || old.detailId !== route.detailId)) ||
      (route.kind === 'account' &&
        old.kind === 'account' &&
        old.accountView !== route.accountView) ||
      (route.kind === 'subscription' &&
        old.kind === 'subscription' &&
        old.plan !== route.plan) ||
      (route.kind === 'not-found' && old.kind === 'not-found' && old.path !== route.path);

    if (viewChanged) {
      focusPage();
      scrollInstant(0);
    }
  }, [route]);

  async function handleToggleSaved(jobId: string) {
    if (!session?.user?.verified) return;
    const next = await toggleSavedJob(jobId, session.csrf);
    setSession(next);
  }

  async function handleLogout() {
    if (!session || loggingOut) return;
    setLoggingOut(true);
    try {
      const next = await logoutAccount(session.csrf);
      setSession(next);
      if (route.kind === 'account') navigate('/masuk');
    } catch {
      // Sesi tetap utuh bila permintaan keluar gagal.
    } finally {
      setLoggingOut(false);
    }
  }

  const activeSection = route.kind === 'portal' ? route.view : undefined;
  const isSignedIn = Boolean(session?.user);
  const isVerified = Boolean(session?.user?.verified);
  const isPro = Boolean(session?.user?.subscription?.isPro);
  const autoAiSeeker =
    route.kind === 'portal' &&
    route.view === 'lowongan' &&
    new URLSearchParams(route.path.split('?')[1] ?? '').get('ai') === '1';
  const savedJobs = session?.user?.savedJobs ?? [];
  const savedCount = savedJobs.length;
  const signedInUser = session?.user ?? null;
  const userDisplayName =
    signedInUser?.name?.trim() || signedInUser?.email?.split('@')[0] || 'Akun Saya';
  const userInitials = signedInUser
    ? getInitials(signedInUser.name, signedInUser.email)
    : 'TG';

  let backTo: string | undefined;
  if (route.kind === 'portal' && route.detailId) {
    if (saved.current && saved.current.path.startsWith(`/${route.view}`)) {
      backTo = saved.current.path;
    } else if (route.view === 'perusahaan') {
      backTo = '/perusahaan';
    } else {
      backTo = buildJobsUrl({
        q: route.query,
        lokasi: route.placement,
        pendidikan: route.education,
        pengalaman: route.experience,
        perusahaan: route.company,
        workMode: route.workMode,
        employmentType: route.employmentType,
        gajiMin: route.min,
        gajiMax: route.max,
        tanpaGaji: route.includeUnknown,
        urut: route.sort,
        tersimpan: route.savedOnly,
        page: route.page,
      });
    }
  }

  return (
    <div className="public-shell">
      <a
        className="public-skip"
        href="#main-content"
        onClick={event => {
          event.preventDefault();
          focusPage();
          document
            .querySelector('main h1')
            ?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        }}
      >
        Lewati ke konten
      </a>
      <header className="public-header">
        <div className="public-header-content">
          <a
            className="public-brand"
            href="#/"
            aria-label="TalentGage, beranda"
            aria-current={route.kind === 'landing' ? 'page' : undefined}
          >
            <img src="/brand/talentgage-lab.svg" alt="" width="36" height="36" />
            TalentGage
          </a>
          <nav aria-label="Navigasi utama">
            {isSignedIn && (
              <a
                href="#/"
                aria-current={route.kind === 'landing' ? 'page' : undefined}
              >
                Beranda
              </a>
            )}
            {sections.map(([key, label]) => (
              <a
                key={key}
                href={`#/${key}`}
                aria-current={activeSection === key ? 'page' : undefined}
              >
                {label}
              </a>
            ))}
            <a
              href="#/langganan"
              aria-current={route.kind === 'subscription' ? 'page' : undefined}
            >
              <span>Langganan</span>
              {isPro && (
                <span className="tg-nav-pro-badge">Pro</span>
              )}
            </a>
            <a
              href="#/tim"
              aria-current={route.kind === 'team' ? 'page' : undefined}
            >
              Tim
            </a>
          </nav>
          <nav className="public-account-nav" aria-label="Akun">
            {isSignedIn && signedInUser ? (
              <div className="tg-profile-menu" ref={profileMenuRef}>
                <button
                  ref={profileTriggerRef}
                  type="button"
                  className="tg-profile-trigger"
                  aria-expanded={profileMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setProfileMenuOpen(open => !open)}
                >
                  <span className="tg-profile-avatar" aria-hidden="true">
                    {userInitials}
                  </span>
                  <span className="tg-profile-name">{userDisplayName}</span>
                </button>
                {profileMenuOpen && (
                  <div className="tg-profile-dropdown" role="menu" aria-label="Menu akun">
                    <a
                      href="#/dashboard"
                      role="menuitem"
                      className="tg-profile-item"
                      onClick={() => setProfileMenuOpen(false)}
                    >
                      <CareerPortalIcon size={16} />
                      <span>Dasbor &amp; Tersimpan</span>
                      {savedCount > 0 && (
                        <span className="tg-profile-badge">{savedCount}</span>
                      )}
                    </a>
                    <a
                      href="#/profil"
                      role="menuitem"
                      className="tg-profile-item"
                      onClick={() => setProfileMenuOpen(false)}
                    >
                      <UserProfileIcon size={16} />
                      <span>Edit Profil &amp; CV</span>
                    </a>
                    <a
                      href="#/pengaturan"
                      role="menuitem"
                      className="tg-profile-item"
                      onClick={() => setProfileMenuOpen(false)}
                    >
                      <SettingsGearIcon size={16} />
                      <span>Pengaturan &amp; Hub AI</span>
                    </a>
                    <a
                      href="#/langganan"
                      role="menuitem"
                      className="tg-profile-item"
                      aria-current={route.kind === 'subscription' ? 'page' : undefined}
                      onClick={() => setProfileMenuOpen(false)}
                    >
                      <SparkleAiIcon size={16} />
                      <span>Langganan</span>
                      <span
                        className={`tg-profile-badge${
                          signedInUser.subscription.isPro ? ' is-pro' : ''
                        }`}
                      >
                        {signedInUser.subscription.planName}
                      </span>
                    </a>
                    <button
                      type="button"
                      role="menuitem"
                      className="tg-profile-item tg-profile-item--danger"
                      disabled={loggingOut}
                      onClick={() => {
                        setProfileMenuOpen(false);
                        void handleLogout();
                      }}
                    >
                      <LogoutIcon size={16} />
                      <span>{loggingOut ? 'Keluar…' : 'Keluar'}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <a
                  href="#/masuk"
                  aria-current={
                    route.kind === 'account' && route.accountView === 'masuk'
                      ? 'page'
                      : undefined
                  }
                >
                  Masuk
                </a>
                <a
                  href="#/daftar"
                  aria-current={
                    route.kind === 'account' && route.accountView === 'daftar'
                      ? 'page'
                      : undefined
                  }
                >
                  Daftar
                </a>
              </>
            )}
          </nav>
        </div>
      </header>

      {toast && (
        <div
          className={`public-toast${toast.tone === 'error' ? ' is-error' : ''}`}
          data-tone={toast.tone}
          role="status"
        >
          <span>{toast.message}</span>
          <button type="button" onClick={() => setToast(null)}>
            Tutup
          </button>
        </div>
      )}

      {route.kind === 'account' ? (
        <Account
          view={route.accountView}
          navigate={navigate}
          accountsEnabled={true}
          session={session}
          sessionError={sessionError || undefined}
          onRetrySession={() => {
            setSessionError('');
            setSessionVersion(count => count + 1);
          }}
          onSessionChange={setSession}
          onToggleSaved={handleToggleSaved}
        />
      ) : route.kind === 'portal' ? (
        <Portal
          view={route.view}
          query={route.query}
          placement={route.placement}
          education={route.education}
          experience={route.experience}
          company={route.company}
          workMode={route.workMode}
          employmentType={route.employmentType}
          min={route.min}
          max={route.max}
          includeUnknown={route.includeUnknown}
          sort={route.sort}
          savedOnly={route.savedOnly}
          page={route.page}
          regionId={route.regionId}
          indicator={route.indicator}
          regionType={route.regionType}
          compareId={route.compareId}
          detailId={route.detailId}
          backTo={backTo}
          navigate={navigate}
          accountsEnabled={true}
          loggedIn={isVerified}
          savedJobs={savedJobs}
          csrf={session?.csrf}
          userProfile={session?.user?.profile ?? null}
          age={route.usia}
          gender={route.jenisKelamin}
          isPro={isPro}
          autoAiSeeker={autoAiSeeker}
          onToggleSaved={handleToggleSaved}
        />
      ) : route.kind === 'subscription' ? (
        <Subscription
          user={session?.user ?? null}
          csrf={session?.csrf ?? ''}
          initialPlan={route.plan}
          navigate={navigate}
          onSessionRefresh={refreshSession}
          onOpenChat={() => setChatOpenTrigger(c => c + 1)}
        />
      ) : route.kind === 'team' ? (
        <TeamPage navigate={navigate} />
      ) : route.kind === 'not-found' ? (
        <main id="main-content" className="tg-not-found" lang="id">
          <h1 tabIndex={-1}>Halaman tidak ditemukan</h1>
          <p>Halaman ini tidak tersedia atau sudah dipindahkan.</p>
          <div className="tg-not-found-links">
            <a href="#/lowongan">Cari lowongan</a>
            <a href="#/">Ke beranda</a>
            <a href="#/data-tenaga-kerja">Lihat data tenaga kerja</a>
          </div>
        </main>
      ) : isSignedIn && session?.user ? (
        <AuthenticatedHome
          user={session.user}
          csrf={session.csrf}
          capabilities={session.capabilities}
          onToggleSaved={isVerified ? handleToggleSaved : undefined}
          onSessionChange={setSession}
          isPro={isPro}
          navigate={navigate}
        />
      ) : (
        <Landing
          navigate={navigate}
          csrf={session?.csrf}
          savedJobs={savedJobs}
          isPro={isPro}
          onToggleSaved={isVerified ? handleToggleSaved : undefined}
        />
      )}

      <footer className="public-footer">
        <strong>TalentGage</strong>
        <p>Informasi lowongan dan data tenaga kerja Jawa Barat.</p>
        <span
          style={{
            marginInlineStart: 'auto',
            display: 'inline-flex',
            flexWrap: 'wrap',
            gap: '0.35rem 1.25rem',
          }}
        >
          <a href="#/tim" style={{ marginInlineStart: 0 }}>
            Tim Pengembang
          </a>
          <a href="https://jabar.bps.go.id/" style={{ marginInlineStart: 0 }}>
            Sumber data: BPS Jawa Barat
          </a>
        </span>
      </footer>

      <GagiChatWidget
        user={session?.user ?? null}
        csrf={session?.csrf ?? ''}
        navigate={navigate}
        openTrigger={chatOpenTrigger}
      />
    </div>
  );
}
