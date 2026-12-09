import { useEffect, useState } from 'react';
import { WorkerMapPreview } from '../WorkerExplorer';
import { KARIRHUB_URL, REGION_NAMES, buildJobsUrl, rupiah } from '../data/constants';
import { loadPortalCatalog, type PortalCatalog } from '../portal/catalog';
import { AccountLink, validatePassword, type Write } from './AuthForm';
import { ProfileSummary, Recommendations } from './ProfileForm';
import { emptyProfile, type Profile } from './session';

type DashboardProps = {
  profile: Profile | null;
  savedJobs: string[];
  busy: boolean;
  write: Write;
  navigate: (path: string) => void;
  onExit: (message: string) => void;
  onToggleSaved: (jobId: string) => Promise<void> | void;
};

export default function Dashboard({
  profile,
  savedJobs,
  busy,
  write,
  navigate,
  onExit,
  onToggleSaved,
}: DashboardProps) {
  const [mapRegion, setMapRegion] = useState(profile?.regions[0] ?? '');
  const [catalog, setCatalog] = useState<PortalCatalog | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [removingId, setRemovingId] = useState<string | null>(null);

  const activeMapRegion =
    profile?.regions.length && profile.regions.includes(mapRegion)
      ? mapRegion
      : (profile?.regions[0] ?? '');

  useEffect(() => {
    if (!savedJobs.length) return;
    const controller = new AbortController();
    setCatalogError('');
    loadPortalCatalog(controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setCatalog(data);
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setCatalogError(error.message);
      });
    return () => controller.abort();
  }, [savedJobs.length]);

  const companyById = new Map(catalog?.companies.map(company => [company.id, company.name]) ?? []);
  const jobById = new Map(catalog?.jobs.map(job => [job.id, job]) ?? []);

  async function removeSaved(jobId: string) {
    if (removingId) return;
    setRemovingId(jobId);
    try {
      await onToggleSaved(jobId);
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <>
      <div className="tg-account-actions">
        <AccountLink to="/onboarding" navigate={navigate}>
          {profile ? 'Edit profil' : 'Isi profil'}
        </AccountLink>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            if (await write('logout', {})) onExit('Anda telah keluar.');
          }}
        >
          Keluar
        </button>
      </div>

      <div className="tg-account-grid tg-account-dash-grid">
        <section className="tg-account-saved" aria-labelledby="tg-account-saved-heading">
          <h2 id="tg-account-saved-heading">Lowongan tersimpan</h2>
          {!savedJobs.length ? (
            <div className="tg-account-empty">
              <p>Belum ada lowongan tersimpan.</p>
              <a href="#/lowongan">Jelajahi lowongan</a>
            </div>
          ) : catalogError ? (
            <p className="tg-account-empty" role="alert">
              {catalogError}
            </p>
          ) : !catalog ? (
            <p className="tg-account-empty" role="status">
              Memuat lowongan tersimpan…
            </p>
          ) : (
            <ul className="tg-account-saved-list">
              {savedJobs.map(jobId => {
                const job = jobById.get(jobId);
                return (
                  <li key={jobId} className="tg-account-saved-item">
                    <div className="tg-account-saved-info">
                      <a href={`#/lowongan/${jobId}`}>
                        {job ? job.title : `Lowongan (${jobId})`}
                      </a>
                      {job && (
                        <>
                          <p className="tg-account-saved-meta">
                            {companyById.get(job.company) ?? job.company} · {job.city}
                          </p>
                          <p className="tg-account-saved-salary">
                            {job.salary
                              ? `${rupiah.format(job.salary[0])} - ${rupiah.format(job.salary[1])}`
                              : 'Gaji tidak tercantum'}
                          </p>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={busy || removingId === jobId}
                      aria-label={`Hapus ${job ? job.title : jobId} dari tersimpan`}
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

        <Recommendations profile={profile ?? emptyProfile} />
      </div>

      <section className="tg-account-map" aria-labelledby="tg-account-map-heading">
        <h2 id="tg-account-map-heading">Wilayah pilihan</h2>
        {!!profile?.regions.length && (
          <label className="tg-account-field">
            Pilih wilayah di peta
            <select value={activeMapRegion} onChange={event => setMapRegion(event.target.value)}>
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

      <section className="tg-account-preview tg-account-profile-box" aria-labelledby="tg-account-profile-heading">
        <h2 id="tg-account-profile-heading">Profil kerja</h2>
        {profile ? (
          <ProfileSummary profile={profile} />
        ) : (
          <p>Profil belum diisi. Isi kapan saja untuk mendapat saran peran.</p>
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
              const form = event.currentTarget;
              const password = String(new FormData(form).get('password') ?? '');
              if (!validatePassword(form.elements.namedItem('password'), password)) return;
              if (await write('delete', { password })) onExit('Akun telah dihapus.');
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
                maxLength={144}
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
