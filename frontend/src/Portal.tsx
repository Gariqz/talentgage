/// <reference types="vite/client" />
import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import WorkerExplorer from './WorkerExplorer';
import './portal.css';

type PortalProps = {
  view: 'lowongan' | 'perusahaan' | 'data-tenaga-kerja';
  query: string;
  placement?: string;
  regionId?: string;
  indicator?: 'tpt' | 'employed';
  detailId?: string;
  backTo?: string;
  navigate: (url: string) => void;
};

// ponytail: Fixture lokal saja; ganti dengan sumber berizin sebelum menayangkan lowongan aktual.
const companies = {
  arunika: { name: 'Arunika Reka Studio', city: 'Kota Bandung', sector: 'Jasa desain', description: 'Contoh studio kecil yang mengerjakan materi visual dan katalog produk.' },
  petak: { name: 'Petak Nusa Logistik', city: 'Kota Bekasi', sector: 'Pergudangan', description: 'Contoh perusahaan pengelola gudang dan pengiriman pesanan.' },
  selaras: { name: 'Selaras Saku Niaga', city: 'Kota Depok', sector: 'Perdagangan ritel', description: 'Contoh toko daring yang melayani pesanan dan pertanyaan pelanggan.' },
  temu: { name: 'Temu Ramu Pangan', city: 'Kota Bogor', sector: 'Pengolahan pangan', description: 'Contoh usaha pengolahan pangan dengan tim produksi dan pengemasan.' },
};

type Company = keyof typeof companies;
type Job = {
  id: string;
  title: string;
  company: Company;
  city: string;
  education: string;
  experience: string;
  salary: readonly [number, number] | null;
  description: string;
  task: string;
};

const jobs: Job[] = [
  { id: 'contoh-admin-gudang', title: 'Admin Gudang', company: 'petak', city: 'Kota Bekasi', education: 'SMA/SMK', experience: 'Tanpa pengalaman', salary: [5_000_000, 6_500_000], description: 'Membantu tim gudang mencatat barang masuk dan keluar.', task: 'Mencocokkan catatan stok dengan barang di rak setiap akhir sif.' },
  { id: 'contoh-desainer-grafis', title: 'Desainer Grafis Junior', company: 'arunika', city: 'Kota Bandung', education: 'D3', experience: '1 tahun', salary: [4_500_000, 6_000_000], description: 'Menyiapkan materi visual untuk katalog dan media sosial.', task: 'Menyusun beberapa pilihan tata letak dari panduan visual yang tersedia.' },
  { id: 'contoh-layanan-pelanggan', title: 'Staf Layanan Pelanggan', company: 'selaras', city: 'Kota Depok', education: 'SMA/SMK', experience: 'Tanpa pengalaman', salary: null, description: 'Menjawab pertanyaan pelanggan tentang pesanan dan pengiriman.', task: 'Mencatat pertanyaan yang belum selesai dan meneruskannya ke tim terkait.' },
  { id: 'contoh-operator-produksi', title: 'Operator Produksi', company: 'temu', city: 'Kota Bogor', education: 'SMA/SMK', experience: '1 tahun', salary: [4_800_000, 5_800_000], description: 'Mendukung proses pengemasan produk pangan.', task: 'Memeriksa label dan mencatat jumlah kemasan per kelompok produksi.' },
  { id: 'contoh-analis-persediaan', title: 'Analis Persediaan', company: 'petak', city: 'Kota Bekasi', education: 'S1', experience: '2 tahun', salary: [6_000_000, 8_000_000], description: 'Membantu tim perencanaan menelusuri perubahan persediaan.', task: 'Menandai selisih pada laporan mingguan dan merangkum temuan untuk tim gudang.' },
  { id: 'contoh-staf-katalog', title: 'Staf Katalog Produk', company: 'arunika', city: 'Kota Bandung', education: 'D3', experience: 'Tanpa pengalaman', salary: null, description: 'Memeriksa kelengkapan informasi produk sebelum katalog disusun.', task: 'Merapikan berkas foto dan memperbarui deskripsi produk dalam lembar kerja.' },
];

const companyRecords = Object.values(companies);
const choices = (all: string, values: string[]): [string, string][] => [
  ['', all], ...[...new Set(values)].sort((a, b) => a.localeCompare(b, 'id')).map((value): [string, string] => [value, value]),
];
const jobCities = choices('Semua kota', jobs.map(job => job.city));
const companyCities = choices('Semua lokasi', companyRecords.map(company => company.city));
const companySectors = choices('Semua sektor', companyRecords.map(company => company.sector));
function matchesKeyword(query: string, text: string) {
  const content = text.toLocaleLowerCase('id');
  return query.toLocaleLowerCase('id').trim().split(/\s+/).every(word => content.includes(word));
}
const officialJobs = 'https://karirhub.kemnaker.go.id/';
const workerRelease = 'https://jabar.bps.go.id/id/pressrelease/2026/11/05/169973/tingkat-pengangguran-terbuka--tpt--sebesar-6-67-persen.html';
const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
function jobsUrl(query: string, placement = '', detailId = '') {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (placement) params.set('lokasi', placement);
  return `/lowongan${detailId ? `/${detailId}` : ''}${params.size ? `?${params}` : ''}`;
}
const salaryLabel = (salary: Job['salary']) => salary ? `${rupiah.format(salary[0])} – ${rupiah.format(salary[1])}` : 'Gaji tidak tercantum';

function PortalLink({ to, navigate, children, className }: { to: string; navigate: PortalProps['navigate']; children: ReactNode; className?: string }) {
  function follow(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(to);
  }
  return <a href={`#${to}`} onClick={follow} className={className}>{children}</a>;
}

function Arrow({ direction = 'right' }: { direction?: 'right' | 'left' | 'out' }) {
  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d={direction === 'out' ? 'M6 14 14 6M6 6h8v8' : direction === 'left' ? 'M16 10H4m5-5-5 5 5 5' : 'M4 10h12m-5-5 5 5-5 5'} />
  </svg>;
}

function OfficialJobs() {
  return <aside className="tg-source">
    <p><strong>Mencari lowongan aktif?</strong> TalentGage belum menayangkan lowongan aktual.</p>
    <a className="tg-inline-link" href={officialJobs}>Buka Karirhub Kemnaker <Arrow direction="out" /></a>
  </aside>;
}

const defaultFilters = { city: '', education: '', experience: '', company: '', min: '', max: '', includeUnknown: false, sort: 'default' };
type Filters = typeof defaultFilters;
const parseBound = (value: string) => !value.trim() ? null : /^\d+$/.test(value.trim()) && Number.isSafeInteger(Number(value)) ? Number(value) : NaN;
const overlaps = (salary: Job['salary'], min: number | null, max: number | null, includeUnknown: boolean) =>
  (min === null && max === null) || (salary ? (min === null || salary[1] >= min) && (max === null || salary[0] <= max) : includeUnknown);

if (import.meta.env?.DEV) {
  const salary = [4_000_000, 6_000_000] as const;
  console.assert(overlaps(salary, 6_000_000, 6_000_000, false) && !overlaps(salary, 6_000_001, null, false) &&
    overlaps(null, null, null, false) && !overlaps(null, 0, null, false) && overlaps(null, 0, null, true), 'Portal salary overlap regression');
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: [string, string][] }) {
  return <label className="tg-field">{label}
    <select value={value} onChange={event => onChange(event.target.value)}>
      {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>
  </label>;
}

function EmptyResults({ title, onClear }: { title: string; onClear: () => void }) {
  return <div className="tg-empty tg-arrive">
    <img src="/brand/gagi.svg" alt="" width="84" height="70" />
    <div>
      <h3>{title}</h3>
      <p>Coba kata kunci lain atau longgarkan filter.</p>
      <button className="tg-reset" type="button" onClick={onClear}>Hapus kata kunci dan filter</button>
    </div>
  </div>;
}

function JobDetail({ id, backTo, navigate }: { id: string; backTo: string; navigate: PortalProps['navigate'] }) {
  const job = jobs.find(record => record.id === id);
  return <article className="tg-detail tg-arrive">
    <PortalLink className="tg-inline-link" to={backTo} navigate={navigate}><Arrow direction="left" /> Kembali ke contoh lowongan</PortalLink>
    {job ? <>
      <header className="tg-intro">
        <h1 tabIndex={-1}>{job.title}</h1>
        <p>{companies[job.company].name} · {job.city}</p>
      </header>
      <p className="tg-notice"><strong>Contoh fiktif.</strong> Posisi ini tidak dibuka dan tidak menerima lamaran.</p>
      <dl className="tg-facts">
        <div><dt>Penempatan</dt><dd>{job.city}</dd></div>
        <div><dt>Pendidikan minimum</dt><dd>{job.education}</dd></div>
        <div><dt>Pengalaman minimum</dt><dd>{job.experience}</dd></div>
        <div><dt>Gaji per bulan</dt><dd>{salaryLabel(job.salary)}</dd></div>
      </dl>
      <section className="tg-description">
        <h2>Gambaran pekerjaan</h2>
        <p>{job.description} {job.task}</p>
      </section>
      <OfficialJobs />
    </> : <header className="tg-intro">
      <h1 tabIndex={-1}>Contoh lowongan tidak ditemukan</h1>
      <p>Kembali ke katalog untuk melihat contoh yang tersedia.</p>
    </header>}
  </article>;
}

function JobCatalog({ query, placement = '', detailId, backTo, navigate }: Omit<PortalProps, 'view'>) {
  const [filters, setFilters] = useState({ ...defaultFilters, city: placement });
  const [keyword, setKeyword] = useState(query);
  const keywordInput = useRef<HTMLInputElement>(null);
  useEffect(() => { setKeyword(query); }, [query]);
  useEffect(() => { setFilters(current => ({ ...current, city: placement })); }, [placement]);
  const update = <K extends keyof Filters,>(key: K, value: Filters[K]) => setFilters(current => ({ ...current, [key]: value }));
  if (detailId) return <JobDetail id={detailId} backTo={backTo ?? jobsUrl(query, placement)} navigate={navigate} />;

  const locations: [string, string][] = placement && !jobCities.some(([value]) => value === placement)
    ? [...jobCities, [placement, placement]] : jobCities;

  const min = parseBound(filters.min);
  const max = parseBound(filters.max);
  const invalidMin = Number.isNaN(min);
  const invalidMax = Number.isNaN(max);
  const reversed = min !== null && max !== null && min > max;
  const salaryError = invalidMin || invalidMax ? 'Masukkan nominal rupiah dalam angka bulat, tanpa titik atau koma.' : reversed ? 'Gaji maksimum tidak boleh lebih kecil dari gaji minimum.' : '';
  const hasSalaryBounds = min !== null || max !== null;
  const results = salaryError ? [] : jobs.filter(job =>
    matchesKeyword(query, `${job.title} ${companies[job.company].name} ${job.city} ${job.description} ${job.task}`) &&
    (!filters.city || job.city === filters.city) && (!filters.education || job.education === filters.education) &&
    (!filters.experience || job.experience === filters.experience) && (!filters.company || job.company === filters.company) &&
    overlaps(job.salary, min, max, filters.includeUnknown));
  if (filters.sort === 'title') results.sort((a, b) => a.title.localeCompare(b.title, 'id'));
  if (filters.sort === 'salary-desc' || filters.sort === 'salary-asc') {
    const direction = filters.sort === 'salary-desc' ? -1 : 1;
    results.sort((a, b) => a.salary && b.salary ? (a.salary[0] - b.salary[0]) * direction : Number(!a.salary) - Number(!b.salary));
  }
  const filterDirty = Object.keys(defaultFilters).some(key => filters[key as keyof Filters] !== defaultFilters[key as keyof Filters]);
  function clearSearch() {
    setFilters(defaultFilters);
    setKeyword('');
    if (query || placement) navigate(jobsUrl(''));
    keywordInput.current?.focus();
  }
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = keyword.trim();
    setKeyword(next);
    navigate(jobsUrl(next, placement ? filters.city : ''));
  }

  return <>
    <header className="tg-intro tg-split-intro">
      <div>
        <h1 tabIndex={-1}>Contoh lowongan kerja</h1>
        <p>Jelajahi cara mencari pekerjaan di Jawa Barat. Seluruh posisi, perusahaan, dan gaji di katalog ini fiktif. Tidak ada pendaftaran.</p>
      </div>
      <OfficialJobs />
    </header>
    <form className="tg-search" role="search" aria-label="Cari contoh lowongan" onSubmit={search}>
      <label className="tg-field" htmlFor="tg-keyword">Kata kunci
        <input ref={keywordInput} type="search" id="tg-keyword" name="q" value={keyword} onChange={event => setKeyword(event.target.value)} maxLength={100} placeholder="Posisi, perusahaan, atau kota" />
      </label>
      <button className="tg-search-button" type="submit">Cari contoh</button>
    </form>
    <div className="tg-catalog">
      <section aria-labelledby="tg-filter-heading" className="tg-filters">
        <div className="tg-filter-head">
          <h2 id="tg-filter-heading">Filter</h2>
          <button className="tg-reset" type="button" disabled={!filterDirty} onClick={() => setFilters(defaultFilters)}>Atur ulang filter</button>
        </div>
        <div className="tg-filter-grid">
          <FilterSelect label="Lokasi penempatan" value={filters.city} onChange={value => update('city', value)} options={locations} />
          <FilterSelect label="Pendidikan minimum" value={filters.education} onChange={value => update('education', value)} options={[[ '', 'Semua pendidikan' ], ['SMA/SMK', 'SMA/SMK'], ['D3', 'D3'], ['S1', 'S1']]} />
          <FilterSelect label="Pengalaman minimum" value={filters.experience} onChange={value => update('experience', value)} options={[[ '', 'Semua pengalaman' ], ['Tanpa pengalaman', 'Tanpa pengalaman'], ['1 tahun', '1 tahun'], ['2 tahun', '2 tahun']]} />
          <FilterSelect label="Perusahaan" value={filters.company} onChange={value => update('company', value)} options={[[ '', 'Semua perusahaan' ], ...Object.entries(companies).map(([id, company]): [string, string] => [id, company.name])]} />
        </div>
        <fieldset className="tg-salary">
          <legend>Rentang gaji per bulan</legend>
          <p id="tg-salary-hint">Dalam rupiah; hasil mencakup rentang gaji yang bersinggungan.</p>
          <div className="tg-salary-fields">
            <label className="tg-field">Minimum
              <input type="text" inputMode="numeric" value={filters.min} onChange={event => update('min', event.target.value)} aria-describedby={`tg-salary-hint${salaryError ? ' tg-salary-error' : ''}`} aria-invalid={invalidMin || reversed || undefined} />
            </label>
            <label className="tg-field">Maksimum
              <input type="text" inputMode="numeric" value={filters.max} onChange={event => update('max', event.target.value)} aria-describedby={`tg-salary-hint${salaryError ? ' tg-salary-error' : ''}`} aria-invalid={invalidMax || reversed || undefined} />
            </label>
          </div>
          <p className="tg-error" id="tg-salary-error" role="status">{salaryError}</p>
          <label className="tg-check"><input type="checkbox" checked={filters.includeUnknown} onChange={event => update('includeUnknown', event.target.checked)} disabled={!hasSalaryBounds} /> Sertakan contoh tanpa info gaji</label>
        </fieldset>
      </section>
      <section className="tg-results" aria-labelledby="tg-results-heading">
        <header className="tg-results-head">
          <div>
            <h2 id="tg-results-heading">Hasil pencarian</h2>
            <p role="status">{salaryError ? 'Hasil dijeda sampai rentang gaji diperbaiki.' : `${results.length} contoh lowongan${query ? ` untuk “${query}”` : ''}${filters.city ? ` di ${filters.city}` : ''}`}</p>
          </div>
          <FilterSelect label="Urutkan" value={filters.sort} onChange={value => update('sort', value)} options={[
            ['default', 'Urutan contoh'], ['title', 'Judul A–Z'], ['salary-desc', 'Gaji minimum tertinggi'], ['salary-asc', 'Gaji minimum terendah'],
          ]} />
        </header>
        {!!results.length && <ul className="tg-list tg-arrive" key={results.map(job => job.id).join(',')}>
          {results.map(job => <li key={job.id} className="tg-job">
            <div>
              <h3><PortalLink className="tg-inline-link" to={jobsUrl(query, placement, job.id)} navigate={navigate}>{job.title} <Arrow /></PortalLink></h3>
              <p>{companies[job.company].name} · {job.city}</p>
              <p className="tg-job-meta">{job.education} · {job.experience}</p>
            </div>
            <p className="tg-job-salary">{salaryLabel(job.salary)}{job.salary && <small>per bulan</small>}</p>
          </li>)}
        </ul>}
        {!salaryError && !results.length && <EmptyResults title="Tidak ada contoh yang cocok" onClear={clearSearch} />}
      </section>
    </div>
  </>;
}

function CompanyCatalog({ navigate }: Pick<PortalProps, 'navigate'>) {
  const [keyword, setKeyword] = useState('');
  const [sector, setSector] = useState('');
  const [city, setCity] = useState('');
  const keywordInput = useRef<HTMLInputElement>(null);
  const results = companyRecords.filter(company => (!sector || company.sector === sector) && (!city || company.city === city) &&
    matchesKeyword(keyword, `${company.name} ${company.sector} ${company.city} ${company.description}`));
  function clearSearch() {
    setKeyword('');
    setSector('');
    setCity('');
    keywordInput.current?.focus();
  }
  return <>
    <header className="tg-intro tg-split-intro">
      <div><h1 tabIndex={-1}>Contoh perusahaan</h1><p>Profil fiktif yang terhubung ke contoh lowongan. Daftar ini bukan direktori pemberi kerja aktif.</p></div>
      <OfficialJobs />
    </header>
    <div className="tg-search tg-company-search" role="search" aria-label="Cari contoh perusahaan">
      <label className="tg-field">Kata kunci
        <input ref={keywordInput} type="search" value={keyword} onChange={event => setKeyword(event.target.value)} maxLength={100} placeholder="Nama, sektor, atau kota" />
      </label>
      <FilterSelect label="Sektor" value={sector} onChange={setSector} options={companySectors} />
      <FilterSelect label="Lokasi" value={city} onChange={setCity} options={companyCities} />
    </div>
    <section className="tg-company-results" aria-labelledby="tg-company-results">
      <h2 id="tg-company-results">Hasil pencarian</h2>
      <p role="status">{results.length} contoh perusahaan</p>
      {results.length ? <ul className="tg-company-list tg-arrive" key={results.map(company => company.name).join(',')}>
        {results.map(company => <li key={company.name}>
          <h3>{company.name}</h3>
          <p className="tg-job-meta">{company.sector} · {company.city}</p>
          <p>{company.description}</p>
          <PortalLink className="tg-inline-link" to={jobsUrl(company.name)} navigate={navigate}>Lihat contoh lowongan di {company.name} <Arrow /></PortalLink>
        </li>)}
      </ul> : <EmptyResults title="Tidak ada contoh perusahaan yang cocok" onClear={clearSearch} />}
    </section>
  </>;
}

function ProvincialTpt() {
  const visual = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = visual.current;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    if (!node || motion.matches || typeof IntersectionObserver === 'undefined') return;
    const final = node.textContent ?? '6,67%';
    const number = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    let frame = 0;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting) || motion.matches) return;
      observer.disconnect();
      const start = performance.now();
      function tick(now: number) {
        const elapsed = Math.min(1, Math.max(0, (now - start) / 520));
        node!.textContent = elapsed === 1 || motion.matches ? final : `${number.format(6.67 * (1 - (1 - elapsed) ** 3))}%`;
        if (elapsed < 1 && !motion.matches) frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    }, { threshold: .85 });
    observer.observe(node);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); node.textContent = final; };
  }, []);
  return <><span className="sr-only">6,67%</span><span aria-hidden="true" ref={visual}>6,67%</span></>;
}

function WorkerData({ regionId, indicator }: Pick<PortalProps, 'regionId' | 'indicator'>) {
  return <article className="tg-worker">
    <header className="tg-intro">
      <h1 tabIndex={-1}>Data tenaga kerja Jawa Barat</h1>
    </header>
    <WorkerExplorer regionId={regionId} indicator={indicator} />
    <section className="tg-worker-summary" aria-labelledby="tg-provincial-heading">
      <h2 id="tg-provincial-heading">Ringkasan provinsi</h2>
      <p>Keadaan ketenagakerjaan Agustus 2026 menurut Badan Pusat Statistik (BPS) Provinsi Jawa Barat.</p>
      <dl className="tg-statistics">
        <div><dt>Penduduk bekerja</dt><dd>24,77 <span>juta orang</span></dd></div>
        <div><dt>Tingkat Pengangguran Terbuka (TPT)</dt><dd><ProvincialTpt /></dd></div>
      </dl>
      <div className="tg-worker-source">
        <p>Angka ini menggambarkan kondisi tingkat provinsi, bukan jumlah pelamar atau lowongan di TalentGage.</p>
        <p>Rilis BPS: <time dateTime="2026-11-05">5 November 2026</time>.</p>
        <a href={workerRelease} className="tg-inline-link">Baca rilis BPS Jawa Barat <Arrow direction="out" /></a>
      </div>
    </section>
    <div className="tg-worker-unavailable">
      <section aria-labelledby="tg-applicants">
        <h2 id="tg-applicants">Pelamar lowongan</h2>
        <p><strong>Data agregat belum tersedia.</strong> TalentGage tidak menerima lamaran, sehingga tidak memiliki data pelamar.</p>
      </section>
      <section aria-labelledby="tg-seekers">
        <h2 id="tg-seekers">Pencari kerja terdaftar</h2>
        <p><strong>Data agregat belum tersedia.</strong> Belum ada sumber yang diverifikasi untuk jumlah pencari kerja terdaftar. TPT bukan ukuran jumlah tersebut.</p>
      </section>
    </div>
  </article>;
}

export default function Portal({ view, ...props }: PortalProps) {
  return <main id="main-content" tabIndex={-1} className="tg-portal" lang="id">
    {view === 'lowongan' ? <JobCatalog {...props} /> : view === 'perusahaan' ? <CompanyCatalog navigate={props.navigate} /> : <WorkerData regionId={props.regionId} indicator={props.indicator} />}
  </main>;
}
