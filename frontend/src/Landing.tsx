import { useEffect, useRef, type FormEvent } from 'react';
import type Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import GagiScene from './GagiScene';
import { WorkerMapPreview } from './WorkerExplorer';
import './landing.css';

const jobExample = '#/lowongan/contoh-admin-gudang';
const officialJobs = 'https://karirhub.kemnaker.go.id/';
const scenes = [
  {
    id: 'search', title: 'Susun pencarian.',
    steps: [
      { title: 'Pilih wilayah.', text: 'Mulai dari kota atau kabupaten tempat kamu ingin bekerja.', example: 'Lokasi: Kota Bekasi', exampleLabel: 'Contoh filter' },
      { title: 'Persempit hasil.', text: 'Tambahkan kisaran gaji, pendidikan, atau pengalaman sesuai kebutuhanmu.', example: 'Gaji: Rp5–7 juta · Pendidikan: SMA/SMK', exampleLabel: 'Contoh filter' },
      { title: 'Buka hasil yang cocok.', text: 'Lihat posisi dan nama perusahaan, lalu buka detail untuk membaca syaratnya.', example: 'Admin Gudang · Kota Bekasi', exampleLabel: 'Contoh fiktif', link: { label: 'Coba filter di katalog', href: '#/lowongan?lokasi=Kota%20Bekasi' } },
    ],
  },
  {
    id: 'detail', title: 'Baca sebelum melamar.',
    steps: [
      { title: 'Cek penempatan dan gaji.', text: 'Pastikan lokasi dan kisaran gaji sesuai sebelum membaca lebih jauh.', example: 'Admin Gudang · Kota Bekasi · Rp5–6,5 juta', exampleLabel: 'Contoh fiktif' },
      { title: 'Baca syarat dan tugas.', text: 'Periksa pendidikan, pengalaman, dan tugas yang tercantum di detail lowongan.', example: 'SMA/SMK · Tanpa pengalaman', exampleLabel: 'Contoh fiktif', link: { label: 'Lihat contoh detail', href: jobExample } },
      { title: 'Periksa situs resmi.', text: 'Untuk lowongan aktif, cek status, tenggat, dan cara melamar di situs sumber.', example: 'Status buka · Tenggat · Tautan lamaran', exampleLabel: 'Contoh daftar periksa', link: { label: 'Buka Karirhub', href: officialJobs } },
    ],
  },
] as const;

function Arrow() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>;
}

function Dossier() {
  return <div className="story-dossier" aria-hidden="true">
    <div className="story-dossier__folder" />
    <div className="story-dossier__sheet">
      <small>Contoh fiktif</small>
      <strong>Admin Gudang</strong>
      <p>Kota Bekasi · Rp5–6,5 juta</p>
      <dl>
        <div><dt>Pendidikan</dt><dd>SMA/SMK</dd></div>
        <div><dt>Pengalaman</dt><dd>Tanpa pengalaman</dd></div>
      </dl>
    </div>
    <div className="story-dossier__pocket" />
    <div className="story-dossier__check"><strong>Cek situs resmi</strong><span>Status buka · Tenggat · Tautan lamaran</span></div>
  </div>;
}

export default function Landing({ navigate }: { navigate: (url: string) => void }) {
  const showcase = useRef<HTMLElement>(null);
  const keyword = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const field = showcase.current;
    if (!field) return;
    const desktop = matchMedia('(min-width: 901px) and (min-height: 700px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    const tracks = [...field.querySelectorAll<HTMLElement>('.story-track')];
    const lists = [...field.querySelectorAll<HTMLOListElement>('.story-chapters')];
    let lenis: Lenis | undefined;
    let revision = 0;
    let frame = 0;
    function measure() {
      frame = 0;
      const progress = lists.map(list => {
        const { top, height } = list.getBoundingClientRect();
        return Math.min(1, Math.max(0, (innerHeight * .55 - top) / Math.max(1, height)));
      });
      tracks.forEach((track, index) => {
        track.style.setProperty('--story-progress', progress[index].toFixed(3));
        track.dataset.stage = String(Math.min(2, Math.floor(progress[index] * 3)));
      });
    }
    function queue() { if (!frame) frame = requestAnimationFrame(measure); }
    const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(queue);
    function sync() {
      const current = ++revision;
      lenis?.destroy();
      lenis = undefined;
      cancelAnimationFrame(frame);
      frame = 0;
      resize?.disconnect();
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
      if (desktop.matches) {
        void import('lenis').then(({ default: SmoothScroll }) => {
          if (current === revision) lenis = new SmoothScroll({ autoRaf: true, anchors: false, duration: .35 });
        }).catch(() => { /* Native scroll remains available. */ });
        window.addEventListener('scroll', queue, { passive: true });
        window.addEventListener('resize', queue);
        resize?.observe(document.body);
        queue();
      } else {
        tracks.forEach(track => {
          track.style.removeProperty('--story-progress');
          delete track.dataset.stage;
        });
      }
    }
    desktop.addEventListener('change', sync);
    sync();
    return () => {
      revision++;
      lenis?.destroy();
      cancelAnimationFrame(frame);
      resize?.disconnect();
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
      desktop.removeEventListener('change', sync);
    };
  }, []);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = keyword.current?.value.trim();
    navigate(q ? `/lowongan?${new URLSearchParams({ q })}` : '/lowongan');
  }

  return <main className="landing" id="main-content">
    <section className="landing-hero" aria-labelledby="landing-title">
      <div className="landing-intro">
        <h1 id="landing-title" tabIndex={-1}>Cari kerja di<br />Jawa Barat.</h1>
        <p>Cari posisi atau perusahaan, cek syaratnya, lalu kenali kondisi tenaga kerja di wilayah tujuanmu.</p>
        <form className="landing-search" role="search" aria-label="Pencarian lowongan" onSubmit={search}>
          <label className="sr-only" htmlFor="landing-q">Cari posisi atau perusahaan</label>
          <div><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 4 4"/></svg><input ref={keyword} id="landing-q" name="q" type="search" maxLength={100} placeholder="Posisi atau perusahaan" /></div>
          <button type="submit">Cari lowongan <Arrow /></button>
        </form>
        <p className="landing-availability">Katalog berisi contoh. Untuk lowongan aktif, <a href={officialJobs}>buka Karirhub</a>.</p>
      </div>
      <div className="landing-hero-map" data-lenis-prevent><WorkerMapPreview mode="landing" onSearch={(_regionId, name) => {
        const q = keyword.current?.value.trim();
        navigate(`/lowongan?lokasi=${encodeURIComponent(name)}${q ? `&${new URLSearchParams({ q })}` : ''}`);
      }} /></div>
    </section>

    <section id="showcase" ref={showcase} className="field-guide" aria-labelledby="field-title">
      <div className="field-heading"><h2 id="field-title">Buka jalur kerja.</h2><p>Dari memilih wilayah sampai memeriksa detail lowongan.</p></div>
      {scenes.map(scene => <section key={scene.id} id={`scene-${scene.id}`} className="story-scene" data-scene={scene.id} aria-labelledby={`scene-${scene.id}-title`}>
        <h3 id={`scene-${scene.id}-title`}>{scene.title}</h3>
        <div className="story-track">
          <div className="story-stage">{scene.id === 'search' ? <GagiScene /> : <Dossier />}</div>
          <ol className="story-chapters" role="list">
            {scene.steps.map((step, index) => <li key={step.title} className="story-chapter" data-step={index}>
              <span className="story-index" aria-hidden="true">0{index + 1}</span>
              <div><h4>{step.title}</h4><p>{step.text}</p>
                <p className="story-example"><span>{step.exampleLabel}</span>{step.example}</p>
                {'link' in step && <a href={step.link.href}>{step.link.label}<Arrow /></a>}
              </div>
            </li>)}
          </ol>
        </div>
      </section>)}
    </section>
    <div className="landing-end"><p>Mau mulai dari mana?</p><div><a href="#/lowongan">Coba katalog <Arrow /></a><a href="#/data-tenaga-kerja">Jelajahi peta <Arrow /></a></div></div>
  </main>;
}
