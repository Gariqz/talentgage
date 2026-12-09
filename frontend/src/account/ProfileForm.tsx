import { useEffect, useRef, useState, type FormEvent } from 'react';
import CvImport from '../CvImport';
import {
  EDUCATION_OPTIONS,
  EXPERIENCE_OPTIONS,
  REGIONS,
  REGION_NAMES,
  ROLE_GUIDE,
  buildJobsUrl,
  normalizeText,
  recommendRoles,
  rupiah,
} from '../data/constants';
import { AccountLink, type Write } from './AuthForm';
import { emptyProfile, uniqueLines, validLine, type Profile } from './session';

const SALARY_MAX = 1_000_000_000;
const STAGES = ['Minat kerja', 'Keterampilan', 'Tinjau dan simpan'] as const;

export function Recommendations({ profile, preview }: { profile: Profile; preview?: boolean }) {
  const results = recommendRoles(profile);
  const firstRegionName = profile.regions.length ? REGION_NAMES.get(profile.regions[0]) : undefined;
  const description = results.length
    ? `${results.length} saran peran: ${results.map(role => role.name).join(', ')}.`
    : 'Belum ada saran peran.';

  return (
    <section
      className={preview ? 'tg-account-preview' : 'tg-account-recommendations'}
      aria-labelledby="tg-account-rec-heading"
    >
      <h2 id="tg-account-rec-heading">{preview ? 'Pratinjau saran peran' : 'Saran peran untuk Anda'}</h2>
      <p>Berdasarkan minat peran dan keterampilan Anda.</p>
      {preview && <p className="tg-account-sr" role="status">{description}</p>}
      {results.length ? (
        <ul className="tg-account-role-list">
          {results.map(role => (
            <li key={role.name}>
              <h3>{role.name}</h3>
              <p>{role.task}</p>
              {(role.chosen || role.matches.length > 0) && (
                <p className="tg-account-reason">
                  {role.chosen && 'Sesuai minat Anda.'}
                  {role.chosen && role.matches.length > 0 && ' '}
                  {role.matches.length > 0 && <>Keterampilan terkait: {role.matches.join(', ')}.</>}
                </p>
              )}
              {!preview && (
                <a
                  className="tg-account-role-link"
                  href={`#${buildJobsUrl({ q: role.name, lokasi: firstRegionName })}`}
                >
                  Cari lowongan {role.name}
                </a>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="tg-account-empty">
          {preview
            ? 'Pilih peran atau tambahkan keterampilan untuk melihat saran di sini.'
            : 'Belum ada saran. Edit profil untuk memilih peran atau menambah keterampilan.'}
        </p>
      )}
    </section>
  );
}

export function ProfileSummary({ profile }: { profile: Profile }) {
  const items = [
    ['Minat peran', profile.roles.join(', ')],
    ['Wilayah', profile.regions.map(id => REGION_NAMES.get(id) ?? id).join(', ')],
    ['Keterampilan', profile.skills.join(', ')],
    ['Pengalaman', profile.experience],
    ['Pendidikan', profile.education],
    ['Target gaji per bulan', profile.salary === null ? '' : rupiah.format(profile.salary)],
  ];
  return (
    <dl className="tg-account-summary">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value || 'Belum diisi'}</dd>
        </div>
      ))}
    </dl>
  );
}

function RemovalList({
  label,
  items,
  name,
  remove,
}: {
  label: string;
  items: string[];
  name: (item: string) => string;
  remove: (item: string) => void;
}) {
  if (!items.length) return null;
  return (
    <ul className="tg-account-removals" aria-label={label}>
      {items.map(item => (
        <li key={item}>
          <span>{name(item)}</span>
          <button
            type="button"
            aria-label={`Hapus ${name(item)}`}
            onClick={event => {
              const buttons = [...(event.currentTarget.closest('ul')?.querySelectorAll('button') ?? [])];
              const index = buttons.indexOf(event.currentTarget);
              const fallback = event.currentTarget.closest('div')?.querySelector<HTMLElement>('input, select');
              const focus = buttons[index + 1] ?? buttons[index - 1] ?? fallback;
              remove(item);
              requestAnimationFrame(() => focus?.focus());
            }}
          >
            Hapus
          </button>
        </li>
      ))}
    </ul>
  );
}

type ProfileFormProps = {
  initial: Profile | null;
  busy: boolean;
  cvEnabled: boolean;
  csrf: string;
  write: Write;
  navigate: (path: string) => void;
  onSaved: () => void;
};

export default function ProfileForm({
  initial,
  busy,
  cvEnabled,
  csrf,
  write,
  navigate,
  onSaved,
}: ProfileFormProps) {
  const [profile, setProfile] = useState(initial ?? emptyProfile);
  const [step, setStep] = useState(0);
  const [skill, setSkill] = useState('');
  const [salary, setSalary] = useState(initial?.salary?.toString() ?? '');
  const [status, setStatus] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const regionInput = useRef<HTMLSelectElement>(null);
  const skillInput = useRef<HTMLInputElement>(null);

  const update = <K extends keyof Profile>(key: K, value: Profile[K]) =>
    setProfile(prior => ({ ...prior, [key]: value }));

  useEffect(() => {
    if (moved.current) heading.current?.focus();
  }, [step]);

  function move(to: number) {
    moved.current = true;
    setStatus('');
    setStep(to);
  }

  function changeRegion(id: string) {
    if (!REGION_NAMES.has(id) || profile.regions.includes(id) || profile.regions.length >= 5) return;
    update('regions', [...profile.regions, id]);
    setStatus(`${REGION_NAMES.get(id)} ditambahkan.`);
    if (profile.regions.length < 4) regionInput.current?.focus();
  }

  function addSkill() {
    if (!validLine(skill)) {
      setStatus('Tulis satu keterampilan, maksimal 64 karakter.');
      skillInput.current?.focus();
      return false;
    }
    if (profile.skills.some(value => normalizeText(value) === normalizeText(skill))) {
      setStatus('Keterampilan itu sudah ada.');
      skillInput.current?.focus();
      return false;
    }
    if (profile.skills.length >= 20) {
      setStatus('Hapus satu keterampilan sebelum menambahkan yang baru.');
      return false;
    }
    update('skills', [...profile.skills, skill.trim()]);
    setSkill('');
    setStatus('Keterampilan ditambahkan.');
    skillInput.current?.focus();
    return true;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 1 && skill.trim()) {
      setStatus('Klik Tambah keterampilan untuk menyertakan isian itu, atau kosongkan kolom sebelum lanjut.');
      skillInput.current?.focus();
      return;
    }
    if (step < 2) {
      move(step + 1);
      return;
    }
    const next = await write('profile', profile);
    if (next?.user?.verified && next.user.profile) onSaved();
  }

  return (
    <>
      <ol className="tg-account-steps" aria-label="Tahap profil">
        {STAGES.map((stage, index) => (
          <li key={stage} aria-current={index === step ? 'step' : undefined}>
            <span aria-hidden="true">{index + 1}</span>
            {stage}
          </li>
        ))}
      </ol>

      <div className="tg-account-grid">
        <div className="tg-account-work">
          <h2 id="tg-account-stage-heading" tabIndex={-1} ref={heading}>
            {STAGES[step]}
          </h2>
          <div className="tg-account-stage" key={step}>
            {step === 1 && (
              <div className="tg-account-import">
                <CvImport
                  cvEnabled={cvEnabled}
                  csrf={csrf}
                  onApply={fields => {
                    const experience = EXPERIENCE_OPTIONS.find(
                      value => normalizeText(value) === normalizeText(fields.experience ?? ''),
                    );
                    const education = EDUCATION_OPTIONS.find(
                      value => normalizeText(value) === normalizeText(fields.education ?? ''),
                    );
                    const allSkills = uniqueLines([...profile.skills, ...(fields.skills ?? [])]);
                    setProfile(prior => ({
                      ...prior,
                      skills: allSkills.slice(0, 20),
                      experience: experience ?? prior.experience,
                      education: education ?? prior.education,
                    }));
                    setStatus(
                      [
                        'Tinjau perubahan pada formulir sebelum menyimpan.',
                        allSkills.length > 20 && 'Sebagian keterampilan tidak ditambahkan karena batas 20.',
                        fields.experience && !experience && 'Pilih sendiri kategori pengalaman yang sesuai.',
                        fields.education && !education && 'Pilih sendiri kategori pendidikan yang sesuai.',
                      ]
                        .filter(Boolean)
                        .join(' '),
                    );
                  }}
                />
              </div>
            )}

            <form
              className="tg-account-form tg-account-profile"
              aria-labelledby="tg-account-stage-heading"
              onSubmit={submit}
            >
              {step === 0 && (
                <>
                  <fieldset>
                    <legend>Peran yang ingin dijelajahi</legend>
                    <p id="tg-account-role-help">Pilih hingga 5 peran. {profile.roles.length} dipilih.</p>
                    <div className="tg-account-choices">
                      {[...new Set([...ROLE_GUIDE.map(role => role.name), ...profile.roles])].map(role => (
                        <label key={role}>
                          <input
                            type="checkbox"
                            checked={profile.roles.includes(role)}
                            disabled={profile.roles.length >= 5 && !profile.roles.includes(role)}
                            aria-describedby="tg-account-role-help"
                            onChange={event =>
                              update(
                                'roles',
                                event.target.checked
                                  ? [...profile.roles, role]
                                  : profile.roles.filter(value => value !== role),
                              )
                            }
                          />
                          {role}
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  <div>
                    <label className="tg-account-field">
                      Wilayah yang diminati
                      <select
                        ref={regionInput}
                        value=""
                        onChange={event => changeRegion(event.target.value)}
                        aria-describedby="tg-account-region-help"
                        disabled={profile.regions.length >= 5}
                      >
                        <option value="">Pilih kabupaten atau kota</option>
                        {REGIONS.filter(entry => !profile.regions.includes(entry.id)).map(entry => (
                          <option key={entry.id} value={entry.id}>
                            {entry.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p id="tg-account-region-help">Pilih hingga 5 wilayah. {profile.regions.length} dipilih.</p>
                    <RemovalList
                      label="Wilayah pilihan"
                      items={profile.regions}
                      name={id => REGION_NAMES.get(id) ?? id}
                      remove={id => {
                        update(
                          'regions',
                          profile.regions.filter(value => value !== id),
                        );
                        setStatus(`${REGION_NAMES.get(id) ?? id} dihapus.`);
                      }}
                    />
                  </div>
                </>
              )}

              {step === 1 && (
                <>
                  <div>
                    <label className="tg-account-field">
                      Keterampilan
                      <input
                        ref={skillInput}
                        value={skill}
                        onChange={event => setSkill(event.target.value)}
                        placeholder="Misalnya Excel atau pengemasan"
                        autoComplete="off"
                        maxLength={64}
                        aria-describedby="tg-account-skill-help"
                        disabled={profile.skills.length >= 20}
                        onKeyDown={event => {
                          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                            event.preventDefault();
                            addSkill();
                          }
                        }}
                      />
                    </label>
                    <p id="tg-account-skill-help">
                      Tambahkan satu per satu, maksimal 20. {profile.skills.length} ditambahkan.
                    </p>
                    <button
                      type="button"
                      onClick={addSkill}
                      disabled={!skill.trim() || profile.skills.length >= 20}
                    >
                      Tambah keterampilan
                    </button>
                    <RemovalList
                      label="Keterampilan yang ditambahkan"
                      items={profile.skills}
                      name={value => value}
                      remove={value => {
                        update(
                          'skills',
                          profile.skills.filter(item => item !== value),
                        );
                        setStatus('Keterampilan dihapus.');
                      }}
                    />
                  </div>

                  <div className="tg-account-selects">
                    <label className="tg-account-field">
                      Pengalaman kerja
                      <select
                        value={profile.experience}
                        onChange={event => update('experience', event.target.value)}
                      >
                        <option value="">Belum diisi</option>
                        {EXPERIENCE_OPTIONS.map(value => (
                          <option key={value}>{value}</option>
                        ))}
                      </select>
                    </label>

                    <label className="tg-account-field">
                      Pendidikan terakhir
                      <select
                        value={profile.education}
                        onChange={event => update('education', event.target.value)}
                      >
                        <option value="">Belum diisi</option>
                        {EDUCATION_OPTIONS.map(value => (
                          <option key={value}>{value}</option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="tg-account-field">
                    Target gaji per bulan (rupiah)
                    <input
                      type="number"
                      min={0}
                      max={SALARY_MAX}
                      step={1}
                      inputMode="numeric"
                      value={salary}
                      onChange={event => {
                        setSalary(event.target.value);
                        update(
                          'salary',
                          event.target.value === ''
                            ? null
                            : Number.isFinite(event.target.valueAsNumber)
                              ? event.target.valueAsNumber
                              : null,
                        );
                      }}
                    />
                  </label>
                </>
              )}

              {step === 2 && (
                <>
                  <p>Periksa ringkasan profil sebelum menyimpan.</p>
                  <ProfileSummary profile={profile} />
                </>
              )}

              <p className="tg-account-status" role="status">
                {status}
              </p>

              <div className="tg-account-actions">
                <button className="tg-account-primary" type="submit" disabled={busy}>
                  {step === 2 ? (busy ? 'Menyimpan…' : 'Simpan profil') : 'Lanjut'}
                </button>
                {step > 0 && (
                  <button type="button" disabled={busy} onClick={() => move(step - 1)}>
                    Kembali
                  </button>
                )}
                <AccountLink to="/dashboard" navigate={navigate}>
                  {initial ? 'Batal mengedit' : 'Isi nanti'}
                </AccountLink>
              </div>
            </form>
          </div>
        </div>

        <Recommendations profile={profile} preview />
      </div>
    </>
  );
}
