import { useEffect, useRef, useState } from 'react';
import { WorkerMapPreview } from '../WorkerExplorer';
import { fetchRecommendations, type RecommendationResponse } from '../analytics/tracker';
import { KARIRHUB_URL, REGION_NAMES, buildJobsUrl, rupiah } from '../data/constants';
import { fetchJobDetail, fetchJobs, type EnrichedJob } from '../portal/catalog';
import { useScrollRevealSections } from '../motion/useMotion';
import AiSettings from './AiSettings';
import { AccountLink, validatePassword } from './AuthForm';
import { ProfileSummary, Recommendations } from './ProfileForm';
import {
  deleteAccount,
  emptyProfile,
  logoutAccount,
  type Capabilities,
  type FullProfile,
  type Session,
} from './session';

type DashboardProps = {
  profile: FullProfile | null;
  savedJobs: string[];
  csrf: string;
  capabilities?: Capabilities;
  navigate: (path: string) => void;
  onSessionChange: (next: Session) => void;
  onExit: (message: string) => void;
  onError: (message: string) => void;
  onToggleSaved: (jobId: string) => Promise<void> | void;
};

export default function Dashboard({
  profile,
  savedJobs,
  csrf,
  capabilities,
  navigate,
  onSessionChange,
  onExit,
  onError,
  onToggleSaved,
}: DashboardProps) {
  const [mapRegion, setMapRegion] = useState(profile?.regions[0] ?? '');
  const [savedJobMap, setSavedJobMap] = useState<Map<string, EnrichedJob> | null>(null);
  const [savedJobsError, setSavedJobsError] = useState('');
  const [recs, setRecs] = useState<RecommendationResponse | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dashRef = useRef<HTMLDivElement>(null);

  useScrollRevealSections(
    dashRef,
    'section',
    `${savedJobs.length}:${recs?.jobs.length ?? 0}:${Boolean(profile)}`,
  );

  const activeMapRegion =
    profile?.regions.length && profile.regions.includes(mapRegion)
      ? mapRegion
      : (profile?.regions[0] ?? '');

  useEffect(() => {
    if (!savedJobs.length) {
      setSavedJobMap(new Map());
      setSavedJobsError('');
      return;
    }

    const controller = new AbortController();
    setSavedJobsError('');

    fetchJobs({ limit: 100 }, controller.signal)
      .then(async response => {
        if (controller.signal.aborted) return;
        const map = new Map<string, EnrichedJob>(
          response.jobs.map(job => [job.id, job]),
        );
        const missingIds = savedJobs.filter(id => !map.has(id));
        if (missingIds.length > 0) {
          const extras = await Promise.allSettled(
            missingIds.map(id => fetchJobDetail(id, controller.signal)),
          );
          if (controller.signal.aborted) return;
          for (const item of extras) {
            if (item.status === 'fulfilled' && item.value?.job) {
              map.set(item.value.job.id, item.value.job);
            }
          }
        }
        if (!controller.signal.aborted) {
          setSavedJobMap(map);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setSavedJobsError(
            err instanceof Error
              ? err.message
              : 'Lowongan tersimpan belum dapat dimuat.',
          );
        }
      });

    return () => controller.abort();
  }, [savedJobs]);

  useEffect(() => {
    const controller = new AbortController();
    fetchRecommendations(6, controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setRecs(data);
      })
      .catch(() => {
        // Role-based recommendations below remain available even if personalized fetch fails.
      });
    return () => controller.abort();
  }, [profile]);

  async function removeSaved(jobId: string) {
    if (removingId) return;
    setRemovingId(jobId);
    try {
      await onToggleSaved(jobId);
    } finally {
      setRemovingId(null);
    }
  }

  async function handleLogout() {
    if (busy) return;
    setBusy(true);
    onError('');
    try {
      const next = await logoutAccount(csrf);
      onSessionChange(next);
      onExit('Kamu telah keluar dari akun.');
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Gagal keluar dari sesi akun. Silakan coba lagi.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="tg-account-actions">
        <AccountLink to="/onboarding" navigate={navigate}>
          {profile ? 'Edit profil' : 'Lengkapi profil'}
        </AccountLink>
        <button type="button" disabled={busy} onClick={() => void handleLogout()}>
          Keluar
        </button>
      </div>

      <div ref={dashRef} className="tg-account-grid tg-account-dash-grid">
        <section className="tg-account-saved" aria-labelledby="tg-account-saved-heading">
          <h2 id="tg-account-saved-heading">Lowongan tersimpan</h2>
          {!savedJobs.length ? (
            <div className="tg-account-empty">
              <p>Belum ada lowongan tersimpan.</p>
              <a href="#/lowongan">Jelajahi lowongan</a>
            </div>
          ) : savedJobsError ? (
            <p className="tg-account-empty" role="alert">
              {savedJobsError}
            </p>
          ) : !savedJobMap ? (
            <p className="tg-account-empty" role="status">
              Memuat lowongan tersimpan…
            </p>
          ) : (
            <ul className="tg-account-saved-list">
              {savedJobs.map(jobId => {
                const job = savedJobMap.get(jobId);
                return (
                  <li key={jobId} className="tg-account-saved-item">
                    <div
                      className="tg-account-saved-info"
                      style={{ display: 'flex', gap: '.75rem', alignItems: 'flex-start' }}
                    >
                      {job?.companyLogoUrl && (
                        <img
                          src={job.companyLogoUrl}
                          alt=""
                          width={36}
                          height={36}
                          style={{
                            borderRadius: '6px',
                            objectFit: 'contain',
                            flexShrink: 0,
                            background: '#fff',
                            border: '1px solid var(--line)',
                          }}
                        />
                      )}
                      <div style={{ minWidth: 0 }}>
                        {job ? (
                          <a href={`#/lowongan/${job.id}`}>{job.title}</a>
                        ) : (
                          <span style={{ fontWeight: 650, color: 'var(--muted)' }}>
                            Lowongan tidak lagi tersedia
                          </span>
                        )}
                        {job && (
                          <>
                            <p className="tg-account-saved-meta">
                              {job.companyName} · {job.city}
                              {job.workMode ? ` · ${job.workMode}` : ''}
                            </p>
                            <p className="tg-account-saved-salary">
                              {job.salary
                                ? `${rupiah.format(job.salary[0])} - ${rupiah.format(job.salary[1])}`
                                : 'Gaji belum tercantum'}
                            </p>
                            <div
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                gap: '.35rem',
                                marginTop: '.35rem',
                              }}
                            >
                              <span className="tg-ai-status">
                                Kecocokan {job.fitScore}%
                              </span>
                              <span className="tg-ai-status">
                                Peluang {job.acceptanceChance}%
                              </span>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy || removingId === jobId}
                      aria-label={`Hapus ${job ? job.title : 'lowongan'} dari tersimpan`}
                      onClick={() => void removeSaved(jobId)}
                    >
                      Hapus
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div style={{ display: 'grid', gap: '1rem', minWidth: 0 }}>
          {recs && recs.jobs.length > 0 && (
            <section
              className="tg-account-recommendations"
              aria-labelledby="tg-account-jobs-rec-heading"
            >
              <h2 id="tg-account-jobs-rec-heading">Rekomendasi untukmu</h2>
              <p>Lowongan yang sesuai dengan profil dan aktivitas pencarianmu.</p>
              <ul className="tg-account-saved-list">
                {recs.jobs.slice(0, 4).map(job => (
                  <li key={job.id} className="tg-account-saved-item">
                    <div className="tg-account-saved-info">
                      <a href={`#/lowongan/${job.id}`}>{job.title}</a>
                      <p className="tg-account-saved-meta">
                        {job.companyName} · {job.city} · Kecocokan {job.fitScore}%
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <Recommendations profile={profile ?? emptyProfile} />
        </div>
      </div>

      <AiSettings
        csrf={csrf}
        capabilities={capabilities}
        onSessionChange={onSessionChange}
      />

      <section className="tg-account-map" aria-labelledby="tg-account-map-heading">
        <h2 id="tg-account-map-heading">Wilayah pilihan</h2>
        {!!profile?.regions.length && (
          <label className="tg-account-field">
            Pilih wilayah di peta
            <select
              value={activeMapRegion}
              onChange={event => setMapRegion(event.target.value)}
            >
              {profile.regions.map(id => (
                <option key={id} value={id}>
                  {REGION_NAMES.get(id) ?? id}
                </option>
              ))}
            </select>
          </label>
        )}
        <WorkerMapPreview
          mode="dashboard"
          regionId={activeMapRegion || undefined}
          onSearch={(_id, name) => navigate(buildJobsUrl({ lokasi: name }))}
        />
      </section>

      <section
        className="tg-account-preview tg-account-profile-box"
        aria-labelledby="tg-account-profile-heading"
      >
        <h2 id="tg-account-profile-heading">Profil kerja</h2>
        {profile ? (
          <ProfileSummary profile={profile} />
        ) : (
          <p>Profil belum diisi. Lengkapi profilmu kapan saja untuk mendapat rekomendasi yang lebih akurat.</p>
        )}
      </section>

      <div className="tg-account-footer-links">
        <p className="tg-account-karirhub">
          Cari lowongan resmi di <a href={KARIRHUB_URL}>Karirhub Kemnaker</a>.
        </p>

        <details className="tg-account-delete">
          <summary>Hapus akun</summary>
          <form
            className="tg-account-form"
            onSubmit={async event => {
              event.preventDefault();
              if (busy) return;
              const form = event.currentTarget;
              const password = String(new FormData(form).get('password') ?? '');
              if (!validatePassword(form.elements.namedItem('password'), password)) {
                return;
              }
              setBusy(true);
              onError('');
              try {
                const next = await deleteAccount(password, csrf);
                onSessionChange(next);
                onExit('Akun telah dihapus.');
              } catch (err) {
                onError(
                  err instanceof Error
                    ? err.message
                    : 'Akun belum dapat dihapus saat ini.',
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <p>
              Penghapusan akun dan profil tidak bisa dibatalkan. Masukkan kata sandi untuk mengonfirmasi.
            </p>
            <label className="tg-account-field">
              Kata sandi
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                maxLength={72}
                required
                onInput={event => event.currentTarget.setCustomValidity('')}
              />
            </label>
            <button className="tg-account-danger" type="submit" disabled={busy}>
              Hapus akun permanen
            </button>
          </form>
        </details>
      </div>
    </>
  );
}
