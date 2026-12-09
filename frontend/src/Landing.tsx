import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import GagiScene from './GagiScene';
import { WorkerMapPreview } from './WorkerExplorer';
import { REGION_NAMES, WORK_MODE_OPTIONS, buildJobsUrl } from './data/constants';
import {
  fetchRecommendations,
  fetchSearchSuggestions,
  trackEvent,
  type RecommendationResponse,
  type SearchSuggestResponse,
  type SuggestedChip,
} from './analytics/tracker';
import type { EnrichedJob } from './portal/catalog';
import { SparkleAiIcon } from './components/BrandIcons';
import { useLandingChoreography } from './motion/useMotion';
import './landing.css';
import './portal.css';

export type LandingProps = {
  navigate: (url: string) => void;
  csrf?: string;
  savedJobs?: string[];
  isPro?: boolean;
  onToggleSaved?: (jobId: string) => Promise<void> | void;
};

const fallbackQuickFilters = [
  { label: 'Kota Bandung', url: buildJobsUrl({ lokasi: 'Kota Bandung' }), kind: 'region', value: 'Kota Bandung' },
  { label: 'Kota Bekasi', url: buildJobsUrl({ lokasi: 'Kota Bekasi' }), kind: 'region', value: 'Kota Bekasi' },
  { label: 'Kabupaten Karawang', url: buildJobsUrl({ lokasi: 'Kabupaten Karawang' }), kind: 'region', value: 'Kabupaten Karawang' },
  { label: 'Tanpa pengalaman', url: buildJobsUrl({ pengalaman: 'Tanpa pengalaman' }), kind: 'experience', value: 'Tanpa pengalaman' },
] as const;

const guideSteps = [
  {
    index: '01',
    title: 'Pilih wilayah',
    text: 'Mulai dari kota atau kabupaten tujuan kerja di peta Jawa Barat.',
  },
  {
    index: '02',
    title: 'Cek kecocokan & tren',
    text: 'Bandingkan tingkat pengangguran dan jumlah pekerja di daerah tujuan sebelum melamar.',
  },
  {
    index: '03',
    title: 'Lamar ke situs resmi',
    text: 'Simpan posisi yang sesuai lalu lanjutkan pendaftaran langsung di situs resmi perusahaan.',
  },
] as const;

type SuggestItem = {
  key: string;
  label: string;
  hint: string;
  url: string;
  eventPayload: Parameters<typeof trackEvent>[0];
};

function Arrow() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      <path d="M5 12h14m-6-6 6 6-6 6" />
    </svg>
  );
}

function normalizeWorkMode(value: string): string {
  const match = WORK_MODE_OPTIONS.find(
    option => option.toLowerCase() === value.trim().toLowerCase(),
  );
  return match ?? value.trim();
}

function chipToJobsUrl(chip: Pick<SuggestedChip, 'kind' | 'value' | 'label'>): string {
  if (chip.kind === 'region') {
    const regionName = REGION_NAMES.get(chip.value) ?? chip.value;
    return buildJobsUrl({ lokasi: regionName });
  }
  if (chip.kind === 'work_mode' || chip.kind === 'workMode') {
    return buildJobsUrl({ workMode: normalizeWorkMode(chip.value || chip.label) });
  }
  if (chip.kind === 'experience') {
    return buildJobsUrl({ pengalaman: chip.value });
  }
  return buildJobsUrl({ q: chip.value });
}

function chipToEvent(chip: Pick<SuggestedChip, 'kind' | 'value' | 'label'>): Parameters<typeof trackEvent>[0] {
  if (chip.kind === 'region') {
    return { eventType: 'filter', regionId: chip.value };
  }
  if (chip.kind === 'work_mode' || chip.kind === 'workMode') {
    return { eventType: 'filter', workMode: normalizeWorkMode(chip.value || chip.label) };
  }
  if (chip.kind === 'sector') {
    return { eventType: 'filter', sector: chip.value };
  }
  if (chip.kind === 'skill') {
    return { eventType: 'search', query: chip.value, skills: [chip.value] };
  }
  return { eventType: 'search', query: chip.value };
}

function buildSuggestItems(data: SearchSuggestResponse | null, query: string): SuggestItem[] {
  if (!data) return [];
  const items: SuggestItem[] = [];
  const seen = new Set<string>();
  const qNorm = query.trim().toLowerCase();

  for (const term of data.recentSearches) {
    const trimmed = term.trim();
    if (!trimmed) continue;
    if (qNorm && !trimmed.toLowerCase().includes(qNorm)) continue;
    const dedup = `q:${trimmed.toLowerCase()}`;
    if (seen.has(dedup)) continue;
    seen.add(dedup);
    items.push({
      key: `recent-${trimmed}`,
      label: trimmed,
      hint: 'Pencarian terakhir',
      url: buildJobsUrl({ q: trimmed }),
      eventPayload: { eventType: 'search', query: trimmed },
    });
  }

  for (const chip of data.suggestions) {
    const url = chipToJobsUrl(chip);
    const dedup = `${chip.kind}:${chip.value.toLowerCase()}`;
    const qDedup = `q:${chip.value.toLowerCase()}`;
    if ((chip.kind === 'recent' && seen.has(qDedup)) || seen.has(dedup)) continue;
    seen.add(dedup);
    if (chip.kind === 'recent') seen.add(qDedup);
    items.push({
      key: `${chip.kind}-${chip.value}`,
      label: chip.label,
      hint: chip.reason || (chip.kind === 'region' ? 'Wilayah' : 'Saran'),
      url,
      eventPayload: chipToEvent(chip),
    });
  }

  if (!qNorm && items.length < 6) {
    for (const role of data.popularRoles) {
      if (items.length >= 7) break;
      const trimmed = role.trim();
      const dedup = `role:${trimmed.toLowerCase()}`;
      if (!trimmed || seen.has(dedup)) continue;
      seen.add(dedup);
      items.push({
        key: `popular-role-${trimmed}`,
        label: trimmed,
        hint: 'Posisi populer',
        url: buildJobsUrl({ q: trimmed }),
        eventPayload: { eventType: 'search', query: trimmed },
      });
    }
    for (const skill of data.popularSkills) {
      if (items.length >= 8) break;
      const trimmed = skill.trim();
      const dedup = `skill:${trimmed.toLowerCase()}`;
      if (!trimmed || seen.has(dedup)) continue;
      seen.add(dedup);
      items.push({
        key: `popular-skill-${trimmed}`,
        label: trimmed,
        hint: 'Keterampilan dicari',
        url: buildJobsUrl({ q: trimmed }),
        eventPayload: { eventType: 'search', query: trimmed, skills: [trimmed] },
      });
    }
  }

  return items.slice(0, 8);
}

export default function Landing({
  navigate,
  csrf,
  savedJobs = [],
  isPro = false,
  onToggleSaved,
}: LandingProps) {
  const rootRef = useRef<HTMLElement>(null);
  const searchFormRef = useRef<HTMLFormElement>(null);
  const suggestListId = useId();
  const [keywordInput, setKeywordInput] = useState('');
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestData, setSuggestData] = useState<SearchSuggestResponse | null>(null);
  const [activeSuggestIndex, setActiveSuggestIndex] = useState(-1);

  const [recsData, setRecsData] = useState<RecommendationResponse | null>(null);
  const [recsLoaded, setRecsLoaded] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const dismissedIdsRef = useRef<Set<string>>(new Set());
  const refreshTimerRef = useRef<number | null>(null);

  const recsLayoutKey = `${recsLoaded ? 'ready' : 'loading'}:${(recsData?.jobs ?? [])
    .slice(0, 6)
    .map(job => job.id)
    .join(',')}`;

  useLandingChoreography(rootRef, recsLayoutKey);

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
  }, []);

  useEffect(() => {
    if (!suggestOpen) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetchSearchSuggestions(keywordInput.trim(), controller.signal)
        .then(data => {
          if (!controller.signal.aborted) {
            setSuggestData(data);
            setActiveSuggestIndex(-1);
          }
        })
        .catch(() => {
          // Abaikan kesalahan saran pencarian agar pengguna tetap bisa mengetik.
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [keywordInput, suggestOpen]);

  useEffect(() => {
    if (!suggestOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (searchFormRef.current && !searchFormRef.current.contains(event.target as Node)) {
        setSuggestOpen(false);
        setActiveSuggestIndex(-1);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [suggestOpen]);

  const suggestItems = useMemo(
    () => buildSuggestItems(suggestData, keywordInput),
    [suggestData, keywordInput],
  );

  function selectSuggestion(item: SuggestItem) {
    setSuggestOpen(false);
    setActiveSuggestIndex(-1);
    setKeywordInput(item.label);
    trackEvent(item.eventPayload, csrf);
    navigate(item.url);
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSuggestOpen(false);
    setActiveSuggestIndex(-1);
    const q = keywordInput.trim();
    if (q) {
      trackEvent({ eventType: 'search', query: q }, csrf);
    }
    navigate(buildJobsUrl({ q: q || undefined }));
  }

  function handleSmartAiSeeker() {
    setSuggestOpen(false);
    setActiveSuggestIndex(-1);
    if (!isPro) {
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

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setSuggestOpen(false);
      setActiveSuggestIndex(-1);
      return;
    }
    if (!suggestOpen || suggestItems.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveSuggestIndex(prev => (prev + 1) % suggestItems.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveSuggestIndex(prev => (prev <= 0 ? suggestItems.length - 1 : prev - 1));
    } else if (event.key === 'Enter' && activeSuggestIndex >= 0) {
      const selected = suggestItems[activeSuggestIndex];
      if (selected) {
        event.preventDefault();
        selectSuggestion(selected);
      }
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
            jobs: data.jobs.filter(item => !dismissedIdsRef.current.has(item.id)).slice(0, 6),
          });
        })
        .catch(() => {
          // Daftar yang sudah diperbarui secara lokal tetap dipertahankan.
        });
    }, 250);
  }

  const adaptivePills = recsData?.chips?.length
    ? recsData.chips.slice(0, 6).map(chip => ({
        key: `${chip.kind}:${chip.value}`,
        label: chip.label,
        url: chipToJobsUrl(chip),
        eventPayload: chipToEvent(chip),
      }))
    : fallbackQuickFilters.map(item => ({
        key: item.label,
        label: item.label,
        url: item.url,
        eventPayload:
          item.kind === 'region'
            ? ({ eventType: 'filter', regionId: item.value } as const)
            : ({ eventType: 'search', query: item.value } as const),
      }));

  const recentSearches = (recsData?.recentSearches ?? []).slice(0, 4);
  const recommendedJobs = (recsData?.jobs ?? []).slice(0, 6);
  const savedSet = new Set(savedJobs);

  return (
    <main className="landing" id="main-content" lang="id" ref={rootRef}>
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-intro">
          <h1 id="landing-title" tabIndex={-1}>
            Cari kerja di Jawa Barat
          </h1>
          <p>
            Temukan lowongan terbaru, cek peluang diterima, dan lihat kondisi tenaga kerja di
            wilayah tujuanmu.
          </p>
          <form
            ref={searchFormRef}
            className="landing-search"
            role="search"
            aria-label="Pencarian lowongan"
            onSubmit={search}
            onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setSuggestOpen(false);
                setActiveSuggestIndex(-1);
              }
            }}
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
                id="landing-q"
                name="q"
                type="search"
                maxLength={100}
                autoComplete="off"
                placeholder="Posisi, keahlian, atau kota"
                value={keywordInput}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={suggestOpen && suggestItems.length > 0}
                aria-controls={suggestListId}
                aria-activedescendant={
                  activeSuggestIndex >= 0 && suggestItems[activeSuggestIndex]
                    ? `${suggestListId}-opt-${activeSuggestIndex}`
                    : undefined
                }
                onFocus={() => setSuggestOpen(true)}
                onChange={event => {
                  setKeywordInput(event.target.value);
                  setSuggestOpen(true);
                }}
                onKeyDown={handleSearchKeyDown}
              />
            </div>
            <span className="tg-landing-search-actions">
              <button type="submit">
                Cari lowongan <Arrow />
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
            </span>
            {suggestOpen && suggestItems.length > 0 && (
              <div className="tg-suggest-box">
                <ul
                  id={suggestListId}
                  className="tg-suggest-list"
                  role="listbox"
                  aria-label="Saran pencarian"
                >
                  {suggestItems.map((item, index) => (
                    <li key={item.key} role="presentation">
                      <button
                        id={`${suggestListId}-opt-${index}`}
                        type="button"
                        role="option"
                        aria-selected={index === activeSuggestIndex}
                        onMouseDown={event => event.preventDefault()}
                        onClick={() => selectSuggestion(item)}
                      >
                        <span>{item.label}</span>
                        <small>{item.hint}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </form>

          {recentSearches.length > 0 && (
            <nav className="tg-recent-chips" aria-label="Pencarian terakhir">
              <span>Terakhir dicari:</span>
              {recentSearches.map(term => (
                <a
                  key={term}
                  href={`#${buildJobsUrl({ q: term })}`}
                  onClick={() => trackEvent({ eventType: 'search', query: term }, csrf)}
                >
                  {term}
                </a>
              ))}
            </nav>
          )}

          <nav className="tg-landing-pills" aria-label="Filter cepat">
            {adaptivePills.map(pill => (
              <a
                key={pill.key}
                href={`#${pill.url}`}
                onClick={() => trackEvent(pill.eventPayload, csrf)}
              >
                {pill.label}
              </a>
            ))}
          </nav>
          <p className="landing-availability">
            Lowongan resmi dari berbagai perusahaan di 27 kabupaten/kota Jawa Barat.
          </p>
        </div>
        <div className="landing-hero-map">
          <WorkerMapPreview
            mode="landing"
            onSearch={(regionId, name) => {
              const q = keywordInput.trim();
              trackEvent({ eventType: 'filter', regionId, query: q || undefined }, csrf);
              navigate(buildJobsUrl({ lokasi: name, q: q || undefined }));
            }}
          />
        </div>
      </section>

      {recsLoaded && recommendedJobs.length > 0 && (
        <section className="tg-landing-recs" aria-labelledby="recs-title">
          <div className="tg-landing-recs-head">
            <h2 id="recs-title">Rekomendasi Untukmu</h2>
            <a href={`#${buildJobsUrl({ urut: 'recommended' })}`}>Lihat semua rekomendasi</a>
          </div>
          <ul className="tg-rec-grid">
            {recommendedJobs.map(job => {
              const isSaved = savedSet.has(job.id);
              return (
                <li key={job.id} className="tg-rec-card">
                  <div style={{ display: 'grid', gap: '.65rem' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '.75rem' }}>
                      <img
                        className="tg-company-logo"
                        src={job.companyLogoUrl || '/brand/talentgage-lab.svg'}
                        alt=""
                        width={48}
                        height={48}
                        loading="lazy"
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
                      {job.freshnessLabel && (
                        <span className="tg-fresh-badge">{job.freshnessLabel}</span>
                      )}
                      {job.workMode && <span className="tg-chip">{job.workMode}</span>}
                      <span className="tg-fit-badge">Skor Cocok {Math.round(job.fitScore)}%</span>
                      <span className="tg-chance-badge">
                        Peluang {Math.round(job.acceptanceChance)}%
                      </span>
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
                        {savingId === job.id ? 'Menyimpan...' : isSaved ? 'Tersimpan' : 'Simpan'}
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
        </section>
      )}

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
            Lihat semua lowongan <Arrow />
          </a>
          <a href="#/data-tenaga-kerja">
            Lihat data tenaga kerja <Arrow />
          </a>
        </div>
      </div>
    </main>
  );
}
