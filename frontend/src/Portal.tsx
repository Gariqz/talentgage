/// <reference types="vite/client" />
import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import WorkerExplorer from './WorkerExplorer';
import {
  BPS_RELEASE_URL,
  EDUCATION_OPTIONS,
  EXPERIENCE_OPTIONS,
  KARIRHUB_URL,
  buildJobsUrl,
  matchesKeyword,
  overlapsSalary,
  parseSalaryBound,
  rupiah,
  type JobSort,
  type JobUrlParams,
  type RegionType,
} from './data/constants';
import {
  loadPortalCatalog,
  type CompanyRecord,
  type JobRecord,
  type PortalCatalog,
} from './portal/catalog';
import type { Session } from './account/session';
import './portal.css';

type PortalProps = {
  view: 'lowongan' | 'perusahaan' | 'data-tenaga-kerja';
  query: string;
  placement?: string;
  education?: string;
  experience?: string;
  company?: string;
  min?: string;
  max?: string;
  includeUnknown?: boolean;
  sort?: JobSort;
  savedOnly?: boolean;
  regionId?: string;
  indicator?: 'tpt' | 'employed';
  regionType?: RegionType | '';
  compareId?: string;
  detailId?: string;
  backTo?: string;
  navigate: (url: string) => void;
  accountsEnabled?: boolean | null;
  session?: Session;
  onToggleSaved?: (jobId: string) => Promise<void> | void;
};

const choices = (all: string, values: string[]): [string, string][] => [
  ['', all],
  ...[...new Set(values)]
    .sort((a, b) => a.localeCompare(b, 'id'))
    .map((value): [string, string] => [value, value]),
];

const salaryLabel = (salary: JobRecord['salary']) =>
  salary ? `${rupiah.format(salary[0])} – ${rupiah.format(salary[1])}` : 'Gaji tidak tercantum';

function PortalLink({
  to,
  navigate,
  children,
  className,
}: {
  to: string;
  navigate: PortalProps['navigate'];
  children: ReactNode;
  className?: string;
}) {
  function follow(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    navigate(to);
  }
  return (
    <a href={`#${to}`} onClick={follow} className={className}>
      {children}
    </a>
  );
}

function Arrow({ direction = 'right' }: { direction?: 'right' | 'left' | 'out' }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d={
          direction === 'out'
            ? 'M6 14 14 6M6 6h8v8'
            : direction === 'left'
              ? 'M16 10H4m5-5-5 5 5 5'
              : 'M4 10h12m-5-5 5 5-5 5'
        }
      />
    </svg>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
}) {
  return (
    <label className="tg-field">
      {label}
      <select value={value} onChange={event => onChange(event.target.value)}>
        {options.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

function EmptyResults({ title, onClear }: { title: string; onClear: () => void }) {
  return (
    <div className="tg-empty tg-arrive">
      <img src="/brand/gagi.svg" alt="" width="84" height="70" />
      <div>
        <h3>{title}</h3>
        <p>Coba kata kunci lain atau longgarkan filter.</p>
        <button className="tg-reset" type="button" onClick={onClear}>
          Hapus kata kunci dan filter
        </button>
      </div>
    </div>
  );
}

function SaveJobButton({
  jobId,
  isSaved,
  pending,
  onToggle,
}: {
  jobId: string;
  isSaved: boolean;
  pending: boolean;
  onToggle: (jobId: string) => void;
}) {
  return (
    <button
      type="button"
      className={`tg-save-button${isSaved ? ' is-saved' : ''}`}
      aria-pressed={isSaved}
      disabled={pending}
      onClick={() => onToggle(jobId)}
    >
      {pending ? 'Menyimpan...' : isSaved ? 'Tersimpan' : 'Simpan'}
    </button>
  );
}

function JobDetail({
  id,
  catalog,
  companyMap,
  backTo,
  navigate,
  accountsEnabled,
  loggedIn,
  isSaved,
  saving,
  saveError,
  onToggleSaved,
}: {
  id: string;
  catalog: PortalCatalog;
  companyMap: Map<string, CompanyRecord>;
  backTo: string;
  navigate: PortalProps['navigate'];
  accountsEnabled?: boolean | null;
  loggedIn: boolean;
  isSaved: boolean;
  saving: boolean;
  saveError: string;
  onToggleSaved?: (jobId: string) => void;
}) {
  const job = catalog.jobs.find(record => record.id === id);
  const company = job ? companyMap.get(job.company) : undefined;

  return (
    <article className="tg-detail tg-arrive">
      <PortalLink className="tg-inline-link" to={backTo} navigate={navigate}>
        <Arrow direction="left" /> Kembali ke lowongan
      </PortalLink>
      {job ? (
        <>
          <header className="tg-intro tg-detail-head">
            <div>
              <h1 tabIndex={-1}>{job.title}</h1>
              <p>
                {company ? (
                  <PortalLink to={`/perusahaan/${company.id}`} navigate={navigate}>
                    {company.name}
                  </PortalLink>
                ) : (
                  job.company
                )}{' '}
                · {job.city}
              </p>
            </div>
            <div className="tg-detail-actions">
              {loggedIn && onToggleSaved ? (
                <SaveJobButton
                  jobId={job.id}
                  isSaved={isSaved}
                  pending={saving}
                  onToggle={onToggleSaved}
                />
              ) : (
                accountsEnabled === true && (
                  <PortalLink className="tg-inline-link" to="/masuk" navigate={navigate}>
                    Masuk untuk menyimpan lowongan
                  </PortalLink>
                )
              )}
            </div>
          </header>
          {saveError && (
            <p className="tg-save-error" role="alert">
              {saveError}
            </p>
          )}
          <p className="tg-notice">
            Posisi simulasi: lowongan ini tidak dibuka untuk pendaftaran. Untuk lowongan aktif,
            kunjungi <a href={KARIRHUB_URL}>Karirhub Kemnaker</a>.
          </p>
          <dl className="tg-facts">
            <div>
              <dt>Penempatan</dt>
              <dd>{job.city}</dd>
            </div>
            <div>
              <dt>Pendidikan minimum</dt>
              <dd>{job.education}</dd>
            </div>
            <div>
              <dt>Pengalaman minimum</dt>
              <dd>{job.experience}</dd>
            </div>
            <div>
              <dt>Gaji per bulan</dt>
              <dd>{salaryLabel(job.salary)}</dd>
            </div>
          </dl>
          <section className="tg-description">
            <h2>Gambaran pekerjaan</h2>
            <p>
              {job.description} {job.task}
            </p>
          </section>
        </>
      ) : (
        <header className="tg-intro">
          <h1 tabIndex={-1}>Lowongan tidak ditemukan</h1>
          <p>Kembali ke katalog untuk melihat daftar lowongan yang tersedia.</p>
        </header>
      )}
    </article>
  );
}

function JobCatalog({
  catalog,
  companyMap,
  query,
  placement = '',
  education = '',
  experience = '',
  company = '',
  min: minText = '',
  max: maxText = '',
  includeUnknown = false,
  sort = 'default',
  savedOnly = false,
  detailId,
  backTo,
  navigate,
  accountsEnabled,
  session,
  savingJobId,
  saveError,
  onToggleSaved,
}: Omit<PortalProps, 'view' | 'onToggleSaved'> & {
  catalog: PortalCatalog;
  companyMap: Map<string, CompanyRecord>;
  savingJobId: string | null;
  saveError: string;
  onToggleSaved?: (jobId: string) => void;
}) {
  const [keyword, setKeyword] = useState(query);
  const [minInput, setMinInput] = useState(minText);
  const [maxInput, setMaxInput] = useState(maxText);
  const keywordInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setKeyword(query);
  }, [query]);

  useEffect(() => {
    setMinInput(minText);
  }, [minText]);

  useEffect(() => {
    setMaxInput(maxText);
  }, [maxText]);

  const loggedIn = Boolean(session?.user?.verified);
  const savedJobs = session?.user?.savedJobs ?? [];
  const savedSet = new Set(savedJobs);

  function buildCurrentParams(overrides: Partial<JobUrlParams> = {}): JobUrlParams {
    return {
      q: keyword.trim(),
      lokasi: placement,
      pendidikan: education,
      pengalaman: experience,
      perusahaan: company,
      gajiMin: minInput.trim(),
      gajiMax: maxInput.trim(),
      tanpaGaji: includeUnknown,
      urut: sort,
      tersimpan: savedOnly,
      ...overrides,
    };
  }

  function updateUrl(overrides: Partial<JobUrlParams>) {
    navigate(buildJobsUrl(buildCurrentParams(overrides)));
  }

  useEffect(() => {
    if (detailId) return;
    const nextMin = minInput.trim();
    const nextMax = maxInput.trim();
    if (nextMin === minText && nextMax === maxText) return;
    const timer = window.setTimeout(() => {
      navigate(
        buildJobsUrl({
          q: keyword.trim(),
          lokasi: placement,
          pendidikan: education,
          pengalaman: experience,
          perusahaan: company,
          gajiMin: nextMin,
          gajiMax: nextMax,
          tanpaGaji: includeUnknown,
          urut: sort,
          tersimpan: savedOnly,
        }),
      );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    detailId,
    minInput,
    maxInput,
    minText,
    maxText,
    keyword,
    placement,
    education,
    experience,
    company,
    includeUnknown,
    sort,
    savedOnly,
    navigate,
  ]);

  if (detailId) {
    return (
      <JobDetail
        id={detailId}
        catalog={catalog}
        companyMap={companyMap}
        backTo={backTo ?? buildJobsUrl(buildCurrentParams())}
        navigate={navigate}
        accountsEnabled={accountsEnabled}
        loggedIn={loggedIn}
        isSaved={savedSet.has(detailId)}
        saving={savingJobId === detailId}
        saveError={saveError}
        onToggleSaved={onToggleSaved}
      />
    );
  }

  const jobCities = choices(
    'Semua kota',
    catalog.jobs.map(job => job.city),
  );
  const locations: [string, string][] =
    placement && !jobCities.some(([value]) => value === placement)
      ? [...jobCities, [placement, placement]]
      : jobCities;

  const educationValues = [
    ...EDUCATION_OPTIONS,
    ...catalog.jobs
      .map(job => job.education)
      .filter(value => !EDUCATION_OPTIONS.includes(value as (typeof EDUCATION_OPTIONS)[number])),
  ];
  const experienceValues = [
    ...EXPERIENCE_OPTIONS,
    ...catalog.jobs
      .map(job => job.experience)
      .filter(value => !EXPERIENCE_OPTIONS.includes(value as (typeof EXPERIENCE_OPTIONS)[number])),
  ];
  const companyOptions: [string, string][] = [
    ['', 'Semua perusahaan'],
    ...[...catalog.companies]
      .sort((a, b) => a.name.localeCompare(b.name, 'id'))
      .map((item): [string, string] => [item.id, item.name]),
  ];

  const min = parseSalaryBound(minInput);
  const max = parseSalaryBound(maxInput);
  const invalidMin = Number.isNaN(min);
  const invalidMax = Number.isNaN(max);
  const reversed = min !== null && max !== null && min > max;
  const salaryError =
    invalidMin || invalidMax
      ? 'Masukkan nominal rupiah dalam angka bulat, tanpa titik atau koma.'
      : reversed
        ? 'Gaji maksimum tidak boleh lebih kecil dari gaji minimum.'
        : '';
  const hasSalaryBounds = min !== null || max !== null;

  const results = salaryError
    ? []
    : catalog.jobs.filter(job => {
        const companyName = companyMap.get(job.company)?.name ?? '';
        return (
          matchesKeyword(
            query,
            `${job.title} ${companyName} ${job.city} ${job.description} ${job.task}`,
          ) &&
          (!placement || job.city === placement) &&
          (!education || job.education === education) &&
          (!experience || job.experience === experience) &&
          (!company || job.company === company) &&
          (!loggedIn || !savedOnly || savedSet.has(job.id)) &&
          overlapsSalary(job.salary, min, max, includeUnknown)
        );
      });

  if (sort === 'title') {
    results.sort((a, b) => a.title.localeCompare(b.title, 'id'));
  } else if (sort === 'salary-desc' || sort === 'salary-asc') {
    results.sort((a, b) => {
      if (!a.salary && !b.salary) return 0;
      if (!a.salary) return 1;
      if (!b.salary) return -1;
      return sort === 'salary-desc'
        ? b.salary[1] - a.salary[1] || b.salary[0] - a.salary[0]
        : a.salary[0] - b.salary[0] || a.salary[1] - b.salary[1];
    });
  }

  const filterDirty = Boolean(
    placement ||
      education ||
      experience ||
      company ||
      minInput.trim() ||
      maxInput.trim() ||
      includeUnknown ||
      sort !== 'default' ||
      (loggedIn && savedOnly),
  );

  function resetFilters() {
    setMinInput('');
    setMaxInput('');
    navigate(buildJobsUrl({ q: keyword.trim() || undefined }));
  }

  function clearSearch() {
    setKeyword('');
    setMinInput('');
    setMaxInput('');
    navigate(buildJobsUrl({}));
    keywordInput.current?.focus();
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = keyword.trim();
    setKeyword(next);
    updateUrl({ q: next });
  }

  function syncSalaryOnBlur() {
    const nextMin = minInput.trim();
    const nextMax = maxInput.trim();
    if (nextMin !== minText || nextMax !== maxText) {
      updateUrl({ gajiMin: nextMin, gajiMax: nextMax });
    }
  }

  const currentParams = buildCurrentParams();

  return (
    <>
      <header className="tg-intro">
        <h1 tabIndex={-1}>Lowongan Kerja</h1>
        <p>
          Katalog simulasi untuk 27 kabupaten/kota Jawa Barat. Lowongan aktif tersedia di{' '}
          <a href={KARIRHUB_URL}>Karirhub Kemnaker</a>.
        </p>
      </header>
      <form className="tg-search" role="search" aria-label="Cari lowongan" onSubmit={search}>
        <label className="tg-field" htmlFor="tg-keyword">
          Kata kunci
          <input
            ref={keywordInput}
            type="search"
            id="tg-keyword"
            name="q"
            value={keyword}
            onChange={event => setKeyword(event.target.value)}
            maxLength={100}
            placeholder="Posisi, perusahaan, atau kota"
          />
        </label>
        <button className="tg-search-button" type="submit">
          Cari lowongan
        </button>
      </form>
      <div className="tg-catalog">
        <section aria-labelledby="tg-filter-heading" className="tg-filters">
          <div className="tg-filter-head">
            <h2 id="tg-filter-heading">Filter</h2>
            <button
              className="tg-reset"
              type="button"
              disabled={!filterDirty}
              onClick={resetFilters}
            >
              Atur ulang filter
            </button>
          </div>
          <div className="tg-filter-grid">
            <FilterSelect
              label="Lokasi penempatan"
              value={placement}
              onChange={value => updateUrl({ lokasi: value })}
              options={locations}
            />
            <FilterSelect
              label="Pendidikan minimum"
              value={education}
              onChange={value => updateUrl({ pendidikan: value })}
              options={[
                ['', 'Semua pendidikan'],
                ...educationValues.map((value): [string, string] => [value, value]),
              ]}
            />
            <FilterSelect
              label="Pengalaman minimum"
              value={experience}
              onChange={value => updateUrl({ pengalaman: value })}
              options={[
                ['', 'Semua pengalaman'],
                ...experienceValues.map((value): [string, string] => [value, value]),
              ]}
            />
            <FilterSelect
              label="Perusahaan"
              value={company}
              onChange={value => updateUrl({ perusahaan: value })}
              options={companyOptions}
            />
          </div>
          <fieldset className="tg-salary">
            <legend>Rentang gaji per bulan</legend>
            <p id="tg-salary-hint">
              Dalam rupiah; hasil mencakup rentang gaji yang bersinggungan.
            </p>
            <div className="tg-salary-fields">
              <label className="tg-field">
                Minimum
                <input
                  type="text"
                  inputMode="numeric"
                  value={minInput}
                  onChange={event => setMinInput(event.target.value)}
                  onBlur={syncSalaryOnBlur}
                  aria-describedby={`tg-salary-hint${salaryError ? ' tg-salary-error' : ''}`}
                  aria-invalid={invalidMin || reversed || undefined}
                />
              </label>
              <label className="tg-field">
                Maksimum
                <input
                  type="text"
                  inputMode="numeric"
                  value={maxInput}
                  onChange={event => setMaxInput(event.target.value)}
                  onBlur={syncSalaryOnBlur}
                  aria-describedby={`tg-salary-hint${salaryError ? ' tg-salary-error' : ''}`}
                  aria-invalid={invalidMax || reversed || undefined}
                />
              </label>
            </div>
            <p className="tg-error" id="tg-salary-error" role="status">
              {salaryError}
            </p>
            <label className="tg-check">
              <input
                type="checkbox"
                checked={includeUnknown}
                onChange={event => updateUrl({ tanpaGaji: event.target.checked })}
                disabled={!hasSalaryBounds}
              />{' '}
              Sertakan posisi tanpa info gaji
            </label>
            {loggedIn && (
              <label className="tg-check">
                <input
                  type="checkbox"
                  checked={savedOnly}
                  onChange={event => updateUrl({ tersimpan: event.target.checked })}
                />{' '}
                Hanya lowongan tersimpan ({savedJobs.length})
              </label>
            )}
          </fieldset>
        </section>
        <section className="tg-results" aria-labelledby="tg-results-heading">
          <header className="tg-results-head">
            <div>
              <h2 id="tg-results-heading">Hasil pencarian</h2>
              <p role="status">
                {salaryError
                  ? 'Hasil dijeda sampai rentang gaji diperbaiki.'
                  : `${results.length} lowongan${query ? ` untuk “${query}”` : ''}${placement ? ` di ${placement}` : ''}`}
              </p>
            </div>
            <FilterSelect
              label="Urutkan"
              value={sort}
              onChange={value => updateUrl({ urut: value })}
              options={[
                ['default', 'Paling relevan'],
                ['title', 'Judul A–Z'],
                ['salary-desc', 'Gaji tertinggi'],
                ['salary-asc', 'Gaji terendah'],
              ]}
            />
          </header>
          {saveError && (
            <p className="tg-save-error" role="alert">
              {saveError}
            </p>
          )}
          {!!results.length && (
            <ul className="tg-list tg-arrive" key={results.map(job => job.id).join(',')}>
              {results.map(job => {
                const companyName = companyMap.get(job.company)?.name ?? job.company;
                return (
                  <li key={job.id} className="tg-job">
                    <div>
                      <h3>
                        <PortalLink
                          className="tg-inline-link"
                          to={buildJobsUrl(currentParams, job.id)}
                          navigate={navigate}
                        >
                          {job.title} <Arrow />
                        </PortalLink>
                      </h3>
                      <p>
                        {companyName} · {job.city}
                      </p>
                      <p className="tg-job-meta">
                        {job.education} · {job.experience}
                      </p>
                    </div>
                    <div className="tg-job-side">
                      <p className="tg-job-salary">
                        {salaryLabel(job.salary)}
                        {job.salary && <small>per bulan</small>}
                      </p>
                      {loggedIn && onToggleSaved && (
                        <SaveJobButton
                          jobId={job.id}
                          isSaved={savedSet.has(job.id)}
                          pending={savingJobId === job.id}
                          onToggle={onToggleSaved}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {!salaryError && !results.length && (
            <EmptyResults title="Lowongan tidak ditemukan" onClear={clearSearch} />
          )}
        </section>
      </div>
    </>
  );
}

function CompanyDetail({
  id,
  catalog,
  backTo,
  navigate,
  loggedIn,
  savedSet,
  savingJobId,
  saveError,
  onToggleSaved,
}: {
  id: string;
  catalog: PortalCatalog;
  backTo: string;
  navigate: PortalProps['navigate'];
  loggedIn: boolean;
  savedSet: Set<string>;
  savingJobId: string | null;
  saveError: string;
  onToggleSaved?: (jobId: string) => void;
}) {
  const company = catalog.companies.find(record => record.id === id);
  const companyJobs = company ? catalog.jobs.filter(job => job.company === company.id) : [];

  return (
    <article className="tg-detail tg-arrive">
      <PortalLink className="tg-inline-link" to={backTo} navigate={navigate}>
        <Arrow direction="left" /> Kembali ke perusahaan
      </PortalLink>
      {company ? (
        <>
          <header className="tg-intro">
            <h1 tabIndex={-1}>{company.name}</h1>
            <p>
              {company.sector} · {company.city}
            </p>
          </header>
          <p className="tg-company-desc">{company.description}</p>
          <section className="tg-company-jobs" aria-labelledby="tg-company-jobs-heading">
            <h2 id="tg-company-jobs-heading">Lowongan simulasi ({companyJobs.length})</h2>
            {saveError && (
              <p className="tg-save-error" role="alert">
                {saveError}
              </p>
            )}
            {companyJobs.length ? (
              <ul className="tg-list">
                {companyJobs.map(job => (
                  <li key={job.id} className="tg-job">
                    <div>
                      <h3>
                        <PortalLink
                          className="tg-inline-link"
                          to={buildJobsUrl({}, job.id)}
                          navigate={navigate}
                        >
                          {job.title} <Arrow />
                        </PortalLink>
                      </h3>
                      <p>{job.city}</p>
                      <p className="tg-job-meta">
                        {job.education} · {job.experience}
                      </p>
                    </div>
                    <div className="tg-job-side">
                      <p className="tg-job-salary">
                        {salaryLabel(job.salary)}
                        {job.salary && <small>per bulan</small>}
                      </p>
                      {loggedIn && onToggleSaved && (
                        <SaveJobButton
                          jobId={job.id}
                          isSaved={savedSet.has(job.id)}
                          pending={savingJobId === job.id}
                          onToggle={onToggleSaved}
                        />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="tg-job-meta">Belum ada lowongan simulasi untuk perusahaan ini.</p>
            )}
          </section>
        </>
      ) : (
        <header className="tg-intro">
          <h1 tabIndex={-1}>Perusahaan tidak ditemukan</h1>
          <p>Kembali ke daftar perusahaan untuk melihat profil yang tersedia.</p>
        </header>
      )}
    </article>
  );
}

function CompanyCatalog({
  catalog,
  detailId,
  backTo,
  navigate,
  session,
  savingJobId,
  saveError,
  onToggleSaved,
}: {
  catalog: PortalCatalog;
  detailId?: string;
  backTo?: string;
  navigate: PortalProps['navigate'];
  session?: Session;
  savingJobId: string | null;
  saveError: string;
  onToggleSaved?: (jobId: string) => void;
}) {
  const [keyword, setKeyword] = useState('');
  const [sector, setSector] = useState('');
  const [city, setCity] = useState('');
  const keywordInput = useRef<HTMLInputElement>(null);

  const loggedIn = Boolean(session?.user?.verified);
  const savedSet = new Set(session?.user?.savedJobs ?? []);

  if (detailId) {
    return (
      <CompanyDetail
        id={detailId}
        catalog={catalog}
        backTo={backTo ?? '/perusahaan'}
        navigate={navigate}
        loggedIn={loggedIn}
        savedSet={savedSet}
        savingJobId={savingJobId}
        saveError={saveError}
        onToggleSaved={onToggleSaved}
      />
    );
  }

  const companyCities = choices(
    'Semua lokasi',
    catalog.companies.map(item => item.city),
  );
  const companySectors = choices(
    'Semua sektor',
    catalog.companies.map(item => item.sector),
  );

  const results = catalog.companies.filter(
    item =>
      (!sector || item.sector === sector) &&
      (!city || item.city === city) &&
      matchesKeyword(keyword, `${item.name} ${item.sector} ${item.city} ${item.description}`),
  );

  function clearSearch() {
    setKeyword('');
    setSector('');
    setCity('');
    keywordInput.current?.focus();
  }

  return (
    <>
      <header className="tg-intro">
        <h1 tabIndex={-1}>Perusahaan</h1>
        <p>Daftar perusahaan pada katalog simulasi Jawa Barat.</p>
      </header>
      <div className="tg-search tg-company-search" role="search" aria-label="Cari perusahaan">
        <label className="tg-field">
          Kata kunci
          <input
            ref={keywordInput}
            type="search"
            value={keyword}
            onChange={event => setKeyword(event.target.value)}
            maxLength={100}
            placeholder="Nama, sektor, atau kota"
          />
        </label>
        <FilterSelect
          label="Sektor"
          value={sector}
          onChange={setSector}
          options={companySectors}
        />
        <FilterSelect
          label="Lokasi"
          value={city}
          onChange={setCity}
          options={companyCities}
        />
      </div>
      <section className="tg-company-results" aria-labelledby="tg-company-results">
        <h2 id="tg-company-results">Hasil pencarian</h2>
        <p role="status">{results.length} perusahaan</p>
        {results.length ? (
          <ul
            className="tg-company-list tg-arrive"
            key={results.map(item => item.id).join(',')}
          >
            {results.map(item => (
              <li key={item.id}>
                <h3>
                  <PortalLink to={`/perusahaan/${item.id}`} navigate={navigate}>
                    {item.name}
                  </PortalLink>
                </h3>
                <p className="tg-job-meta">
                  {item.sector} · {item.city}
                </p>
                <p>{item.description}</p>
                <PortalLink
                  className="tg-inline-link"
                  to={`/perusahaan/${item.id}`}
                  navigate={navigate}
                >
                  Lihat profil &amp; lowongan <Arrow />
                </PortalLink>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyResults title="Perusahaan tidak ditemukan" onClear={clearSearch} />
        )}
      </section>
    </>
  );
}

function WorkerData({
  regionId,
  indicator,
  regionType,
  compareId,
  navigate,
}: Pick<PortalProps, 'regionId' | 'indicator' | 'regionType' | 'compareId' | 'navigate'>) {
  return (
    <article className="tg-worker">
      <header className="tg-intro">
        <h1 tabIndex={-1}>Data Tenaga Kerja Jawa Barat</h1>
      </header>
      <WorkerExplorer
        regionId={regionId}
        indicator={indicator}
        regionType={regionType}
        compareId={compareId}
        navigate={navigate}
      />
      <section className="tg-worker-summary" aria-labelledby="tg-provincial-heading">
        <h2 id="tg-provincial-heading">Ringkasan provinsi</h2>
        <p>
          Keadaan ketenagakerjaan Agustus 2026 menurut Badan Pusat Statistik (BPS) Provinsi Jawa
          Barat.
        </p>
        <dl className="tg-statistics">
          <div>
            <dt>Penduduk bekerja</dt>
            <dd>
              24,77 <span>juta orang</span>
            </dd>
          </div>
          <div>
            <dt>Tingkat Pengangguran Terbuka (TPT)</dt>
            <dd>6,67%</dd>
          </div>
        </dl>
        <div className="tg-worker-source">
          <p>
            Rilis BPS: <time dateTime="2026-11-05">5 November 2026</time>.
          </p>
          <a href={BPS_RELEASE_URL} className="tg-inline-link">
            Baca rilis BPS Jawa Barat <Arrow direction="out" />
          </a>
        </div>
      </section>
    </article>
  );
}

export default function Portal({ view, onToggleSaved, ...props }: PortalProps) {
  const [catalog, setCatalog] = useState<PortalCatalog | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [savingJobId, setSavingJobId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (view === 'data-tenaga-kerja' || catalog) return;
    const controller = new AbortController();
    setCatalogError('');
    loadPortalCatalog(controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setCatalog(data);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setCatalogError(
            error instanceof Error
              ? error.message
              : 'Katalog lowongan tidak dapat dimuat. Coba muat ulang halaman.',
          );
        }
      });
    return () => controller.abort();
  }, [view, catalog, catalogAttempt]);

  async function handleSave(jobId: string) {
    if (!onToggleSaved || savingJobId) return;
    setSavingJobId(jobId);
    setSaveError('');
    try {
      await onToggleSaved(jobId);
    } catch (error: unknown) {
      setSaveError(
        error instanceof Error ? error.message : 'Gagal memperbarui lowongan tersimpan.',
      );
    } finally {
      setSavingJobId(null);
    }
  }

  if (view === 'data-tenaga-kerja') {
    return (
      <main id="main-content" tabIndex={-1} className="tg-portal" lang="id">
        <WorkerData
          regionId={props.regionId}
          indicator={props.indicator}
          regionType={props.regionType}
          compareId={props.compareId}
          navigate={props.navigate}
        />
      </main>
    );
  }

  if (!catalog) {
    return (
      <main id="main-content" tabIndex={-1} className="tg-portal" lang="id">
        {catalogError ? (
          <div className="tg-empty" role="alert">
            <img src="/brand/gagi.svg" alt="" width="84" height="70" />
            <div>
              <h1 tabIndex={-1}>Katalog tidak dapat dimuat</h1>
              <p>{catalogError}</p>
              <button
                className="tg-reset"
                type="button"
                onClick={() => {
                  setCatalogError('');
                  setCatalogAttempt(count => count + 1);
                }}
              >
                Muat ulang katalog
              </button>
            </div>
          </div>
        ) : (
          <p role="status">Memuat katalog...</p>
        )}
      </main>
    );
  }

  const companyMap = new Map(catalog.companies.map(item => [item.id, item]));

  return (
    <main id="main-content" tabIndex={-1} className="tg-portal" lang="id">
      {view === 'lowongan' ? (
        <JobCatalog
          catalog={catalog}
          companyMap={companyMap}
          savingJobId={savingJobId}
          saveError={saveError}
          onToggleSaved={onToggleSaved ? handleSave : undefined}
          {...props}
        />
      ) : (
        <CompanyCatalog
          catalog={catalog}
          detailId={props.detailId}
          backTo={props.backTo}
          navigate={props.navigate}
          session={props.session}
          savingJobId={savingJobId}
          saveError={saveError}
          onToggleSaved={onToggleSaved ? handleSave : undefined}
        />
      )}
    </main>
  );
}
