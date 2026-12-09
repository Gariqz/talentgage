import { useEffect, useRef, useState, type FormEvent } from 'react';
import CvImport from '../CvImport';
import {
  EDUCATION_OPTIONS,
  EDUCATION_STATUS_OPTIONS,
  EMPLOYMENT_TYPE_OPTIONS,
  EXPERIENCE_OPTIONS,
  GENDER_OPTIONS,
  REGIONS,
  REGION_NAMES,
  ROLE_GUIDE,
  WORK_MODE_OPTIONS,
  normalizeText,
  recommendRoles,
  rupiah,
} from '../data/constants';
import { AccountLink } from './AuthForm';
import { SAMPLE_PROFILES } from './sampleProfiles';
import {
  emptyProfile,
  saveProfile,
  uniqueLines,
  validLine,
  type FullProfile,
  type Session,
} from './session';

const SALARY_MAX = 1_000_000_000;
const MAX_ROLES = 10;
const MAX_REGIONS = 5;
const MAX_SKILLS = 20;
const MAX_CERTIFICATIONS = 15;
const MAX_CV_CHARS = 10_000;
const STAGES = [
  'Data Diri, Pendidikan & Minat',
  'Keahlian, Pengalaman & CV',
  'Tinjau & Simpan',
] as const;

const HIGHER_OR_VOCATIONAL_EDU = new Set([
  'SMA/SMK',
  'D1/D2',
  'D3',
  'D4/S1',
  'S2',
  'S3',
]);

function normalizeExperienceOption(raw: string): string {
  const norm = normalizeText(raw).replace(/[\u2013\u2014]/g, '-');
  if (!norm) return '';
  const match = EXPERIENCE_OPTIONS.find(
    opt => normalizeText(opt).replace(/[\u2013\u2014]/g, '-') === norm,
  );
  return match ?? raw;
}

function mapImportedEducationStatus(raw: string): string {
  const norm = normalizeText(raw);
  if (!norm) return '';
  const direct = EDUCATION_STATUS_OPTIONS.find(opt => normalizeText(opt) === norm);
  if (direct) return direct;
  if (norm.includes('kuliah') || norm.includes('mahasiswa')) return 'Sedang kuliah';
  if (norm.includes('sekolah') || norm.includes('siswa') || norm.includes('pelajar')) {
    return 'Sedang sekolah';
  }
  if (
    norm.includes('lulus') ||
    norm.includes('alumni') ||
    norm.includes('tamat') ||
    norm.includes('berpengalaman')
  ) {
    return 'Lulus';
  }
  return '';
}

function normalizeSampleProfile(sample: FullProfile): FullProfile {
  return {
    ...sample,
    educationStatus: mapImportedEducationStatus(sample.educationStatus) || sample.educationStatus,
    experience: normalizeExperienceOption(sample.experience),
  };
}

export function Recommendations({
  profile,
  preview,
}: {
  profile: FullProfile;
  preview?: boolean;
}) {
  const results = recommendRoles(profile);
  const firstRegionName = profile.regions.length
    ? REGION_NAMES.get(profile.regions[0])
    : undefined;
  const description = results.length
    ? `${results.length} rekomendasi peran: ${results.map(role => role.name).join(', ')}.`
    : 'Belum ada rekomendasi peran.';

  return (
    <section
      className={preview ? 'tg-account-preview' : 'tg-account-recommendations'}
      aria-labelledby="tg-account-rec-heading"
    >
      <h2 id="tg-account-rec-heading">
        {preview ? 'Pratinjau rekomendasi peran' : 'Rekomendasi peran untukmu'}
      </h2>
      <p>Disusun dari minat pekerjaan, jurusan, dan keahlian yang kamu pilih.</p>
      {preview && (
        <p className="tg-account-sr" role="status">
          {description}
        </p>
      )}
      {results.length ? (
        <ul className="tg-account-role-list">
          {results.map(role => (
            <li key={role.name}>
              <h3>{role.name}</h3>
              <p>{role.task}</p>
              {(role.chosen || role.matches.length > 0) && (
                <p className="tg-account-reason">
                  {role.chosen && 'Sesuai minat pekerjaanmu.'}
                  {role.chosen && role.matches.length > 0 && ' '}
                  {role.matches.length > 0 && (
                    <>Keahlian terkait: {role.matches.join(', ')}.</>
                  )}
                </p>
              )}
              {!preview && (
                <a
                  className="tg-account-role-link"
                  href={`#/lowongan?q=${encodeURIComponent(role.name)}${firstRegionName ? `&lokasi=${encodeURIComponent(firstRegionName)}` : ''}`}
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
            ? 'Pilih bidang pekerjaan atau tambahkan keahlian untuk melihat rekomendasi peran di sini.'
            : 'Belum ada rekomendasi peran. Edit profil untuk memilih bidang pekerjaan atau menambah keahlian.'}
        </p>
      )}
    </section>
  );
}

export function ProfileSummary({ profile }: { profile: FullProfile }) {
  const eduParts = [profile.education, profile.educationStatus].filter(Boolean).join(' · ');
  const isStudying =
    profile.educationStatus === 'Sedang kuliah' ||
    profile.educationStatus === 'Sedang sekolah';
  const periodLabel = isStudying ? 'Semester saat ini' : 'Tahun lulus';
  const expText =
    profile.experience && profile.experienceYears !== null
      ? `${profile.experience} (${profile.experienceYears} tahun)`
      : profile.experience ||
        (profile.experienceYears !== null ? `${profile.experienceYears} tahun` : '');
  const domicileName = profile.domicileRegion
    ? (REGION_NAMES.get(profile.domicileRegion) ?? profile.domicileRegion)
    : '';

  const items: Array<[string, string]> = [
    ['Usia', profile.age !== null ? `${profile.age} tahun` : ''],
    ['Jenis kelamin', profile.gender],
    ['Domisili Jawa Barat', domicileName],
    ['Nomor kontak', profile.phone],
    ['Pendidikan terakhir', eduParts],
    ...(profile.institution ? [['Kampus / Sekolah', profile.institution] as [string, string]] : []),
    ...(profile.major ? [['Jurusan / Program Studi', profile.major] as [string, string]] : []),
    ...(profile.semesterOrGradYear
      ? [[periodLabel, profile.semesterOrGradYear] as [string, string]]
      : []),
    ...(profile.gpa ? [['IPK / Nilai', profile.gpa] as [string, string]] : []),
    ['Bidang pekerjaan diminati', profile.roles.join(', ')],
    [
      'Wilayah target kerja',
      profile.regions.map(id => REGION_NAMES.get(id) ?? id).join(', '),
    ],
    ...(profile.workModes.length
      ? [['Sistem kerja', profile.workModes.join(', ')] as [string, string]]
      : []),
    ...(profile.employmentTypes.length
      ? [['Tipe kerja', profile.employmentTypes.join(', ')] as [string, string]]
      : []),
    ['Keahlian', profile.skills.join(', ')],
    ['Pengalaman kerja', expText],
    ...(profile.certifications.length
      ? [['Sertifikasi', profile.certifications.join(', ')] as [string, string]]
      : []),
    ...(profile.portfolioUrl
      ? [['Portofolio / LinkedIn', profile.portfolioUrl] as [string, string]]
      : []),
    ...(profile.bio ? [['Ringkasan diri', profile.bio] as [string, string]] : []),
    [
      'Teks CV tersimpan',
      profile.cvText.trim()
        ? `Tersimpan (${[...profile.cvText.trim()].length.toLocaleString('id-ID')} karakter)`
        : '',
    ],
    [
      'Target gaji per bulan',
      profile.salary === null ? '' : rupiah.format(profile.salary),
    ],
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
              const buttons = [
                ...(event.currentTarget.closest('ul')?.querySelectorAll('button') ?? []),
              ];
              const index = buttons.indexOf(event.currentTarget);
              const fallback = event.currentTarget
                .closest('div')
                ?.querySelector<HTMLElement>('input, select');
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
  initial: FullProfile | null;
  csrf: string;
  navigate: (path: string) => void;
  onSaved: (next: Session) => void;
  onError: (message: string) => void;
};

export default function ProfileForm({
  initial,
  csrf,
  navigate,
  onSaved,
  onError,
}: ProfileFormProps) {
  const [profile, setProfile] = useState<FullProfile>(() =>
    initial ? normalizeSampleProfile(initial) : structuredClone(emptyProfile),
  );
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  const [customRole, setCustomRole] = useState('');
  const [skill, setSkill] = useState('');
  const [certification, setCertification] = useState('');
  const [ageInput, setAgeInput] = useState(initial?.age?.toString() ?? '');
  const [salary, setSalary] = useState(initial?.salary?.toString() ?? '');
  const [expYears, setExpYears] = useState(
    initial?.experienceYears !== null && initial?.experienceYears !== undefined
      ? initial.experienceYears.toString()
      : '',
  );
  const [status, setStatus] = useState('');

  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const customRoleInput = useRef<HTMLInputElement>(null);
  const skillInput = useRef<HTMLInputElement>(null);
  const certInput = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const prePresetSnapshotRef = useRef<FullProfile | null>(null);

  const update = <K extends keyof FullProfile>(key: K, value: FullProfile[K]) =>
    setProfile(prior => ({ ...prior, [key]: value }));

  useEffect(() => () => {
    pending.current?.abort();
  }, []);

  useEffect(() => {
    if (moved.current) heading.current?.focus();
  }, [step]);

  function move(to: number) {
    moved.current = true;
    setStatus('');
    onError('');
    setStep(to);
  }

  function syncInputsFromProfile(next: FullProfile) {
    setAgeInput(next.age !== null ? String(next.age) : '');
    setSalary(next.salary !== null ? String(next.salary) : '');
    setExpYears(
      next.experienceYears !== null && next.experienceYears !== undefined
        ? String(next.experienceYears)
        : '',
    );
    setCustomRole('');
    setSkill('');
    setCertification('');
  }

  function hasProfileContent(p: FullProfile): boolean {
    return (
      p.roles.length > 0 ||
      p.regions.length > 0 ||
      p.skills.length > 0 ||
      p.workModes.length > 0 ||
      p.employmentTypes.length > 0 ||
      p.certifications.length > 0 ||
      p.age !== null ||
      p.salary !== null ||
      p.experienceYears !== null ||
      Boolean(
        p.experience.trim() ||
          p.education.trim() ||
          p.educationStatus.trim() ||
          p.institution.trim() ||
          p.major.trim() ||
          p.semesterOrGradYear.trim() ||
          p.gpa.trim() ||
          p.portfolioUrl.trim() ||
          p.bio.trim() ||
          p.gender.trim() ||
          p.domicileRegion.trim() ||
          p.phone.trim() ||
          p.cvText.trim(),
      )
    );
  }

  function cancelSamplePreset() {
    const restored = prePresetSnapshotRef.current
      ? structuredClone(prePresetSnapshotRef.current)
      : initial
        ? normalizeSampleProfile(initial)
        : structuredClone(emptyProfile);
    prePresetSnapshotRef.current = null;
    setProfile(restored);
    syncInputsFromProfile(restored);
    setActivePresetId(null);
    onError('');
    setStatus('Isian contoh profil dibatalkan.');
  }

  function clearProfileForm() {
    const blank = structuredClone(emptyProfile);
    prePresetSnapshotRef.current = null;
    setProfile(blank);
    syncInputsFromProfile(blank);
    setActivePresetId(null);
    onError('');
    setStatus('Isian formulir profil dikosongkan.');
  }

  function applySamplePreset(presetId: string) {
    if (activePresetId === presetId) {
      cancelSamplePreset();
      return;
    }
    const preset = SAMPLE_PROFILES.find(item => item.id === presetId);
    if (!preset) return;
    if (activePresetId === null) {
      prePresetSnapshotRef.current = structuredClone(profile);
    }
    const normalized = normalizeSampleProfile(preset.profile);
    setProfile(normalized);
    syncInputsFromProfile(normalized);
    setActivePresetId(preset.id);
    onError('');
    setStatus(
      `Contoh profil "${preset.label}" diterapkan ke semua kolom termasuk CV. Periksa lalu klik Simpan profil.`,
    );
  }

  function toggleTargetRegion(id: string, checked: boolean) {
    if (!REGION_NAMES.has(id)) return;
    if (checked) {
      if (profile.regions.includes(id) || profile.regions.length >= MAX_REGIONS) return;
      update('regions', [...profile.regions, id]);
    } else {
      update(
        'regions',
        profile.regions.filter(value => value !== id),
      );
    }
  }

  function addCustomRole() {
    const trimmed = customRole.trim();
    if (!validLine(trimmed) || [...trimmed].length > 80) {
      setStatus('Tulis nama bidang pekerjaan, maksimal 80 karakter.');
      customRoleInput.current?.focus();
      return;
    }
    if (profile.roles.some(value => normalizeText(value) === normalizeText(trimmed))) {
      setStatus('Bidang pekerjaan tersebut sudah dipilih.');
      customRoleInput.current?.focus();
      return;
    }
    if (profile.roles.length >= MAX_ROLES) {
      setStatus(`Maksimal ${MAX_ROLES} bidang pekerjaan yang dapat dipilih.`);
      return;
    }
    update('roles', [...profile.roles, trimmed]);
    setCustomRole('');
    setStatus(`${trimmed} ditambahkan ke minat bidang pekerjaan.`);
    customRoleInput.current?.focus();
  }

  function addSkill() {
    if (!validLine(skill) || [...skill.trim()].length > 64) {
      setStatus('Tulis satu keahlian, maksimal 64 karakter.');
      skillInput.current?.focus();
      return false;
    }
    if (profile.skills.some(value => normalizeText(value) === normalizeText(skill))) {
      setStatus('Keahlian tersebut sudah ditambahkan.');
      skillInput.current?.focus();
      return false;
    }
    if (profile.skills.length >= MAX_SKILLS) {
      setStatus('Hapus satu keahlian sebelum menambahkan yang baru.');
      return false;
    }
    update('skills', [...profile.skills, skill.trim()]);
    setSkill('');
    setStatus('Keahlian ditambahkan.');
    skillInput.current?.focus();
    return true;
  }

  function addCertification() {
    const trimmed = certification.trim();
    if (!validLine(trimmed)) {
      setStatus('Tulis nama sertifikasi, maksimal 120 karakter.');
      certInput.current?.focus();
      return false;
    }
    if (
      profile.certifications.some(
        value => normalizeText(value) === normalizeText(trimmed),
      )
    ) {
      setStatus('Sertifikasi tersebut sudah ditambahkan.');
      certInput.current?.focus();
      return false;
    }
    if (profile.certifications.length >= MAX_CERTIFICATIONS) {
      setStatus(`Maksimal ${MAX_CERTIFICATIONS} sertifikasi dapat ditambahkan.`);
      return false;
    }
    update('certifications', [...profile.certifications, trimmed]);
    setCertification('');
    setStatus('Sertifikasi ditambahkan.');
    certInput.current?.focus();
    return true;
  }

  function toggleListOption(
    key: 'workModes' | 'employmentTypes',
    value: string,
    checked: boolean,
  ) {
    const current = profile[key];
    update(
      key,
      checked ? [...current, value] : current.filter(item => item !== value),
    );
  }

  async function saveNow() {
    if (pending.current) return;
    if (profile.age !== null && (profile.age < 15 || profile.age > 70)) {
      onError('Usia harus berada di rentang 15 hingga 70 tahun.');
      return;
    }
    if ([...profile.cvText].length > MAX_CV_CHARS) {
      onError(`Teks CV tidak boleh melebihi ${MAX_CV_CHARS.toLocaleString('id-ID')} karakter.`);
      return;
    }

    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    onError('');

    try {
      const next = await saveProfile(profile, csrf, controller.signal);
      if (!controller.signal.aborted) {
        onSaved(next);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        onError(
          err instanceof Error
            ? err.message
            : 'Profil belum dapat disimpan. Periksa kembali isianmu.',
        );
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 0 && customRole.trim()) {
      setStatus('Klik Tambah bidang untuk menyertakan isian tersebut, atau kosongkan sebelum lanjut.');
      customRoleInput.current?.focus();
      return;
    }
    if (step === 1 && skill.trim()) {
      setStatus('Klik Tambah keahlian untuk menyertakan isian tersebut, atau kosongkan sebelum lanjut.');
      skillInput.current?.focus();
      return;
    }
    if (step === 1 && certification.trim()) {
      setStatus('Klik Tambah sertifikasi untuk menyertakan isian tersebut, atau kosongkan sebelum lanjut.');
      certInput.current?.focus();
      return;
    }
    if (step < 2) {
      move(step + 1);
      return;
    }
    await saveNow();
  }

  const showInstitution =
    HIGHER_OR_VOCATIONAL_EDU.has(profile.education) ||
    profile.educationStatus === 'Sedang kuliah' ||
    profile.educationStatus === 'Sedang sekolah' ||
    Boolean(profile.institution);
  const showMajor =
    HIGHER_OR_VOCATIONAL_EDU.has(profile.education) || Boolean(profile.major);
  const showPeriod =
    Boolean(profile.educationStatus) || Boolean(profile.semesterOrGradYear);
  const isActivelyStudying =
    profile.educationStatus === 'Sedang kuliah' ||
    profile.educationStatus === 'Sedang sekolah';
  const showGpa =
    HIGHER_OR_VOCATIONAL_EDU.has(profile.education) || Boolean(profile.gpa);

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
          <div className="tg-preset-bar" role="group" aria-label="Isi Contoh Profil & CV">
            <span className="tg-preset-label">Isi Contoh Profil &amp; CV:</span>
            {SAMPLE_PROFILES.map(preset => (
              <button
                key={preset.id}
                type="button"
                className={`tg-preset-btn${activePresetId === preset.id ? ' is-active' : ''}`}
                aria-pressed={activePresetId === preset.id}
                title={preset.summary}
                disabled={busy}
                onClick={() => applySamplePreset(preset.id)}
              >
                {preset.label}
              </button>
            ))}
            {activePresetId !== null && (
              <button
                type="button"
                className="tg-preset-cancel"
                disabled={busy}
                onClick={cancelSamplePreset}
              >
                Batalkan contoh
              </button>
            )}
            {hasProfileContent(profile) && (
              <button
                type="button"
                className="tg-preset-clear"
                disabled={busy}
                onClick={clearProfileForm}
              >
                Kosongkan form
              </button>
            )}
          </div>

          <h2 id="tg-account-stage-heading" tabIndex={-1} ref={heading}>
            {STAGES[step]}
          </h2>
          <div className="tg-account-stage" key={step}>
            {step === 1 && (
              <div className="tg-account-import">
                <CvImport
                  csrf={csrf}
                  onApply={fields => {
                    const experience = EXPERIENCE_OPTIONS.find(
                      value =>
                        normalizeText(value) ===
                        normalizeText(fields.experience ?? ''),
                    );
                    const education = EDUCATION_OPTIONS.find(
                      value =>
                        normalizeText(value) ===
                        normalizeText(fields.education ?? ''),
                    );
                    const educationStatus = fields.educationStatus
                      ? mapImportedEducationStatus(fields.educationStatus)
                      : '';
                    const mergedSkills = uniqueLines([
                      ...profile.skills,
                      ...(fields.skills ?? []),
                    ]).slice(0, MAX_SKILLS);
                    const mergedCerts = uniqueLines([
                      ...profile.certifications,
                      ...(fields.certifications ?? []),
                    ]).slice(0, MAX_CERTIFICATIONS);
                    const mergedRoles = uniqueLines([
                      ...profile.roles,
                      ...(fields.roles ?? []),
                    ]).slice(0, MAX_ROLES);

                    setProfile(prior => ({
                      ...prior,
                      roles: mergedRoles.length ? mergedRoles : prior.roles,
                      skills: mergedSkills,
                      experience: experience ?? prior.experience,
                      experienceYears:
                        fields.experienceYears !== undefined &&
                        fields.experienceYears !== null
                          ? fields.experienceYears
                          : prior.experienceYears,
                      education: education ?? prior.education,
                      educationStatus:
                        educationStatus || prior.educationStatus,
                      institution: fields.institution || prior.institution,
                      major: fields.major || prior.major,
                      semesterOrGradYear:
                        fields.semesterOrGradYear || prior.semesterOrGradYear,
                      gpa: fields.gpa || prior.gpa,
                      certifications: mergedCerts,
                      bio: prior.bio || fields.bio || '',
                      cvText: fields.cvText?.trim() ? fields.cvText.trim() : prior.cvText,
                    }));

                    if (
                      fields.experienceYears !== undefined &&
                      fields.experienceYears !== null
                    ) {
                      setExpYears(String(fields.experienceYears));
                    }

                    setStatus(
                      'Data dan teks CV telah diterapkan ke profil. Periksa kembali di tahap Pendidikan dan Keahlian sebelum menyimpan.',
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
                    <legend>Data diri dan domisili Jawa Barat</legend>
                    <div className="tg-profile-edu-grid">
                      <label className="tg-account-field">
                        Usia (tahun)
                        <input
                          type="number"
                          min={15}
                          max={70}
                          step={1}
                          inputMode="numeric"
                          placeholder="Misalnya: 22"
                          value={ageInput}
                          onChange={event => {
                            const raw = event.target.value;
                            setAgeInput(raw);
                            if (raw === '') {
                              update('age', null);
                            } else if (Number.isFinite(event.target.valueAsNumber)) {
                              update('age', Math.round(event.target.valueAsNumber));
                            }
                          }}
                        />
                      </label>

                      <label className="tg-account-field">
                        Jenis kelamin
                        <select
                          value={profile.gender}
                          onChange={event => update('gender', event.target.value)}
                        >
                          <option value="">Pilih jenis kelamin</option>
                          {GENDER_OPTIONS.map(option => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="tg-account-field">
                        Domisili saat ini di Jawa Barat
                        <select
                          value={profile.domicileRegion}
                          onChange={event => update('domicileRegion', event.target.value)}
                        >
                          <option value="">Pilih kabupaten atau kota</option>
                          {REGIONS.map(entry => (
                            <option key={entry.id} value={entry.id}>
                              {entry.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="tg-account-field">
                        Nomor kontak (opsional)
                        <input
                          type="tel"
                          value={profile.phone}
                          maxLength={32}
                          autoComplete="tel"
                          placeholder="Misalnya: 0812-3456-7890"
                          onChange={event => update('phone', event.target.value)}
                        />
                      </label>
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend>Riwayat dan status pendidikan</legend>
                    <div className="tg-profile-edu-grid">
                      <label className="tg-account-field">
                        Pendidikan terakhir
                        <select
                          value={profile.education}
                          onChange={event => update('education', event.target.value)}
                        >
                          <option value="">Pilih jenjang</option>
                          {EDUCATION_OPTIONS.map(value => (
                            <option key={value} value={value}>
                              {value}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="tg-account-field">
                        Status pendidikan
                        <select
                          value={profile.educationStatus}
                          onChange={event =>
                            update('educationStatus', event.target.value)
                          }
                        >
                          <option value="">Pilih status</option>
                          {EDUCATION_STATUS_OPTIONS.map(value => (
                            <option key={value} value={value}>
                              {value}
                            </option>
                          ))}
                        </select>
                      </label>

                      {showInstitution && (
                        <label className="tg-account-field">
                          Kampus / Sekolah
                          <input
                            type="text"
                            value={profile.institution}
                            maxLength={120}
                            placeholder="Misalnya: Universitas Padjadjaran atau SMKN 1 Bandung"
                            onChange={event =>
                              update('institution', event.target.value)
                            }
                          />
                        </label>
                      )}

                      {showMajor && (
                        <label className="tg-account-field">
                          Jurusan / Program Studi
                          <input
                            type="text"
                            value={profile.major}
                            maxLength={120}
                            placeholder="Misalnya: Teknik Informatika, Manajemen, Akuntansi"
                            onChange={event => update('major', event.target.value)}
                          />
                        </label>
                      )}

                      {showPeriod && (
                        <label className="tg-account-field">
                          {isActivelyStudying ? 'Semester saat ini' : 'Tahun lulus'}
                          <input
                            type="text"
                            value={profile.semesterOrGradYear}
                            maxLength={32}
                            placeholder={
                              isActivelyStudying ? 'Misalnya: Semester 6' : 'Misalnya: 2025'
                            }
                            onChange={event =>
                              update('semesterOrGradYear', event.target.value)
                            }
                          />
                        </label>
                      )}

                      {showGpa && (
                        <label className="tg-account-field">
                          IPK / Nilai (opsional)
                          <input
                            type="text"
                            value={profile.gpa}
                            maxLength={16}
                            placeholder="Misalnya: 3.65 / 4.00"
                            onChange={event => update('gpa', event.target.value)}
                          />
                        </label>
                      )}
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend>Bidang pekerjaan yang diminati</legend>
                    <p id="tg-account-role-help">
                      Pilih hingga {MAX_ROLES} bidang atau tambahkan bidang lain.{' '}
                      {profile.roles.length} dipilih.
                    </p>
                    <div className="tg-account-choices">
                      {[
                        ...new Set([
                          ...ROLE_GUIDE.map(role => role.name),
                          ...profile.roles,
                        ]),
                      ].map(role => (
                        <label key={role}>
                          <input
                            type="checkbox"
                            checked={profile.roles.includes(role)}
                            disabled={
                              profile.roles.length >= MAX_ROLES &&
                              !profile.roles.includes(role)
                            }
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

                    <div style={{ marginTop: '.75rem', display: 'grid', gap: '.5rem' }}>
                      <label className="tg-account-field">
                        Tambahkan bidang pekerjaan lain (opsional)
                        <input
                          ref={customRoleInput}
                          type="text"
                          value={customRole}
                          maxLength={80}
                          placeholder="Misalnya: Software Engineer, Akuntan, Quality Assurance"
                          disabled={profile.roles.length >= MAX_ROLES}
                          onChange={event => setCustomRole(event.target.value)}
                          onKeyDown={event => {
                            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                              event.preventDefault();
                              addCustomRole();
                            }
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={addCustomRole}
                        disabled={!customRole.trim() || profile.roles.length >= MAX_ROLES}
                        style={{ justifySelf: 'start' }}
                      >
                        Tambah bidang
                      </button>
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend>Wilayah target kerja di Jawa Barat</legend>
                    <p id="tg-account-region-help">
                      Pilih hingga {MAX_REGIONS} wilayah tujuan kerja di Jawa Barat.{' '}
                      {profile.regions.length} dipilih.
                    </p>
                    <div
                      className="tg-account-choices"
                      style={{ maxHeight: '16rem', overflowY: 'auto', paddingRight: '.25rem' }}
                    >
                      {REGIONS.map(entry => {
                        const checked = profile.regions.includes(entry.id);
                        return (
                          <label key={entry.id}>
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={profile.regions.length >= MAX_REGIONS && !checked}
                              aria-describedby="tg-account-region-help"
                              onChange={event =>
                                toggleTargetRegion(entry.id, event.target.checked)
                              }
                            />
                            {entry.name}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend>Sistem kerja yang diinginkan</legend>
                    <div className="tg-account-choices">
                      {WORK_MODE_OPTIONS.map(mode => (
                        <label key={mode}>
                          <input
                            type="checkbox"
                            checked={profile.workModes.includes(mode)}
                            onChange={event =>
                              toggleListOption('workModes', mode, event.target.checked)
                            }
                          />
                          {mode}
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend>Tipe pekerjaan yang dicari</legend>
                    <div className="tg-account-choices">
                      {EMPLOYMENT_TYPE_OPTIONS.map(empType => (
                        <label key={empType}>
                          <input
                            type="checkbox"
                            checked={profile.employmentTypes.includes(empType)}
                            onChange={event =>
                              toggleListOption(
                                'employmentTypes',
                                empType,
                                event.target.checked,
                              )
                            }
                          />
                          {empType}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </>
              )}

              {step === 1 && (
                <>
                  <div>
                    <label className="tg-account-field">
                      Keahlian
                      <input
                        ref={skillInput}
                        value={skill}
                        onChange={event => setSkill(event.target.value)}
                        placeholder="Misalnya: Excel, SQL, Figma, atau Komunikasi"
                        autoComplete="off"
                        maxLength={64}
                        aria-describedby="tg-account-skill-help"
                        disabled={profile.skills.length >= MAX_SKILLS}
                        onKeyDown={event => {
                          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                            event.preventDefault();
                            addSkill();
                          }
                        }}
                      />
                    </label>
                    <p id="tg-account-skill-help">
                      Tambahkan satu per satu, maksimal {MAX_SKILLS}.{' '}
                      {profile.skills.length} ditambahkan.
                    </p>
                    <button
                      type="button"
                      onClick={addSkill}
                      disabled={!skill.trim() || profile.skills.length >= MAX_SKILLS}
                    >
                      Tambah keahlian
                    </button>
                    <RemovalList
                      label="Keahlian yang ditambahkan"
                      items={profile.skills}
                      name={value => value}
                      remove={value => {
                        update(
                          'skills',
                          profile.skills.filter(item => item !== value),
                        );
                        setStatus('Keahlian dihapus.');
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
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="tg-account-field">
                      Perkiraan lama pengalaman (tahun)
                      <input
                        type="number"
                        min={0}
                        max={60}
                        step={1}
                        inputMode="numeric"
                        placeholder="Misalnya: 2"
                        value={expYears}
                        onChange={event => {
                          setExpYears(event.target.value);
                          update(
                            'experienceYears',
                            event.target.value === ''
                              ? null
                              : Number.isFinite(event.target.valueAsNumber)
                                ? Math.max(0, Math.min(60, Math.round(event.target.valueAsNumber)))
                                : null,
                          );
                        }}
                      />
                    </label>
                  </div>

                  <div>
                    <label className="tg-account-field">
                      Sertifikasi atau pelatihan (opsional)
                      <input
                        ref={certInput}
                        value={certification}
                        onChange={event => setCertification(event.target.value)}
                        placeholder="Misalnya: BNSP Administrasi Perkantoran atau Google Data Analytics"
                        autoComplete="off"
                        maxLength={120}
                        aria-describedby="tg-account-cert-help"
                        disabled={profile.certifications.length >= MAX_CERTIFICATIONS}
                        onKeyDown={event => {
                          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                            event.preventDefault();
                            addCertification();
                          }
                        }}
                      />
                    </label>
                    <p id="tg-account-cert-help">
                      Maksimal {MAX_CERTIFICATIONS} sertifikasi.{' '}
                      {profile.certifications.length} ditambahkan.
                    </p>
                    <button
                      type="button"
                      onClick={addCertification}
                      disabled={
                        !certification.trim() ||
                        profile.certifications.length >= MAX_CERTIFICATIONS
                      }
                    >
                      Tambah sertifikasi
                    </button>
                    <RemovalList
                      label="Sertifikasi yang ditambahkan"
                      items={profile.certifications}
                      name={value => value}
                      remove={value => {
                        update(
                          'certifications',
                          profile.certifications.filter(item => item !== value),
                        );
                        setStatus('Sertifikasi dihapus.');
                      }}
                    />
                  </div>

                  <label className="tg-account-field">
                    Tautan Portofolio / LinkedIn (opsional)
                    <input
                      type="url"
                      value={profile.portfolioUrl}
                      maxLength={250}
                      placeholder="https://linkedin.com/in/namamu"
                      onChange={event => update('portfolioUrl', event.target.value)}
                    />
                  </label>

                  <label className="tg-account-field">
                    Ringkasan singkat diri (opsional)
                    <textarea
                      rows={4}
                      value={profile.bio}
                      maxLength={1200}
                      placeholder="Ceritakan singkat latar belakang, pengalaman proyek, atau target kariermu."
                      style={{
                        width: '100%',
                        padding: '.55rem .65rem',
                        border: '1px solid var(--account-control)',
                        borderRadius: '7px',
                        background: '#fff',
                        color: 'var(--ink)',
                        font: 'inherit',
                        fontWeight: 400,
                        resize: 'vertical',
                      }}
                      onChange={event => update('bio', event.target.value)}
                    />
                  </label>

                  <div>
                    <label className="tg-account-field">
                      Teks CV tersimpan (opsional)
                      <textarea
                        rows={6}
                        value={profile.cvText}
                        maxLength={MAX_CV_CHARS}
                        placeholder="Tempelkan atau tulis teks CV untuk membantu pencocokan keahlian dan analisis AI."
                        style={{
                          width: '100%',
                          padding: '.55rem .65rem',
                          border: '1px solid var(--account-control)',
                          borderRadius: '7px',
                          background: '#fff',
                          color: 'var(--ink)',
                          font: 'inherit',
                          fontWeight: 400,
                          resize: 'vertical',
                        }}
                        onChange={event => update('cvText', event.target.value)}
                      />
                    </label>
                    <div className="tg-account-actions" style={{ marginTop: '.45rem' }}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          const sample = SAMPLE_PROFILES[0];
                          if (!sample) return;
                          update('cvText', sample.profile.cvText);
                          setStatus(`Teks CV contoh "${sample.label}" diisi.`);
                        }}
                      >
                        Isi contoh CV
                      </button>
                      {profile.cvText && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            update('cvText', '');
                            setStatus('Teks CV dikosongkan.');
                          }}
                        >
                          Bersihkan teks CV
                        </button>
                      )}
                    </div>
                  </div>

                  <label className="tg-account-field">
                    Target gaji per bulan (rupiah)
                    <input
                      type="number"
                      min={0}
                      max={SALARY_MAX}
                      step={1}
                      inputMode="numeric"
                      placeholder="Misalnya: 5000000"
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
                  <p>Periksa ringkasan profilmu sebelum menyimpan.</p>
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
                {step < 2 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void saveNow()}
                  >
                    {busy ? 'Menyimpan…' : 'Simpan profil'}
                  </button>
                )}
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
