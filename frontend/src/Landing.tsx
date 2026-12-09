import { useRef, type FormEvent } from 'react';
import GagiScene from './GagiScene';
import { WorkerMapPreview } from './WorkerExplorer';
import { KARIRHUB_URL, buildJobsUrl } from './data/constants';
import './landing.css';

const quickFilters = [
  { label: 'Kota Bandung', params: { lokasi: 'Kota Bandung' } },
  { label: 'Kota Bekasi', params: { lokasi: 'Kota Bekasi' } },
  { label: 'Kabupaten Karawang', params: { lokasi: 'Kabupaten Karawang' } },
  { label: 'Tanpa pengalaman', params: { pengalaman: 'Tanpa pengalaman' } },
] as const;

const guideSteps = [
  {
    index: '01',
    title: 'Pilih wilayah',
    text: 'Mulai dari kota atau kabupaten tujuan kerja di peta.',
  },
  {
    index: '02',
    title: 'Saring lowongan',
    text: 'Sesuaikan pendidikan, pengalaman, dan rentang gaji.',
  },
  {
    index: '03',
    title: 'Cek data BPS',
    text: 'Bandingkan TPT dan penduduk bekerja sebelum melamar di Karirhub.',
  },
] as const;

function Arrow() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      <path d="M5 12h14m-6-6 6 6-6 6" />
    </svg>
  );
}

export default function Landing({ navigate }: { navigate: (url: string) => void }) {
  const keyword = useRef<HTMLInputElement>(null);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = keyword.current?.value.trim() ?? '';
    navigate(buildJobsUrl({ q: q || undefined }));
  }

  return (
    <main className="landing" id="main-content" lang="id">
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-intro">
          <h1 id="landing-title" tabIndex={-1}>
            Cari kerja di Jawa Barat
          </h1>
          <p>
            Temukan posisi kerja, cek syaratnya, dan lihat kondisi ketenagakerjaan per kabupaten
            atau kota.
          </p>
          <form
            className="landing-search"
            role="search"
            aria-label="Pencarian lowongan"
            onSubmit={search}
          >
            <label className="sr-only" htmlFor="landing-q">
              Cari posisi atau perusahaan
            </label>
            <div>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="10.5" cy="10.5" r="6" />
                <path d="m15 15 4 4" />
              </svg>
              <input
                ref={keyword}
                id="landing-q"
                name="q"
                type="search"
                maxLength={100}
                placeholder="Posisi atau perusahaan"
              />
            </div>
            <button type="submit">
              Cari lowongan <Arrow />
            </button>
          </form>
          <nav className="tg-landing-pills" aria-label="Filter cepat">
            {quickFilters.map(({ label, params }) => (
              <a key={label} href={`#${buildJobsUrl(params)}`}>
                {label}
              </a>
            ))}
          </nav>
          <p className="landing-availability">
            Katalog simulasi 27 kabupaten/kota. Untuk melamar posisi aktif, buka{' '}
            <a href={KARIRHUB_URL}>Karirhub Kemnaker</a>.
          </p>
        </div>
        <div className="landing-hero-map">
          <WorkerMapPreview
            mode="landing"
            onSearch={(_regionId, name) => {
              const q = keyword.current?.value.trim() ?? '';
              navigate(buildJobsUrl({ lokasi: name, q: q || undefined }));
            }}
          />
        </div>
      </section>

      <section className="tg-landing-guide" aria-labelledby="guide-title">
        <div className="tg-guide-heading">
          <h2 id="guide-title">Cara pakai</h2>
        </div>
        <div className="tg-guide-layout">
          <div className="tg-guide-mascot">
            <GagiScene />
          </div>
          <ol className="tg-guide-cards" role="list">
            {guideSteps.map(step => (
              <li key={step.index}>
                <span className="tg-guide-index" aria-hidden="true">
                  {step.index}
                </span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <div className="landing-end">
        <p>Mulai telusuri</p>
        <div>
          <a href="#/lowongan">
            Buka katalog lowongan <Arrow />
          </a>
          <a href="#/data-tenaga-kerja">
            Jelajahi data BPS <Arrow />
          </a>
        </div>
      </div>
    </main>
  );
}
