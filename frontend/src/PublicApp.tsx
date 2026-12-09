import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Landing from './Landing';
import Account from './Account';
import Portal from './Portal';
import { ACCOUNT_TITLES, buildJobsUrl, readHashRoute, type HashRoute } from './data/constants';
import {
  fetchAccountSession,
  fetchAccountStatus,
  postAccountAction,
  type Session,
} from './account/session';
import './public.css';

const sections = [
  ['lowongan', 'Lowongan'],
  ['perusahaan', 'Perusahaan'],
  ['data-tenaga-kerja', 'Data tenaga kerja'],
] as const;

export default function PublicApp() {
  const [route, setRoute] = useState<HashRoute>(() => readHashRoute(location.hash));
  const [accountsEnabled, setAccountsEnabled] = useState<boolean | null>(null);
  const [session, setSession] = useState<Session>();
  const [sessionError, setSessionError] = useState('');
  const [sessionVersion, setSessionVersion] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);

  const prior = useRef<HashRoute>(route);
  const saved = useRef<{ path: string; href: string; y: number } | null>(null);

  function navigate(url: string) {
    location.hash = url.replace(/^#/, '');
  }

  function focusPage() {
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
  }

  useEffect(() => {
    const controller = new AbortController();
    fetchAccountStatus(controller.signal)
      .then(status => {
        if (!controller.signal.aborted) setAccountsEnabled(status.accountsEnabled);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAccountsEnabled(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (accountsEnabled !== true) return;
    const controller = new AbortController();
    setSessionError('');
    fetchAccountSession(controller.signal)
      .then(next => {
        if (!controller.signal.aborted) setSession(next);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setSessionError(
            error instanceof Error ? error.message : 'Sesi akun tidak dapat dimuat. Coba lagi.',
          );
        }
      });
    return () => controller.abort();
  }, [accountsEnabled, sessionVersion]);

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
      window.scrollTo({ top: y, behavior: 'instant' });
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
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [route]);

  async function handleToggleSaved(jobId: string) {
    if (!session?.user?.verified) return;
    const next = await postAccountAction('saved', { jobId }, session.csrf);
    setSession(next);
  }

  async function handleLogout() {
    if (!session || loggingOut) return;
    setLoggingOut(true);
    try {
      const next = await postAccountAction('logout', {}, session.csrf);
      setSession(next);
      if (route.kind === 'account') navigate('/masuk');
    } catch {
      // Sesi tetap utuh bila permintaan keluar gagal.
    } finally {
      setLoggingOut(false);
    }
  }

  const activeSection = route.kind === 'portal' ? route.view : undefined;
  const isVerified = Boolean(session?.user?.verified);
  const savedCount = session?.user?.savedJobs.length ?? 0;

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
        gajiMin: route.min,
        gajiMax: route.max,
        tanpaGaji: route.includeUnknown,
        urut: route.sort,
        tersimpan: route.savedOnly,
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
          {accountsEnabled === true && (
            <nav className="public-account-nav" aria-label="Akun">
              {isVerified ? (
                <>
                  <a
                    href="#/dashboard"
                    aria-current={
                      route.kind === 'account' && route.accountView === 'dashboard'
                        ? 'page'
                        : undefined
                    }
                  >
                    Dashboard{savedCount > 0 ? ` (${savedCount})` : ''}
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
          )}
        </div>
      </header>

      {route.kind === 'account' ? (
        <Account
          view={route.accountView}
          navigate={navigate}
          accountsEnabled={accountsEnabled}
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
          min={route.min}
          max={route.max}
          includeUnknown={route.includeUnknown}
          sort={route.sort}
          savedOnly={route.savedOnly}
          regionId={route.regionId}
          indicator={route.indicator}
          regionType={route.regionType}
          compareId={route.compareId}
          detailId={route.detailId}
          backTo={backTo}
          navigate={navigate}
          accountsEnabled={accountsEnabled}
          session={session}
          onToggleSaved={handleToggleSaved}
        />
      ) : route.kind === 'not-found' ? (
        <main id="main-content" className="tg-not-found" lang="id">
          <h1 tabIndex={-1}>Halaman tidak ditemukan</h1>
          <p>Alamat yang Anda buka tidak tersedia di TalentGage.</p>
          <div className="tg-not-found-links">
            <a href="#/">Ke beranda</a>
            <a href="#/lowongan">Buka katalog lowongan</a>
            <a href="#/data-tenaga-kerja">Lihat data tenaga kerja</a>
          </div>
        </main>
      ) : (
        <Landing navigate={navigate} />
      )}

      <footer className="public-footer">
        <strong>TalentGage</strong>
        <p>Informasi lowongan dan data tenaga kerja Jawa Barat.</p>
        <a href="https://jabar.bps.go.id/">Sumber data: BPS Jawa Barat</a>
      </footer>
    </div>
  );
}
