import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Landing from './Landing';
import Account from './Account';
import Portal from './Portal';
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
  const [toast, setToast] = useState<ToastState | null>(null);

  const prior = useRef<HashRoute>(route);
  const saved = useRef<{ path: string; href: string; y: number } | null>(null);
  const mountedRef = useRef(true);
  const handledOAuthCode = useRef<string | null>(null);

  useLenisScroll(route.kind === 'landing' || route.kind === 'portal');

  function navigate(url: string) {
    location.hash = url.replace(/^#/, '');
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
        window.history.replaceState({}, '', `${window.location.pathname}#/dashboard`);
        const refreshed = await fetchSession();
        if (!mountedRef.current) return;
        setSession(refreshed);
        setToast({
          message: 'OpenRouter berhasil terhubung ke akunmu.',
          tone: 'success',
        });
        navigate('/dashboard');
      })
      .catch((error: unknown) => {
        window.history.replaceState(
          {},
          '',
          `${window.location.pathname}${window.location.hash || '#/dashboard'}`,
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
  const savedJobs = session?.user?.savedJobs ?? [];
  const savedCount = savedJobs.length;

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
            {sections.map(([key, label]) => (
              <a
                key={key}
                href={`#/${key}`}
                aria-current={activeSection === key ? 'page' : undefined}
              >
                {label}
              </a>
            ))}
          </nav>
          <nav className="public-account-nav" aria-label="Akun">
            {isSignedIn ? (
              <>
                <a
                  href="#/dashboard"
                  aria-current={
                    route.kind === 'account' && route.accountView === 'dashboard'
                      ? 'page'
                      : undefined
                  }
                >
                  Dasbor{savedCount > 0 ? ` (${savedCount})` : ''}
                </a>
                <button
                  type="button"
                  className="public-logout"
                  disabled={loggingOut}
                  onClick={handleLogout}
                >
                  Keluar
                </button>
              </>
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
          onToggleSaved={handleToggleSaved}
        />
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
      ) : (
        <Landing
          navigate={navigate}
          csrf={session?.csrf}
          savedJobs={savedJobs}
          onToggleSaved={isVerified ? handleToggleSaved : undefined}
        />
      )}

      <footer className="public-footer">
        <strong>TalentGage</strong>
        <p>Informasi lowongan dan data tenaga kerja Jawa Barat.</p>
        <a href="https://jabar.bps.go.id/">Sumber data: BPS Jawa Barat</a>
      </footer>
    </div>
  );
}
