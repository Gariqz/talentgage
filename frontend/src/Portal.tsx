/// <reference types="vite/client" />
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import WorkerExplorer from './WorkerExplorer';
import {
  BPS_RELEASE_URL,
  EDUCATION_OPTIONS,
  EMPLOYMENT_TYPE_OPTIONS,
  EXPERIENCE_OPTIONS,
  REGIONS,
  REGION_BY_NAME,
  REGION_NAMES,
  WORK_MODE_OPTIONS,
  buildJobsUrl,
  matchesKeyword,
  overlapsSalary,
  parseSalaryBound,
  rupiah,
  type JobSort,
  type JobUrlParams,
  type PortalView,
  type RegionType,
  type WorkerIndicator,
} from './data/constants';
import {
  fetchCompanies,
  fetchCompanyDetail,
  fetchJobDetail,
  fetchJobs,
  requestAiJobMatch,
  type AiMatchResponse,
  type CompanyDetailResponse,
  type CompanySocials,
  type EnrichedCompany,
  type EnrichedJob,
  type JobDetailResponse,
  type JobsListResponse,
} from './portal/catalog';
import {
  fetchSearchSuggestions,
  trackEvent,
  type SearchSuggestResponse,
  type SuggestedChip,
} from './analytics/tracker';
import { useScrollRevealSections, useStaggerReveal } from './motion/useMotion';
import './portal.css';

export type PortalProps = {
  view: PortalView;
  query: string;
  placement?: string;
  education?: string;
  experience?: string;
  company?: string;
  workMode?: string;
  employmentType?: string;
  min?: string;
  max?: string;
  includeUnknown?: boolean;
  sort?: JobSort;
  savedOnly?: boolean;
  page?: number;
  regionId?: string;
  indicator?: WorkerIndicator;
  regionType?: RegionType | '';
  compareId?: string;
  detailId?: string;
  backTo?: string;
  navigate: (url: string) => void;
  accountsEnabled: boolean;
  loggedIn: boolean;
  savedJobs: string[];
  csrf?: string;
  onToggleSaved?: (jobId: string) => Promise<void> | void;
};

type TrendPeriod = 'daily' | 'weekly' | 'monthly';

const PAGE_LIMIT = 20;

const SOCIAL_LABELS: readonly [keyof CompanySocials, string][] = [
  ['linkedin', 'LinkedIn'],
  ['instagram', 'Instagram'],
  ['tiktok', 'TikTok'],
  ['x', 'X'],
  ['youtube', 'YouTube'],
];

const choices = (all: string, values: string[]): [string, string][] => [
  ['', all],
  ...[...new Set(values)]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'id'))
    .map((value): [string, string] => [value, value]),
];

const salaryLabel = (salary: EnrichedJob['salary']) =>
  salary ? `${rupiah.format(salary[0])} - ${rupiah.format(salary[1])}` : 'Gaji tidak dicantumkan';

function resolveRegionId(placement?: string): string | undefined {
  if (!placement) return undefined;
  const trimmed = placement.trim();
  if (!trimmed) return undefined;
  if (REGION_NAMES.has(trimmed)) return trimmed;
  return REGION_BY_NAME.get(trimmed);
}

function competitionTone(level: string): 'is-low' | 'is-mid' | 'is-high' {
  const norm = level.toLocaleLowerCase('id');
  if (norm === 'rendah' || norm === 'low') return 'is-low';
  if (norm === 'sedang' || norm === 'medium' || norm === 'mid') return 'is-mid';
  return 'is-high';
}

function safeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function buildPageNumbers(currentPage: number, totalPages: number): (number | 'ellipsis')[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }
  const pages = new Set<number>([1, totalPages, currentPage - 1, currentPage, currentPage + 1]);
  const sorted = [...pages].filter(page => page >= 1 && page <= totalPages).sort((a, b) => a - b);
  const result: (number | 'ellipsis')[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const value = sorted[i];
    if (i > 0 && value - sorted[i - 1] > 1) {
      result.push('ellipsis');
    }
    result.push(value);
  }
  return result;
}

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

function EmptyResults({
  title,
  message,
  actionLabel,
  onClear,
}: {
  title: string;
  message?: string;
  actionLabel?: string;
  onClear: () => void;
}) {
  return (
    <div className="tg-empty tg-arrive">
      <img src="/brand/gagi.svg" alt="" width="84" height="70" />
      <div>
        <h3>{title}</h3>
        <p>{message ?? 'Coba kata kunci lain atau longgarkan filter yang dipilih.'}</p>
        <button className="tg-reset" type="button" onClick={onClear}>
          {actionLabel ?? 'Hapus kata kunci dan filter'}
        </button>
      </div>
    </div>
  );
}

function SaveJobButton({
  job,
  isSaved,
  pending,
  onToggle,
}: {
  job: EnrichedJob;
  isSaved: boolean;
  pending: boolean;
  onToggle: (job: EnrichedJob) => void;
}) {
  return (
    <button
      type="button"
      className={`tg-save-button${isSaved ? ' is-saved' : ''}`}
      aria-pressed={isSaved}
      disabled={pending}
      onClick={() => onToggle(job)}
    >
      {pending ? 'Menyimpan...' : isSaved ? 'Tersimpan' : 'Simpan'}
    </button>
  );
}

function CompanySocialRow({
  websiteUrl,
  careerUrl,
  socials,
}: {
  websiteUrl?: string;
  careerUrl?: string;
  socials: CompanySocials;
}) {
  const safeWebsite = safeExternalUrl(websiteUrl);
  const safeCareer = safeExternalUrl(careerUrl);
  const socialEntries = SOCIAL_LABELS.flatMap(([key, label]) => {
    const href = safeExternalUrl(socials[key]);
    return href ? [{ key, label, href }] : [];
  });

  if (!safeWebsite && !safeCareer && socialEntries.length === 0) {
    return null;
  }

  return (
    <div className="tg-social-links" aria-label="Tautan resmi dan media sosial perusahaan">
      {safeWebsite && (
        <a className="tg-social-link" href={safeWebsite} target="_blank" rel="noopener noreferrer">
          Situs resmi <Arrow direction="out" />
        </a>
      )}
      {safeCareer && safeCareer !== safeWebsite && (
        <a className="tg-social-link" href={safeCareer} target="_blank" rel="noopener noreferrer">
          Halaman karier <Arrow direction="out" />
        </a>
      )}
      {socialEntries.map(({ key, label, href }) => (
        <a key={key} className="tg-social-link" href={href} target="_blank" rel="noopener noreferrer">
          {label} <Arrow direction="out" />
        </a>
      ))}
    </div>
  );
}

function JobBadges({ job }: { job: EnrichedJob }) {
  return (
    <div className="tg-chips">
      <span className="tg-fit-badge">Cocok {Math.round(job.fitScore)}%</span>
      <span className="tg-chance-badge">Peluang {Math.round(job.acceptanceChance)}%</span>
      <span className={`tg-competition ${competitionTone(job.competitionLevel)}`}>
        Persaingan {job.competitionLevel} ({job.applicantTotal} pelamar)
      </span>
    </div>
  );
}

function JobListItem({
  job,
  detailUrl,
  navigate,
  loggedIn,
  isSaved,
  saving,
  onToggleSaved,
  onDismiss,
}: {
  job: EnrichedJob;
  detailUrl: string;
  navigate: PortalProps['navigate'];
  loggedIn: boolean;
  isSaved: boolean;
  saving: boolean;
  onToggleSaved?: (job: EnrichedJob) => void;
  onDismiss?: (job: EnrichedJob) => void;
}) {
  return (
    <li className="tg-job">
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.875rem', minWidth: 0 }}>
        <img
          className="tg-company-logo"
          src={job.companyLogoUrl || '/brand/talentgage-lab.svg'}
          alt=""
          width={48}
          height={48}
          loading="lazy"
        />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
            <h3>
              <PortalLink className="tg-inline-link" to={detailUrl} navigate={navigate}>
                {job.title} <Arrow />
              </PortalLink>
            </h3>
            {job.freshnessLabel && <span className="tg-fresh-badge">{job.freshnessLabel}</span>}
          </div>
          <p className="tg-job-meta">
            {job.companyName} | {job.city}
          </p>
          <div className="tg-chips">
            <span className="tg-chip">{job.workMode}</span>
            <span className="tg-chip">{job.employmentType}</span>
            <span className="tg-chip">{job.education}</span>
            <span className="tg-chip">{job.experience}</span>
          </div>
          <JobBadges job={job} />
        </div>
      </div>
      <div className="tg-job-side">
        <p className="tg-job-salary">
          {salaryLabel(job.salary)}
          {job.salary && <small>per bulan</small>}
        </p>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: '0.35rem',
          }}
        >
          {loggedIn && onToggleSaved && (
            <SaveJobButton job={job} isSaved={isSaved} pending={saving} onToggle={onToggleSaved} />
          )}
          {onDismiss && (
            <button
              type="button"
              className="tg-reset"
              onClick={() => onDismiss(job)}
              aria-label={`Kurang cocok dengan ${job.title}`}
            >
              Kurang cocok
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

function JobDetail({
  id,
  backTo,
  navigate,
  accountsEnabled,
  loggedIn,
  savedSet,
  savingJobId,
  saveError,
  csrf,
  onToggleSaved,
}: {
  id: string;
  backTo: string;
  navigate: PortalProps['navigate'];
  accountsEnabled: boolean;
  loggedIn: boolean;
  savedSet: Set<string>;
  savingJobId: string | null;
  saveError: string;
  csrf?: string;
  onToggleSaved?: (job: EnrichedJob) => void;
}) {
  const [detail, setDetail] = useState<JobDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [trendPeriod, setTrendPeriod] = useState<TrendPeriod>('daily');
  const [aiResult, setAiResult] = useState<AiMatchResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [copiedLetter, setCopiedLetter] = useState(false);

  const trackedJobIdRef = useRef<string | null>(null);
  const detailRef = useRef<HTMLElement>(null);

  useScrollRevealSections(
    detailRef,
    '.tg-facts, .tg-trend-card, .tg-ai-match-panel, .tg-description',
    detail?.job.id ?? '',
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setDetail(null);
    setAiResult(null);
    setAiError('');
    setCopiedLetter(false);

    fetchJobDetail(id, controller.signal)
      .then(data => {
        if (!controller.signal.aborted) {
          setDetail(data);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : 'Detail lowongan belum dapat dimuat saat ini.',
          );
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [id, attempt]);

  useEffect(() => {
    if (!detail) return;
    if (trackedJobIdRef.current === detail.job.id) return;
    trackedJobIdRef.current = detail.job.id;
    trackEvent(
      {
        eventType: 'view_job',
        jobId: detail.job.id,
        regionId: detail.job.regionId,
        sector: detail.company.sector,
        workMode: detail.job.workMode,
        skills: detail.job.skillsRequired,
      },
      csrf,
    );
  }, [detail, csrf]);

  async function handleAiMatch() {
    if (!detail || aiLoading) return;
    setAiLoading(true);
    setAiError('');
    try {
      const result = await requestAiJobMatch(detail.job.id, csrf ?? '');
      setAiResult(result);
    } catch (err: unknown) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Analisis kecocokan AI belum dapat dibuat. Silakan coba lagi.',
      );
    } finally {
      setAiLoading(false);
    }
  }

  async function handleCopyCoverLetter(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLetter(true);
      window.setTimeout(() => setCopiedLetter(false), 2000);
    } catch {
      setCopiedLetter(false);
    }
  }

  if (loading) {
    return (
      <article className="tg-detail tg-arrive">
        <PortalLink className="tg-inline-link" to={backTo} navigate={navigate}>
          <Arrow direction="left" /> Kembali ke lowongan
        </PortalLink>
        <p role="status">Memuat detail lowongan...</p>
      </article>
    );
  }

  if (error || !detail) {
    return (
      <article className="tg-detail tg-arrive">
        <PortalLink className="tg-inline-link" to={backTo} navigate={navigate}>
          <Arrow direction="left" /> Kembali ke lowongan
        </PortalLink>
        <EmptyResults
          title="Lowongan tidak ditemukan"
          message={error || 'Lowongan yang Anda cari belum tersedia atau telah ditutup.'}
          actionLabel="Muat ulang"
          onClear={() => setAttempt(count => count + 1)}
        />
      </article>
    );
  }

  const { job, company, trends, matchBreakdown } = detail;
  const applyHref = safeExternalUrl(job.applyUrl) ?? safeExternalUrl(company.careerUrl) ?? '#';
  const points = trends[trendPeriod] ?? [];
  const maxApplicants = Math.max(1, ...points.map(point => point.applicants));
  const isSaved = savedSet.has(job.id);

  return (
    <article ref={detailRef} className="tg-detail tg-arrive">
      <PortalLink className="tg-inline-link" to={backTo} navigate={navigate}>
        <Arrow direction="left" /> Kembali ke lowongan
      </PortalLink>

      <header className="tg-intro tg-detail-head">
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem', minWidth: 0, flex: '1 1 22rem' }}>
          <img
            className="tg-company-logo tg-company-logo--lg"
            src={company.logoUrl || job.companyLogoUrl || '/brand/talentgage-lab.svg'}
            alt=""
            width={56}
            height={56}
          />
          <div style={{ minWidth: 0 }}>
            <h1 tabIndex={-1}>{job.title}</h1>
            <p>
              <PortalLink to={`/perusahaan/${company.id}`} navigate={navigate}>
                {company.name}
              </PortalLink>{' '}
              | {job.city}
              {job.freshnessLabel ? (
                <>
                  {' '}
                  <span className="tg-fresh-badge">{job.freshnessLabel}</span>
                </>
              ) : null}
            </p>
            <div className="tg-chips">
              <span className="tg-chip">{job.workMode}</span>
              <span className="tg-chip">{job.employmentType}</span>
              <span className="tg-chip">{salaryLabel(job.salary)}</span>
            </div>
          </div>
        </div>
        <div className="tg-detail-actions" style={{ flexWrap: 'wrap', gap: '0.6rem' }}>
          {applyHref !== '#' && (
            <a
              className="tg-apply-cta"
              href={applyHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackEvent(
                  {
                    eventType: 'apply_click',
                    jobId: job.id,
                    regionId: job.regionId,
                    sector: company.sector,
                  },
                  csrf,
                )
              }
            >
              Lamar di Situs Perusahaan <Arrow direction="out" />
            </a>
          )}
          {loggedIn && onToggleSaved ? (
            <SaveJobButton
              job={job}
              isSaved={isSaved}
              pending={savingJobId === job.id}
              onToggle={onToggleSaved}
            />
          ) : (
            accountsEnabled && (
              <PortalLink className="tg-inline-link" to="/masuk" navigate={navigate}>
                Masuk untuk menyimpan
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
        <div>
          <dt>Mode dan tipe kerja</dt>
          <dd>
            {job.workMode} | {job.employmentType}
          </dd>
        </div>
        <div>
          <dt>Sumber lowongan</dt>
          <dd>{job.source || 'Portal perusahaan'}</dd>
        </div>
      </dl>

      <section className="tg-trend-card" aria-labelledby="tg-trend-heading">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
          <div>
            <h2 id="tg-trend-heading" style={{ fontSize: '1.125rem' }}>
              Tren pelamar dan peluang diterima
            </h2>
            <p style={{ color: 'var(--tg-muted)', fontSize: '0.875rem', marginTop: '0.2rem' }}>
              Total pelamar: <strong>{job.applicantTotal}</strong> | Estimasi rasio diterima:{' '}
              <strong>{job.estimatedAcceptanceRate.toFixed(1)}%</strong>
            </p>
          </div>
          <div className="tg-chips" style={{ marginTop: 0 }}>
            <span className="tg-chance-badge">
              Estimasi Peluang Kamu: {Math.round(job.acceptanceChance)}%
            </span>
            <span className={`tg-competition ${competitionTone(job.competitionLevel)}`}>
              Persaingan {job.competitionLevel}
            </span>
          </div>
        </div>

        <div className="tg-trend-tabs" role="tablist" aria-label="Rentang waktu tren pelamar">
          {(
            [
              ['daily', 'Harian'],
              ['weekly', 'Mingguan'],
              ['monthly', 'Bulanan'],
            ] as const
          ).map(([period, label]) => (
            <button
              key={period}
              type="button"
              role="tab"
              aria-selected={trendPeriod === period}
              onClick={() => setTrendPeriod(period)}
            >
              {label}
            </button>
          ))}
        </div>

        {points.length > 0 ? (
          <div className="tg-trend-bars" role="img" aria-label={`Grafik pelamar ${trendPeriod}`}>
            {points.map(point => {
              const heightPct = Math.max(6, Math.round((point.applicants / maxApplicants) * 100));
              return (
                <div key={point.label} className="tg-trend-bar">
                  <span>{point.applicants}</span>
                  <div
                    style={{
                      width: '100%',
                      height: '5.5rem',
                      display: 'flex',
                      alignItems: 'flex-end',
                      justifyContent: 'center',
                    }}
                  >
                    <div
                      className="tg-trend-bar-fill"
                      style={{ height: `${heightPct}%` }}
                      title={`${point.label}: ${point.applicants} pelamar (estimasi diterima ${point.acceptedEstimate})`}
                    />
                  </div>
                  <span>{point.label}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="tg-job-meta">Belum ada data aktivitas pelamar untuk periode ini.</p>
        )}
      </section>

      <section className="tg-ai-match-panel" aria-labelledby="tg-match-heading">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
          <div>
            <h2 id="tg-match-heading" style={{ fontSize: '1.125rem' }}>
              Rincian kecocokan profil
            </h2>
            <p style={{ color: 'var(--tg-muted)', fontSize: '0.875rem', marginTop: '0.2rem' }}>
              Skor kecocokan keseluruhan: <strong>{Math.round(matchBreakdown.overall)}%</strong>
            </p>
          </div>
          <button
            type="button"
            className="tg-apply-cta"
            disabled={aiLoading}
            onClick={handleAiMatch}
          >
            {aiLoading ? 'Menganalisa kecocokan...' : 'Analisa Mendalam dengan AI'}
          </button>
        </div>

        <div className="tg-match-grid">
          <div>
            <p className="tg-job-meta">Keahlian</p>
            <strong>{Math.round(matchBreakdown.skillScore)}%</strong>
          </div>
          <div>
            <p className="tg-job-meta">Pendidikan &amp; Jurusan</p>
            <strong>
              {Math.round(matchBreakdown.educationScore)}%
              {matchBreakdown.majorMatch ? ' (Jurusan sesuai)' : ''}
            </strong>
          </div>
          <div>
            <p className="tg-job-meta">Pengalaman</p>
            <strong>{Math.round(matchBreakdown.experienceScore)}%</strong>
          </div>
          <div>
            <p className="tg-job-meta">Lokasi</p>
            <strong>{Math.round(matchBreakdown.locationScore)}%</strong>
          </div>
          <div>
            <p className="tg-job-meta">Gaji</p>
            <strong>{Math.round(matchBreakdown.salaryScore)}%</strong>
          </div>
        </div>

        {(matchBreakdown.matchedSkills.length > 0 || matchBreakdown.missingSkills.length > 0) && (
          <div style={{ display: 'grid', gap: '0.6rem' }}>
            {matchBreakdown.matchedSkills.length > 0 && (
              <div>
                <p className="tg-job-meta" style={{ marginBottom: '0.35rem' }}>
                  Keahlian yang cocok
                </p>
                <ul className="tg-skill-tags">
                  {matchBreakdown.matchedSkills.map(skill => (
                    <li
                      key={skill}
                      style={{
                        background: '#e6f3ef',
                        borderColor: '#9dc9bc',
                        color: '#114b47',
                      }}
                    >
                      {skill}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {matchBreakdown.missingSkills.length > 0 && (
              <div>
                <p className="tg-job-meta" style={{ marginBottom: '0.35rem' }}>
                  Keahlian yang perlu diperkuat
                </p>
                <ul className="tg-skill-tags">
                  {matchBreakdown.missingSkills.map(skill => (
                    <li
                      key={skill}
                      style={{
                        background: '#f5f8f6',
                        color: 'var(--tg-muted)',
                      }}
                    >
                      {skill}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {matchBreakdown.reasons.length > 0 && (
          <div>
            <p className="tg-job-meta" style={{ marginBottom: '0.35rem' }}>
              Catatan evaluasi
            </p>
            <ul style={{ margin: 0, paddingLeft: '1.2rem', display: 'grid', gap: '0.25rem' }}>
              {matchBreakdown.reasons.map((reason, idx) => (
                <li key={idx}>{reason}</li>
              ))}
            </ul>
          </div>
        )}

        {aiError && (
          <p className="tg-save-error" role="alert">
            {aiError}
          </p>
        )}

        {aiResult && (
          <div
            style={{
              padding: '1rem',
              borderRadius: '0.5rem',
              background: '#fff',
              border: '1px solid var(--tg-line)',
              display: 'grid',
              gap: '0.75rem',
            }}
          >
            <div>
              <h3 style={{ fontSize: '1rem' }}>Ringkasan Analisa AI</h3>
              <p style={{ marginTop: '0.3rem' }}>{aiResult.summary}</p>
            </div>
            {aiResult.strengths.length > 0 && (
              <div>
                <h4 style={{ fontSize: '0.9375rem' }}>Kekuatan utama</h4>
                <ul style={{ margin: '0.25rem 0 0', paddingLeft: '1.2rem' }}>
                  {aiResult.strengths.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {aiResult.gaps.length > 0 && (
              <div>
                <h4 style={{ fontSize: '0.9375rem' }}>Celah yang perlu diperhatikan</h4>
                <ul style={{ margin: '0.25rem 0 0', paddingLeft: '1.2rem' }}>
                  {aiResult.gaps.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {aiResult.actionItems.length > 0 && (
              <div>
                <h4 style={{ fontSize: '0.9375rem' }}>Langkah persiapan lamaran</h4>
                <ul style={{ margin: '0.25rem 0 0', paddingLeft: '1.2rem' }}>
                  {aiResult.actionItems.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {aiResult.coverLetterDraft && (
              <div
                style={{
                  padding: '0.85rem',
                  borderRadius: '0.375rem',
                  background: '#f5f8f6',
                  border: '1px solid var(--tg-line)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                  }}
                >
                  <h4 style={{ fontSize: '0.9375rem' }}>Draf surat lamaran</h4>
                  <button
                    type="button"
                    className="tg-reset"
                    onClick={() => handleCopyCoverLetter(aiResult.coverLetterDraft ?? '')}
                  >
                    {copiedLetter ? 'Tersalin' : 'Salin draf'}
                  </button>
                </div>
                <p style={{ whiteSpace: 'pre-line', marginTop: '0.45rem', fontSize: '0.9375rem' }}>
                  {aiResult.coverLetterDraft}
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="tg-description">
        <h2>Gambaran pekerjaan</h2>
        <p>{job.description}</p>
        {job.task && <p>{job.task}</p>}
        {job.majorsPreferred.length > 0 && (
          <p>Jurusan yang diutamakan: {job.majorsPreferred.join(', ')}</p>
        )}
        {job.skillsRequired.length > 0 && (
          <div style={{ marginTop: '0.75rem' }}>
            <p className="tg-job-meta" style={{ marginBottom: '0.35rem' }}>
              Keahlian yang dibutuhkan
            </p>
            <ul className="tg-skill-tags">
              {job.skillsRequired.map(skill => (
                <li key={skill}>{skill}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section
        className="tg-description"
        aria-labelledby="tg-detail-company-heading"
        style={{ paddingTop: '1.25rem', borderTop: '1px solid var(--tg-line)' }}
      >
        <h2 id="tg-detail-company-heading">Tentang {company.name}</h2>
        <p className="tg-job-meta">
          {company.sector} | {company.city}
        </p>
        <p>{company.description}</p>
        <CompanySocialRow
          websiteUrl={company.websiteUrl}
          careerUrl={company.careerUrl}
          socials={company.socials}
        />
        <PortalLink className="tg-inline-link" to={`/perusahaan/${company.id}`} navigate={navigate}>
          Lihat semua lowongan di {company.name} <Arrow />
        </PortalLink>
      </section>
    </article>
  );
}

function JobCatalog({
  query,
  placement = '',
  education = '',
  experience = '',
  company = '',
  workMode = '',
  employmentType = '',
  min: minText = '',
  max: maxText = '',
  includeUnknown = false,
  sort = 'default',
  savedOnly = false,
  page = 1,
  detailId,
  backTo,
  navigate,
  accountsEnabled,
  loggedIn,
  savedJobs,
  csrf,
  savingJobId,
  saveError,
  onToggleSaved,
}: Omit<PortalProps, 'view' | 'onToggleSaved'> & {
  savingJobId: string | null;
  saveError: string;
  onToggleSaved?: (job: EnrichedJob) => void;
}) {
  const [keyword, setKeyword] = useState(query);
  const [minInput, setMinInput] = useState(minText);
  const [maxInput, setMaxInput] = useState(maxText);
  const [companies, setCompanies] = useState<EnrichedCompany[]>([]);
  const [jobsData, setJobsData] = useState<JobsListResponse | null>(null);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [jobsError, setJobsError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [suggestData, setSuggestData] = useState<SearchSuggestResponse | null>(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [activeSuggestIndex, setActiveSuggestIndex] = useState(-1);

  const keywordInput = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    setKeyword(query);
  }, [query]);

  useEffect(() => {
    setMinInput(minText);
  }, [minText]);

  useEffect(() => {
    setMaxInput(maxText);
  }, [maxText]);

  const savedSet = useMemo(() => new Set(savedJobs), [savedJobs]);
  const dismissedSet = useMemo(() => new Set(dismissedIds), [dismissedIds]);

  useEffect(() => {
    const controller = new AbortController();
    fetchCompanies(undefined, controller.signal)
      .then(res => {
        if (!controller.signal.aborted) {
          setCompanies(res.companies);
        }
      })
      .catch(() => {
        // Keep dropdown usable even if companies list fails silently.
      });
    return () => controller.abort();
  }, []);

  function buildCurrentParams(overrides: Partial<JobUrlParams> = {}): JobUrlParams {
    return {
      q: keyword.trim(),
      lokasi: placement,
      pendidikan: education,
      pengalaman: experience,
      perusahaan: company,
      workMode,
      employmentType,
      gajiMin: minInput.trim(),
      gajiMax: maxInput.trim(),
      tanpaGaji: includeUnknown,
      urut: sort,
      tersimpan: savedOnly,
      page,
      ...overrides,
    };
  }

  function updateUrl(overrides: Partial<JobUrlParams>, resetPage = true) {
    const nextOverrides = resetPage && overrides.page === undefined ? { ...overrides, page: 1 } : overrides;
    navigate(buildJobsUrl(buildCurrentParams(nextOverrides)));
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
          workMode,
          employmentType,
          gajiMin: nextMin,
          gajiMax: nextMax,
          tanpaGaji: includeUnknown,
          urut: sort,
          tersimpan: savedOnly,
          page: 1,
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
    workMode,
    employmentType,
    includeUnknown,
    sort,
    savedOnly,
    navigate,
  ]);

  useEffect(() => {
    if (detailId || !suggestOpen) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetchSearchSuggestions(keyword.trim(), controller.signal)
        .then(res => {
          if (!controller.signal.aborted) {
            setSuggestData(res);
            setActiveSuggestIndex(-1);
          }
        })
        .catch(() => {
          // Autocomplete suggestions are optional.
        });
    }, 150);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [detailId, keyword, suggestOpen]);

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

  useEffect(() => {
    if (detailId) return;
    if (salaryError) {
      setJobsLoading(false);
      setJobsError('');
      return;
    }

    const controller = new AbortController();
    setJobsLoading(true);
    setJobsError('');

    const regionId = resolveRegionId(placement);
    const apiSort = sort === 'recommended' ? 'fit' : sort === 'newest' ? 'default' : sort;
    const clientSalaryMode = includeUnknown && hasSalaryBounds;

    fetchJobs(
      {
        q: query.trim() || undefined,
        regionId,
        education: education || undefined,
        experience: experience || undefined,
        workMode: workMode || undefined,
        employmentType: employmentType || undefined,
        companyId: company || undefined,
        salaryMin: !clientSalaryMode && min !== null ? min : undefined,
        salaryMax: !clientSalaryMode && max !== null ? max : undefined,
        sort: apiSort,
        page: savedOnly || clientSalaryMode ? 1 : page,
        limit: savedOnly || clientSalaryMode ? 100 : PAGE_LIMIT,
      },
      controller.signal,
    )
      .then(res => {
        if (!controller.signal.aborted) {
          setJobsData(res);
          setJobsLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setJobsError(
            err instanceof Error ? err.message : 'Daftar lowongan belum dapat dimuat saat ini.',
          );
          setJobsLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    detailId,
    salaryError,
    query,
    placement,
    education,
    experience,
    workMode,
    employmentType,
    company,
    min,
    max,
    includeUnknown,
    hasSalaryBounds,
    sort,
    savedOnly,
    page,
    reloadTick,
  ]);

  const rawJobs = jobsData?.jobs ?? [];
  const visibleJobs = useMemo(() => {
    if (salaryError) return [];
    return rawJobs.filter(job => {
      if (dismissedSet.has(job.id)) return false;
      if (loggedIn && savedOnly && !savedSet.has(job.id)) return false;
      if (!overlapsSalary(job.salary, min, max, includeUnknown)) return false;
      return true;
    });
  }, [rawJobs, salaryError, dismissedSet, loggedIn, savedOnly, savedSet, min, max, includeUnknown]);

  const revealKey = visibleJobs.map(job => job.id).join(',');
  useStaggerReveal(listRef, '.tg-job', revealKey);

  const suggestionItems: SuggestedChip[] = useMemo(() => {
    if (!suggestData) return [];
    if (suggestData.suggestions.length > 0) return suggestData.suggestions.slice(0, 8);
    return suggestData.popularRoles.slice(0, 5).map(role => ({
      label: role,
      kind: 'role',
      value: role,
      reason: 'Posisi populer',
      score: 1,
    }));
  }, [suggestData]);

  if (detailId) {
    return (
      <JobDetail
        id={detailId}
        backTo={backTo ?? buildJobsUrl(buildCurrentParams())}
        navigate={navigate}
        accountsEnabled={accountsEnabled}
        loggedIn={loggedIn}
        savedSet={savedSet}
        savingJobId={savingJobId}
        saveError={saveError}
        csrf={csrf}
        onToggleSaved={onToggleSaved}
      />
    );
  }

  const locations: [string, string][] = [
    ['', 'Semua kota'],
    ...REGIONS.map((region): [string, string] => [region.name, region.name]),
  ];
  if (placement && !locations.some(([value]) => value === placement)) {
    locations.push([placement, placement]);
  }

  const companyOptions: [string, string][] = [
    ['', 'Semua perusahaan'],
    ...[...companies]
      .sort((a, b) => a.name.localeCompare(b.name, 'id'))
      .map((item): [string, string] => [item.id, item.name]),
  ];
  if (company && !companyOptions.some(([value]) => value === company)) {
    companyOptions.push([company, company]);
  }

  const filterDirty = Boolean(
    placement ||
      education ||
      experience ||
      company ||
      workMode ||
      employmentType ||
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
    setSuggestOpen(false);
    trackEvent(
      {
        eventType: 'search',
        query: next || undefined,
        regionId: resolveRegionId(placement),
        workMode: workMode || undefined,
      },
      csrf,
    );
    updateUrl({ q: next });
  }

  function applyFilterChange(overrides: Partial<JobUrlParams>) {
    const nextPlacement = overrides.lokasi !== undefined ? overrides.lokasi : placement;
    const nextWorkMode = overrides.workMode !== undefined ? overrides.workMode : workMode;
    trackEvent(
      {
        eventType: 'filter',
        query: keyword.trim() || undefined,
        regionId: resolveRegionId(nextPlacement),
        workMode: nextWorkMode || undefined,
      },
      csrf,
    );
    updateUrl(overrides);
  }

  function syncSalaryOnBlur() {
    const nextMin = minInput.trim();
    const nextMax = maxInput.trim();
    if (nextMin !== minText || nextMax !== maxText) {
      applyFilterChange({ gajiMin: nextMin, gajiMax: nextMax });
    }
  }

  function handleDismissJob(job: EnrichedJob) {
    setDismissedIds(prev => (prev.includes(job.id) ? prev : [...prev, job.id]));
    trackEvent(
      {
        eventType: 'dismiss_job',
        jobId: job.id,
        regionId: job.regionId,
        sector: job.companySector,
        workMode: job.workMode,
      },
      csrf,
    );
  }

  function selectSuggestion(chip: SuggestedChip) {
    setSuggestOpen(false);
    setActiveSuggestIndex(-1);
    if (chip.kind === 'region') {
      const cityName = REGION_NAMES.get(chip.value) ?? chip.label;
      trackEvent(
        {
          eventType: 'filter',
          regionId: chip.value,
          workMode: workMode || undefined,
        },
        csrf,
      );
      updateUrl({ lokasi: cityName });
      return;
    }
    setKeyword(chip.value);
    trackEvent(
      {
        eventType: 'search',
        query: chip.value,
        regionId: resolveRegionId(placement),
        workMode: workMode || undefined,
      },
      csrf,
    );
    updateUrl({ q: chip.value });
  }

  function handleKeywordKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!suggestOpen || suggestionItems.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveSuggestIndex(prev => (prev + 1) % suggestionItems.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveSuggestIndex(prev => (prev <= 0 ? suggestionItems.length - 1 : prev - 1));
    } else if (event.key === 'Escape') {
      setSuggestOpen(false);
      setActiveSuggestIndex(-1);
    } else if (event.key === 'Enter' && activeSuggestIndex >= 0) {
      event.preventDefault();
      const chosen = suggestionItems[activeSuggestIndex];
      if (chosen) selectSuggestion(chosen);
    }
  }

  const currentParams = buildCurrentParams();
  const clientFiltered = savedOnly || (includeUnknown && hasSalaryBounds);
  const totalCount = clientFiltered
    ? visibleJobs.length
    : Math.max(visibleJobs.length, (jobsData?.total ?? 0) - dismissedIds.length);
  const totalPages = clientFiltered ? 1 : Math.max(1, jobsData?.totalPages ?? 1);
  const currentPage = Math.min(Math.max(1, page), totalPages);

  return (
    <>
      <header className="tg-intro">
        <h1 tabIndex={-1}>Lowongan Kerja</h1>
        <p>
          Temukan posisi kerja aktif dan informasi penempatan di 27 kabupaten dan kota Jawa Barat.
        </p>
      </header>

      <form className="tg-search" role="search" aria-label="Cari lowongan" onSubmit={search}>
        <div style={{ position: 'relative', minWidth: 0 }}>
          <label className="tg-field" htmlFor="tg-keyword">
            Kata kunci
            <input
              ref={keywordInput}
              type="search"
              id="tg-keyword"
              name="q"
              value={keyword}
              onFocus={() => setSuggestOpen(true)}
              onBlur={() => {
                window.setTimeout(() => setSuggestOpen(false), 120);
              }}
              onChange={event => {
                setKeyword(event.target.value);
                setSuggestOpen(true);
              }}
              onKeyDown={handleKeywordKeyDown}
              maxLength={100}
              autoComplete="off"
              aria-expanded={suggestOpen && suggestionItems.length > 0}
              aria-autocomplete="list"
              placeholder="Posisi, keahlian, perusahaan, atau kota"
            />
          </label>
          {suggestOpen && suggestionItems.length > 0 && (
            <div className="tg-suggest-box">
              <ul className="tg-suggest-list" role="listbox" aria-label="Saran pencarian">
                {suggestionItems.map((item, idx) => (
                  <li key={`${item.kind}-${item.value}-${idx}`}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={idx === activeSuggestIndex}
                      onMouseDown={event => {
                        event.preventDefault();
                        selectSuggestion(item);
                      }}
                    >
                      <span>{item.label}</span>
                      <small style={{ color: 'var(--tg-muted)' }}>{item.reason}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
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
              onChange={value => applyFilterChange({ lokasi: value })}
              options={locations}
            />
            <FilterSelect
              label="Mode kerja"
              value={workMode}
              onChange={value => applyFilterChange({ workMode: value })}
              options={[
                ['', 'Semua mode kerja'],
                ...WORK_MODE_OPTIONS.map((value): [string, string] => [value, value]),
              ]}
            />
            <FilterSelect
              label="Tipe kerja"
              value={employmentType}
              onChange={value => applyFilterChange({ employmentType: value })}
              options={[
                ['', 'Semua tipe kerja'],
                ...EMPLOYMENT_TYPE_OPTIONS.map((value): [string, string] => [value, value]),
              ]}
            />
            <FilterSelect
              label="Pendidikan minimum"
              value={education}
              onChange={value => applyFilterChange({ pendidikan: value })}
              options={[
                ['', 'Semua pendidikan'],
                ...EDUCATION_OPTIONS.map((value): [string, string] => [value, value]),
              ]}
            />
            <FilterSelect
              label="Pengalaman minimum"
              value={experience}
              onChange={value => applyFilterChange({ pengalaman: value })}
              options={[
                ['', 'Semua pengalaman'],
                ...EXPERIENCE_OPTIONS.map((value): [string, string] => [value, value]),
              ]}
            />
            <FilterSelect
              label="Perusahaan"
              value={company}
              onChange={value => applyFilterChange({ perusahaan: value })}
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
                onChange={event => applyFilterChange({ tanpaGaji: event.target.checked })}
                disabled={!hasSalaryBounds}
              />{' '}
              Sertakan posisi tanpa info gaji
            </label>
            {loggedIn && (
              <label className="tg-check">
                <input
                  type="checkbox"
                  checked={savedOnly}
                  onChange={event => applyFilterChange({ tersimpan: event.target.checked })}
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
                  ? 'Perbaiki rentang gaji untuk menampilkan hasil pencarian.'
                  : jobsLoading && !jobsData
                    ? 'Memuat daftar lowongan...'
                    : `${totalCount} lowongan${query ? ` untuk "${query}"` : ''}${placement ? ` di ${placement}` : ''}`}
              </p>
            </div>
            <FilterSelect
              label="Urutkan"
              value={sort}
              onChange={value => applyFilterChange({ urut: value })}
              options={[
                ['default', 'Paling relevan'],
                ['recommended', 'Paling cocok'],
                ['newest', 'Terbaru'],
                ['title', 'Judul A-Z'],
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

          {jobsError && (
            <EmptyResults
              title="Daftar lowongan belum dapat dimuat"
              message={jobsError}
              actionLabel="Coba lagi"
              onClear={() => setReloadTick(count => count + 1)}
            />
          )}

          {!jobsError && !!visibleJobs.length && (
            <ul ref={listRef} className="tg-list">
              {visibleJobs.map(job => (
                <JobListItem
                  key={job.id}
                  job={job}
                  detailUrl={buildJobsUrl(currentParams, job.id)}
                  navigate={navigate}
                  loggedIn={loggedIn}
                  isSaved={savedSet.has(job.id)}
                  saving={savingJobId === job.id}
                  onToggleSaved={onToggleSaved}
                  onDismiss={handleDismissJob}
                />
              ))}
            </ul>
          )}

          {!jobsError && !jobsLoading && !salaryError && visibleJobs.length === 0 && (
            <EmptyResults title="Lowongan tidak ditemukan" onClear={clearSearch} />
          )}

          {!jobsError && totalPages > 1 && !savedOnly && (
            <nav className="tg-pagination" aria-label="Navigasi halaman lowongan">
              <span style={{ color: 'var(--tg-muted)', fontSize: '0.875rem' }}>
                Halaman {currentPage} dari {totalPages}
              </span>
              <div className="tg-pagination-controls">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => updateUrl({ page: currentPage - 1 }, false)}
                >
                  Sebelumnya
                </button>
                {buildPageNumbers(currentPage, totalPages).map((entry, idx) =>
                  entry === 'ellipsis' ? (
                    <span key={`ellipsis-${idx}`} style={{ paddingInline: '0.25rem', color: 'var(--tg-muted)' }}>
                      ...
                    </span>
                  ) : (
                    <button
                      key={entry}
                      type="button"
                      aria-current={entry === currentPage ? 'page' : undefined}
                      onClick={() => updateUrl({ page: entry }, false)}
                    >
                      {entry}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => updateUrl({ page: currentPage + 1 }, false)}
                >
                  Berikutnya
                </button>
              </div>
            </nav>
          )}
        </section>
      </div>
    </>
  );
}

function CompanyDetail({
  id,
  backTo,
  navigate,
  loggedIn,
  savedSet,
  savingJobId,
  saveError,
  onToggleSaved,
}: {
  id: string;
  backTo: string;
  navigate: PortalProps['navigate'];
  loggedIn: boolean;
  savedSet: Set<string>;
  savingJobId: string | null;
  saveError: string;
  onToggleSaved?: (job: EnrichedJob) => void;
}) {
  const [detail, setDetail] = useState<CompanyDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const jobsRef = useRef<HTMLUListElement>(null);
  const detailRef = useRef<HTMLElement>(null);

  useScrollRevealSections(
    detailRef,
    '.tg-company-desc, .tg-company-jobs',
    detail?.company.id ?? '',
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setDetail(null);

    fetchCompanyDetail(id, controller.signal)
      .then(data => {
        if (!controller.signal.aborted) {
          setDetail(data);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : 'Profil perusahaan belum dapat dimuat saat ini.',
          );
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [id, attempt]);

  const revealKey = detail?.jobs.map(job => job.id).join(',') ?? '';
  useStaggerReveal(jobsRef, '.tg-job', revealKey);

  if (loading) {
    return (
      <article className="tg-detail tg-arrive">
        <PortalLink className="tg-inline-link" to={backTo} navigate={navigate}>
          <Arrow direction="left" /> Kembali ke perusahaan
        </PortalLink>
        <p role="status">Memuat profil perusahaan...</p>
      </article>
    );
  }

  if (error || !detail) {
    return (
      <article className="tg-detail tg-arrive">
        <PortalLink className="tg-inline-link" to={backTo} navigate={navigate}>
          <Arrow direction="left" /> Kembali ke perusahaan
        </PortalLink>
        <EmptyResults
          title="Perusahaan tidak ditemukan"
          message={error || 'Profil perusahaan yang Anda buka tidak tersedia.'}
          actionLabel="Muat ulang"
          onClear={() => setAttempt(count => count + 1)}
        />
      </article>
    );
  }

  const { company, jobs } = detail;

  return (
    <article ref={detailRef} className="tg-detail tg-arrive">
      <PortalLink className="tg-inline-link" to={backTo} navigate={navigate}>
        <Arrow direction="left" /> Kembali ke perusahaan
      </PortalLink>

      <header className="tg-intro" style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem' }}>
        <img
          className="tg-company-logo tg-company-logo--lg"
          src={company.logoUrl || '/brand/talentgage-lab.svg'}
          alt=""
          width={56}
          height={56}
        />
        <div>
          <h1 tabIndex={-1}>{company.name}</h1>
          <p>
            {company.sector} | {company.city} | {company.jobCount} lowongan
          </p>
        </div>
      </header>

      <p className="tg-company-desc">{company.description}</p>
      <CompanySocialRow
        websiteUrl={company.websiteUrl}
        careerUrl={company.careerUrl}
        socials={company.socials}
      />

      <section className="tg-company-jobs" aria-labelledby="tg-company-jobs-heading">
        <h2 id="tg-company-jobs-heading">Lowongan terbuka ({jobs.length})</h2>
        {saveError && (
          <p className="tg-save-error" role="alert">
            {saveError}
          </p>
        )}
        {jobs.length > 0 ? (
          <ul ref={jobsRef} className="tg-list">
            {jobs.map(job => (
              <JobListItem
                key={job.id}
                job={job}
                detailUrl={buildJobsUrl({}, job.id)}
                navigate={navigate}
                loggedIn={loggedIn}
                isSaved={savedSet.has(job.id)}
                saving={savingJobId === job.id}
                onToggleSaved={onToggleSaved}
              />
            ))}
          </ul>
        ) : (
          <p className="tg-job-meta">Belum ada lowongan aktif untuk perusahaan ini.</p>
        )}
      </section>
    </article>
  );
}

function CompanyCatalog({
  detailId,
  backTo,
  navigate,
  loggedIn,
  savedJobs,
  savingJobId,
  saveError,
  onToggleSaved,
}: {
  detailId?: string;
  backTo?: string;
  navigate: PortalProps['navigate'];
  loggedIn: boolean;
  savedJobs: string[];
  savingJobId: string | null;
  saveError: string;
  onToggleSaved?: (job: EnrichedJob) => void;
}) {
  const [keyword, setKeyword] = useState('');
  const [sector, setSector] = useState('');
  const [city, setCity] = useState('');
  const [companies, setCompanies] = useState<EnrichedCompany[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  const keywordInput = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const savedSet = useMemo(() => new Set(savedJobs), [savedJobs]);

  useEffect(() => {
    if (detailId) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    fetchCompanies(undefined, controller.signal)
      .then(res => {
        if (!controller.signal.aborted) {
          setCompanies(res.companies);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : 'Daftar perusahaan belum dapat dimuat saat ini.',
          );
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [detailId, attempt]);

  const companyCities = choices(
    'Semua lokasi',
    companies.map(item => item.city),
  );
  const companySectors = choices(
    'Semua sektor',
    companies.map(item => item.sector),
  );

  const results = useMemo(
    () =>
      companies.filter(
        item =>
          (!sector || item.sector === sector) &&
          (!city || item.city === city) &&
          matchesKeyword(keyword, `${item.name} ${item.sector} ${item.city} ${item.description}`),
      ),
    [companies, sector, city, keyword],
  );

  const revealKey = results.map(item => item.id).join(',');
  useStaggerReveal(listRef, 'li', revealKey);

  if (detailId) {
    return (
      <CompanyDetail
        id={detailId}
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
        <p>Daftar perusahaan dan pemberi kerja aktif di Jawa Barat.</p>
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
        <FilterSelect label="Lokasi" value={city} onChange={setCity} options={companyCities} />
      </div>

      <section className="tg-company-results" aria-labelledby="tg-company-results">
        <h2 id="tg-company-results">Hasil pencarian</h2>
        <p role="status">
          {loading ? 'Memuat daftar perusahaan...' : `${results.length} perusahaan`}
        </p>

        {error && (
          <EmptyResults
            title="Daftar perusahaan belum dapat dimuat"
            message={error}
            actionLabel="Coba lagi"
            onClear={() => setAttempt(count => count + 1)}
          />
        )}

        {!error && !loading && results.length > 0 && (
          <ul ref={listRef} className="tg-company-list">
            {results.map(item => (
              <li key={item.id}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.875rem' }}>
                  <img
                    className="tg-company-logo"
                    src={item.logoUrl || '/brand/talentgage-lab.svg'}
                    alt=""
                    width={48}
                    height={48}
                    loading="lazy"
                  />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '0.5rem',
                      }}
                    >
                      <h3>
                        <PortalLink to={`/perusahaan/${item.id}`} navigate={navigate}>
                          {item.name}
                        </PortalLink>
                      </h3>
                      <span className="tg-chip">{item.jobCount} lowongan</span>
                    </div>
                    <p className="tg-job-meta">
                      {item.sector} | {item.city}
                    </p>
                    <p>{item.description}</p>
                    <CompanySocialRow
                      websiteUrl={item.websiteUrl}
                      careerUrl={item.careerUrl}
                      socials={item.socials}
                    />
                    <PortalLink
                      className="tg-inline-link"
                      to={`/perusahaan/${item.id}`}
                      navigate={navigate}
                    >
                      Lihat profil &amp; lowongan <Arrow />
                    </PortalLink>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        {!error && !loading && results.length === 0 && (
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
            Pembaruan data BPS: <time dateTime="2026-11-05">5 November 2026</time>.
          </p>
          <a
            href={BPS_RELEASE_URL}
            className="tg-inline-link"
            target="_blank"
            rel="noopener noreferrer"
          >
            Lihat sumber resmi BPS Jawa Barat <Arrow direction="out" />
          </a>
        </div>
      </section>
    </article>
  );
}

export default function Portal({
  view,
  loggedIn,
  savedJobs,
  csrf,
  onToggleSaved,
  ...props
}: PortalProps) {
  const [savingJobId, setSavingJobId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState('');

  const savedSet = useMemo(() => new Set(savedJobs), [savedJobs]);

  async function handleSave(job: EnrichedJob) {
    if (!onToggleSaved || savingJobId) return;
    const willSave = !savedSet.has(job.id);
    setSavingJobId(job.id);
    setSaveError('');
    try {
      await onToggleSaved(job.id);
      if (willSave) {
        trackEvent(
          {
            eventType: 'save_job',
            jobId: job.id,
            regionId: job.regionId,
            sector: job.companySector,
            workMode: job.workMode,
            skills: job.skillsRequired,
          },
          csrf,
        );
      }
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

  return (
    <main id="main-content" tabIndex={-1} className="tg-portal" lang="id">
      {view === 'lowongan' ? (
        <JobCatalog
          loggedIn={loggedIn}
          savedJobs={savedJobs}
          csrf={csrf}
          savingJobId={savingJobId}
          saveError={saveError}
          onToggleSaved={onToggleSaved ? handleSave : undefined}
          {...props}
        />
      ) : (
        <CompanyCatalog
          detailId={props.detailId}
          backTo={props.backTo}
          navigate={props.navigate}
          loggedIn={loggedIn}
          savedJobs={savedJobs}
          savingJobId={savingJobId}
          saveError={saveError}
          onToggleSaved={onToggleSaved ? handleSave : undefined}
        />
      )}
    </main>
  );
}
