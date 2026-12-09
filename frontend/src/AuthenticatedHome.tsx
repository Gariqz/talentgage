import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  fetchRecommendations,
  trackEvent,
  type RecommendationResponse,
} from './analytics/tracker';
import {
  EDUCATION_STATUS_OPTIONS,
  EXPERIENCE_OPTIONS,
  REGION_NAMES,
  buildJobsUrl,
  normalizeText,
} from './data/constants';
import { fetchCompanies, type EnrichedCompany, type EnrichedJob } from './portal/catalog';
import { SparkleAiIcon } from './components/BrandIcons';
import { useScrollRevealSections, useStaggerReveal } from './motion/useMotion';
import { SAMPLE_PROFILES } from './account/sampleProfiles';
import {
  saveProfile,
  type AuthUser,
  type Capabilities,
  type FullProfile,
  type Session,
} from './account/session';
import './landing.css';
import './portal.css';

const FALLBACK_LOGO = '/brand/talentgage-symbol.svg';

export type AuthenticatedHomeProps = {
  user: AuthUser;
  csrf: string;
  capabilities?: Capabilities;
  isPro?: boolean;
  onToggleSaved?: (jobId: string) => Promise<void> | void;
  onSessionChange: (next: Session) => void;
  navigate: (url: string) => void;
};

type CompletenessInfo = {
  percent: number;
  filled: number;
  total: number;
  missingLabels: string[];
};

function computeProfileCompleteness(profile: FullProfile | null): CompletenessInfo {
  const checks: Array<[string, boolean]> = [
    ['Domisili Jawa Barat', Boolean(profile?.domicileRegion)],
    ['Usia', profile?.age !== null && profile?.age !== undefined],
    ['Jenis kelamin', Boolean(profile?.gender)],
    ['Pendidikan terakhir', Boolean(profile?.education)],
    ['Jurusan / pengalaman', Boolean(profile?.major || profile?.experience)],
    ['Keahlian', Boolean(profile?.skills.length)],
    ['Wilayah target kerja', Boolean(profile?.regions.length)],
    ['Teks CV tersimpan', Boolean(profile?.cvText.trim())],
  ];
  const filled = checks.filter(([, ok]) => ok).length;
  const total = checks.length;
  const percent = Math.round((filled / total) * 100);
  const missingLabels = checks.filter(([, ok]) => !ok).map(([label]) => label);
  return { percent, filled, total, missingLabels };
}

function normalizePresetForSave(sample: FullProfile): FullProfile {
  const expNorm = normalizeText(sample.experience).replace(/[\u2013\u2014]/g, '-');
  const matchedExp =
    EXPERIENCE_OPTIONS.find(
      opt => normalizeText(opt).replace(/[\u2013\u2014]/g, '-') === expNorm,
    ) ?? sample.experience;
  const eduNorm = normalizeText(sample.educationStatus);
  const matchedEduStatus =
    EDUCATION_STATUS_OPTIONS.find(opt => normalizeText(opt) === eduNorm) ??
    (eduNorm.includes('kuliah')
      ? 'Sedang kuliah'
      : eduNorm.includes('sekolah')
        ? 'Sedang sekolah'
        : 'Lulus');
  return {
    ...sample,
    experience: matchedExp,
    educationStatus: matchedEduStatus,
  };
}

export default function AuthenticatedHome({
  user,
  csrf,
  capabilities,
  isPro,
  onToggleSaved,
  onSessionChange,
  navigate,
}: AuthenticatedHomeProps) {
  const hasPro = Boolean(isPro || user.subscription?.isPro);
  const homeRef = useRef<HTMLElement>(null);
  const dismissedIdsRef = useRef<Set<string>>(new Set());
  const refreshTimerRef = useRef<number | null>(null);

  const [keywordInput, setKeywordInput] = useState('');
  const [recsData, setRecsData] = useState<RecommendationResponse | null>(null);
  const [recsLoaded, setRecsLoaded] = useState(false);
  const [companies, setCompanies] = useState<EnrichedCompany[]>([]);
  const [companiesLoaded, setCompaniesLoaded] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [quickFilling, setQuickFilling] = useState(false);
  const [quickFillError, setQuickFillError] = useState('');

  const profile = user.profile;
  const completeness = useMemo(() => computeProfileCompleteness(profile), [profile]);
  const savedSet = useMemo(() => new Set(user.savedJobs), [user.savedJobs]);

  const recs = recsData?.jobs ?? [];
  const recKeys = recs.map(j => j.id).join(',');
  const companyKeys = companies.map(c => c.id).join(',');

  useScrollRevealSections(
    homeRef,
    '.tg-home-stats, .tg-home-recs, .tg-home-companies',
    `${recsLoaded}:${companiesLoaded}:${recs.length}:${companies.length}`,
  );
  useStaggerReveal(homeRef, '.tg-rec-card', `${recsLoaded}:${recKeys}`);
  useStaggerReveal(homeRef, '.tg-home-company-card', `${companiesLoaded}:${companyKeys}`);

  useEffect(() => {
    const controller = new AbortController();
    fetchRecommendations(6, controller.signal)
      .then(data => {
        if (controller.signal.aborted) return;
        setRecsData({
          ...data,
          jobs: data.jobs.filter(job => !dismissedIdsRef.current.has(job.id)).slice(0, 6),
        });
        setRecsLoaded(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRecsLoaded(true);
      });

    return () => {
      controller.abort();
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
    };
  }, [profile]);

  useEffect(() => {
    const controller = new AbortController();
    fetchCompanies({}, controller.signal)
      .then(response => {
        if (controller.signal.aborted) return;
        const preferredIds = new Set<string>([
          ...(profile?.domicileRegion ? [profile.domicileRegion] : []),
          ...(profile?.regions ?? []),
        ]);
        const sorted = [...response.companies].sort((a, b) => {
          const aMatch = preferredIds.has(a.regionId) ? 1 : 0;
          const bMatch = preferredIds.has(b.regionId) ? 1 : 0;
          if (aMatch !== bMatch) return bMatch - aMatch;
          if (a.jobCount !== b.jobCount) return b.jobCount - a.jobCount;
          return b.acceptanceChance - a.acceptanceChance;
        });
        setCompanies(sorted.slice(0, 6));
        setCompaniesLoaded(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCompaniesLoaded(true);
      });

    return () => controller.abort();
  }, [profile?.domicileRegion, profile?.regions]);

  const displayName =
    user.name.trim() || user.email.split('@')[0] || 'Pencari Kerja';

  const preferredRegionId = profile?.domicileRegion || profile?.regions[0] || '';
  const preferredRegionName = preferredRegionId
    ? (REGION_NAMES.get(preferredRegionId) ?? '')
    : '';

  const profileSearchUrl = buildJobsUrl({
    q: keywordInput.trim() || undefined,
    lokasi: preferredRegionName || undefined,
    pendidikan: profile?.education || undefined,
    usia: profile?.age ? String(profile.age) : undefined,
    jenisKelamin: profile?.gender || undefined,
    urut: 'chance',
  });

  const avgChance = recs.length
    ? Math.round(
        recs.reduce((sum, job) => sum + job.acceptanceChance, 0) / recs.length,
      )
    : null;

  const aiStatusLabel = user.aiConnection?.connected
    ? `Terhubung (${user.aiConnection.provider})`
    : capabilities?.aiConfigured
      ? 'Siap digunakan'
      : 'Skor lokal aktif';

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = keywordInput.trim();
    if (q) {
      trackEvent({ eventType: 'search', query: q }, csrf);
    }
    navigate(buildJobsUrl({ q: q || undefined, urut: 'recommended' }));
  }

  function handleProfileSearch() {
    trackEvent(
      {
        eventType: 'search',
        query: keywordInput.trim() || undefined,
        regionId: preferredRegionId || undefined,
      },
      csrf,
    );
    navigate(profileSearchUrl);
  }

  function handleSmartAiSeeker() {
    if (!hasPro) {
      navigate('/langganan');
      return;
    }
    const q = keywordInput.trim();
    const params = new URLSearchParams();
    if (q) {
      params.set('q', q);
      trackEvent({ eventType: 'search', query: q }, csrf);
    }
    params.set('ai', '1');
    navigate(`/lowongan?${params.toString()}`);
  }

  async function handleQuickFillSample() {
    if (quickFilling) return;
    const sample = SAMPLE_PROFILES[0];
    if (!sample) return;
    setQuickFilling(true);
    setQuickFillError('');
    try {
      const next = await saveProfile(normalizePresetForSave(sample.profile), csrf);
      onSessionChange(next);
    } catch (err) {
      setQuickFillError(
        err instanceof Error
          ? err.message
          : 'Contoh profil belum dapat disimpan saat ini.',
      );
    } finally {
      setQuickFilling(false);
    }
  }

  async function handleSaveToggle(job: EnrichedJob, isSaved: boolean) {
    if (!onToggleSaved || savingId === job.id) return;
    setSavingId(job.id);
    try {
      await onToggleSaved(job.id);
      if (!isSaved) {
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
    } finally {
      setSavingId(current => (current === job.id ? null : current));
    }
  }

  function handleDismissJob(job: EnrichedJob) {
    dismissedIdsRef.current.add(job.id);
    setRecsData(prev =>
      prev
        ? { ...prev, jobs: prev.jobs.filter(item => item.id !== job.id) }
        : prev,
    );
    trackEvent({ eventType: 'dismiss_job', jobId: job.id }, csrf);

    if (refreshTimerRef.current !== null) {
      window.clearTimeout(refreshTimerRef.current);
    }
    refreshTimerRef.current = window.setTimeout(() => {
      fetchRecommendations(6)
        .then(data => {
          setRecsData({
            ...data,
            jobs: data.jobs
              .filter(item => !dismissedIdsRef.current.has(item.id))
              .slice(0, 6),
          });
        })
        .catch(() => {
          // Daftar yang diperbarui secara lokal tetap dipertahankan.
        });
    }, 250);
  }

  return (
    <main id="main-content" className="tg-home" lang="id" ref={homeRef}>
      <section className="tg-home-hero" aria-labelledby="tg-home-title">
        <div className="tg-home-intro">
          <h1 id="tg-home-title" tabIndex={-1}>
            Halo, {displayName}
          </h1>
          <p className="tg-home-subtitle">
            {preferredRegionName
              ? `Rekomendasi lowongan dan peluang diterima disesuaikan untuk wilayah ${preferredRegionName} dan profilmu.`
              : 'Lengkapi domisili Jawa Barat, pendidikan, keahlian, dan CV agar rekomendasi lowongan lebih akurat.'}
          </p>

          <form
            className="tg-home-search"
            role="search"
            aria-label="Cari lowongan personal"
            onSubmit={handleSearchSubmit}
          >
            <label className="sr-only" htmlFor="tg-home-q">
              Cari posisi, keahlian, atau kota
            </label>
            <input
              id="tg-home-q"
              type="search"
              maxLength={100}
              autoComplete="off"
              placeholder="Cari posisi, keahlian, atau perusahaan"
              value={keywordInput}
              onChange={event => setKeywordInput(event.target.value)}
            />
            <button type="submit">Cari lowongan</button>
            <button
              type="button"
              className="tg-btn-profile-search"
              onClick={handleProfileSearch}
            >
              Cari Sesuai Profilku
            </button>
            <button
              type="button"
              className="tg-smart-ai-btn"
              onClick={handleSmartAiSeeker}
            >
              <SparkleAiIcon size={15} />
              <span>Smart AI Seeker</span>
              <span className="tg-pro-pill">Pro</span>
            </button>
          </form>
        </div>

        <aside className="tg-completeness-card" aria-labelledby="tg-completeness-heading">
          <div className="tg-completeness-head">
            <h2 id="tg-completeness-heading">Kelengkapan Profil &amp; CV</h2>
            <strong>{completeness.percent}%</strong>
          </div>
          <div
            className="tg-completeness-bar"
            role="progressbar"
            aria-valuenow={completeness.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Kelengkapan profil"
          >
            <div
              className="tg-completeness-fill"
              style={{ width: `${completeness.percent}%` }}
            />
          </div>
          <p className="tg-completeness-note">
            {completeness.percent === 100
              ? 'Semua data utama profil dan CV sudah terisi.'
              : `${completeness.filled} dari ${completeness.total} bagian terisi. Belum lengkap: ${completeness.missingLabels.slice(0, 3).join(', ')}.`}
          </p>
          {quickFillError && (
            <p className="tg-account-error" role="alert">
              {quickFillError}
            </p>
          )}
          <div className="tg-completeness-actions">
            <a className="tg-home-cta" href="#/profil">
              Edit Profil &amp; CV
            </a>
            {completeness.percent < 100 && (
              <button
                type="button"
                className="tg-preset-btn"
                disabled={quickFilling}
                onClick={() => void handleQuickFillSample()}
              >
                {quickFilling ? 'Menyimpan contoh…' : 'Isi Cepat Contoh Profil'}
              </button>
            )}
          </div>
        </aside>
      </section>

      <section className="tg-home-stats" aria-label="Ringkasan akun">
        <article className="tg-home-stat">
          <span className="tg-home-stat-label">Lowongan Tersimpan</span>
          <strong className="tg-home-stat-value">{user.savedJobs.length}</strong>
          <a href="#/dashboard">Lihat tersimpan</a>
        </article>
        <article className="tg-home-stat">
          <span className="tg-home-stat-label">Status Koneksi AI</span>
          <strong className="tg-home-stat-value">{aiStatusLabel}</strong>
          <a href="#/pengaturan">Kelola Hub AI</a>
        </article>
        <article className="tg-home-stat">
          <span className="tg-home-stat-label">Rata-rata Peluang Diterima</span>
          <strong className="tg-home-stat-value">
            {avgChance !== null ? `${avgChance}%` : '-'}
          </strong>
          <a href={`#${buildJobsUrl({ urut: 'chance' })}`}>Urutkan peluang tertinggi</a>
        </article>
        <article className="tg-home-stat">
          <span className="tg-home-stat-label">Paket Langganan</span>
          <strong className="tg-home-stat-value">{user.subscription.planName}</strong>
          <a href="#/langganan">
            {user.subscription.isPro ? 'Paket Pro Aktif' : 'Upgrade ke Pro'}
          </a>
        </article>
      </section>

      <section className="tg-home-recs" aria-labelledby="tg-home-recs-title">
        <div className="tg-landing-recs-head">
          <h2 id="tg-home-recs-title">Rekomendasi Lowongan Terbaik</h2>
          <a href={`#${buildJobsUrl({ urut: 'recommended' })}`}>Lihat semua lowongan</a>
        </div>

        {!recsLoaded ? (
          <p role="status">Memuat rekomendasi lowongan untukmu…</p>
        ) : recs.length === 0 ? (
          <div className="tg-account-work">
            <p>Belum ada rekomendasi yang tampil. Jelajahi katalog lowongan untuk melihat posisi terbaru.</p>
            <a href="#/lowongan">Buka katalog lowongan</a>
          </div>
        ) : (
          <ul className="tg-rec-grid">
            {recs.map(job => {
              const isSaved = savedSet.has(job.id);
              return (
                <li key={job.id} className="tg-rec-card">
                  <div style={{ display: 'grid', gap: '.65rem' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '.75rem' }}>
                      <img
                        className="tg-company-logo"
                        src={job.companyLogoUrl || FALLBACK_LOGO}
                        alt=""
                        width={48}
                        height={48}
                        loading="lazy"
                        onError={event => {
                          const img = event.currentTarget;
                          if (!img.src.endsWith(FALLBACK_LOGO)) {
                            img.src = FALLBACK_LOGO;
                          }
                        }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <h3>
                          <a
                            href={`#/lowongan/${job.id}`}
                            onClick={() =>
                              trackEvent(
                                {
                                  eventType: 'view_job',
                                  jobId: job.id,
                                  regionId: job.regionId,
                                  sector: job.companySector,
                                  workMode: job.workMode,
                                  skills: job.skillsRequired,
                                },
                                csrf,
                              )
                            }
                          >
                            {job.title}
                          </a>
                        </h3>
                        <p className="tg-rec-meta">
                          <span>{job.companyName}</span>
                          <span>{job.city}</span>
                        </p>
                      </div>
                    </div>

                    <div className="tg-chips">
                      <span className="tg-chance-badge">
                        Peluang diterima di {job.companyName}: {Math.round(job.acceptanceChance)}%
                      </span>
                      <span className="tg-fit-badge">
                        Cocok {Math.round(job.fitScore)}%
                      </span>
                      <span className="tg-chip">
                        {job.applicantTotal.toLocaleString('id-ID')} pelamar
                      </span>
                      {job.workMode && <span className="tg-chip">{job.workMode}</span>}
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: onToggleSaved ? 'space-between' : 'flex-end',
                      gap: '.5rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    {onToggleSaved && (
                      <button
                        type="button"
                        aria-pressed={isSaved}
                        disabled={savingId === job.id}
                        onClick={() => void handleSaveToggle(job, isSaved)}
                      >
                        {savingId === job.id ? 'Menyimpan…' : isSaved ? 'Tersimpan' : 'Simpan'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="tg-dismiss-btn"
                      onClick={() => handleDismissJob(job)}
                    >
                      Kurang cocok
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="tg-home-companies" aria-labelledby="tg-home-companies-title">
        <div className="tg-landing-recs-head">
          <h2 id="tg-home-companies-title">Perusahaan Aktif di Wilayahmu</h2>
          <a href="#/perusahaan">Lihat semua perusahaan</a>
        </div>

        {!companiesLoaded ? (
          <p role="status">Memuat daftar perusahaan aktif…</p>
        ) : companies.length === 0 ? (
          <p>Daftar perusahaan belum tersedia saat ini.</p>
        ) : (
          <ul className="tg-home-company-grid">
            {companies.map(company => (
              <li key={company.id} className="tg-home-company-card">
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '.75rem' }}>
                  <img
                    className="tg-company-logo"
                    src={company.logoUrl || FALLBACK_LOGO}
                    alt=""
                    width={48}
                    height={48}
                    loading="lazy"
                    onError={event => {
                      const img = event.currentTarget;
                      if (!img.src.endsWith(FALLBACK_LOGO)) {
                        img.src = FALLBACK_LOGO;
                      }
                    }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <h3>
                      <a href={`#/perusahaan/${company.id}`}>{company.name}</a>
                    </h3>
                    <p className="tg-rec-meta">
                      <span>{company.city}</span>
                      {company.sector && <span>{company.sector}</span>}
                    </p>
                  </div>
                </div>
                <div className="tg-chips">
                  <span className="tg-chip">{company.jobCount} lowongan</span>
                  <span className="tg-chip">
                    {company.applicantTotal.toLocaleString('id-ID')} pelamar
                  </span>
                  <span className="tg-chance-badge">
                    Peluang {Math.round(company.acceptanceChance)}%
                  </span>
                </div>
                <a className="tg-inline-link" href={`#/perusahaan/${company.id}`}>
                  Lihat profil perusahaan
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
