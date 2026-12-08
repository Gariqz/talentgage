import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Landing from './Landing';
import Account from './Account';
import Portal from './Portal';
import './public.css';

const sections = [
  ['lowongan', 'Lowongan'], ['perusahaan', 'Perusahaan'], ['data-tenaga-kerja', 'Data tenaga kerja'],
] as const;

const accountTitles = { masuk: 'Masuk', daftar: 'Daftar', verifikasi: 'Verifikasi email', 'lupa-sandi': 'Lupa kata sandi', 'reset-sandi': 'Atur ulang kata sandi', onboarding: 'Profil kerja', dashboard: 'Dashboard' } as const;
type AccountView = keyof typeof accountTitles;

function readRoute() {
  const [path, search] = location.hash.slice(1).split('?', 2);
  const match = /^\/(lowongan|perusahaan|data-tenaga-kerja)(?:\/([a-z0-9-]+))?\/?$/.exec(path);
  const view = match?.[1];
  const detailId = view === 'lowongan' ? match?.[2] : undefined;
  const accountPath = /^\/([a-z-]+)\/?$/.exec(path)?.[1];
  const accountView = accountPath && Object.hasOwn(accountTitles, accountPath) ? accountPath as AccountView : undefined;
  const params = new URLSearchParams(search);
  const query = params.get('q')?.slice(0, 100) ?? '';
  const placement = params.get('lokasi')?.slice(0, 64);
  const region = params.get('wilayah') ?? '';
  const regionId = /^32(?:0[1-9]|1[0-8]|7[1-9])$/.test(region) ? region : undefined;
  const indicator = params.get('indikator') === 'employed' ? 'employed' as const : 'tpt' as const;
  return { path: path + (search === undefined ? '' : `?${search}`), view, detailId, query, accountView, placement, regionId, indicator };
}

export default function PublicApp() {
  const [route, setRoute] = useState(readRoute);
  const prior = useRef(route);
  const saved = useRef<{ path: string; href: string; y: number } | null>(null);
  const section = sections.find(([key]) => key === route.view);
  function navigate(url: string) { location.hash = url.replace(/^#/, ''); }
  function focusPage() { document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true }); }

  useEffect(() => {
    const onHash = () => {
      const next = readRoute();
      const old = prior.current;
      if (next.view === 'lowongan' && next.detailId && old.view === 'lowongan' && !old.detailId) {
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
    document.title = route.accountView ? `${accountTitles[route.accountView]} — TalentGage` : section ? `${section[1]} Jawa Barat — TalentGage` : 'TalentGage — Cari kerja di Jawa Barat';
    const old = prior.current;
    prior.current = route;
    if (route.path === old.path) return;
    if (old.detailId && route.path === saved.current?.path) {
      const { href, y } = saved.current;
      const link = [...document.querySelectorAll<HTMLAnchorElement>('main a[href]')].find(a => a.getAttribute('href') === href);
      if (link) link.focus({ preventScroll: true });
      else focusPage();
      window.scrollTo({ top: y, behavior: 'instant' });
    } else if (old.view !== route.view || old.detailId !== route.detailId || old.accountView !== route.accountView || old.placement !== route.placement) {
      focusPage();
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [route, section]);

  return <div className="public-shell">
    <a className="public-skip" href="#main-content" onClick={event => {
      event.preventDefault();
      focusPage();
      document.querySelector('main h1')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }}>Lewati ke konten</a>
    <header className="public-header"><div className="public-header-content">
      <a className="public-brand" href="#/" aria-label="TalentGage, beranda" aria-current={!section && !route.accountView ? 'page' : undefined}>
        <img src="/brand/talentgage-lab.svg" alt="" width="36" height="36" />TalentGage
      </a>
      <nav aria-label="Navigasi utama">{sections.map(([key, label]) => <a key={key} href={`#/${key}`} aria-current={section?.[0] === key ? 'page' : undefined}>{label}</a>)}</nav>
      <nav className="public-account-nav" aria-label="Akun"><a href="#/masuk" aria-current={route.accountView === 'masuk' ? 'page' : undefined}>Masuk</a><a href="#/daftar" aria-current={route.accountView === 'daftar' ? 'page' : undefined}>Daftar</a></nav>
    </div></header>
    {route.accountView ? <Account view={route.accountView} navigate={navigate} /> : section ? <Portal view={section[0]} query={route.query} detailId={route.detailId} navigate={navigate}
      placement={route.placement} regionId={route.regionId} indicator={route.indicator}
      backTo={route.detailId ? saved.current?.path ?? (prior.current.view === 'lowongan' && !prior.current.detailId ? prior.current.path : '/lowongan') : undefined} /> : <Landing navigate={navigate} />}
    <footer className="public-footer"><strong>TalentGage</strong><p>Informasi lowongan dan data tenaga kerja Jawa Barat.</p><a href="https://jabar.bps.go.id/">BPS Jawa Barat</a></footer>
  </div>;
}
