/// <reference types="vite/client" />
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import CvImport from './CvImport';
import { WorkerMapPreview } from './WorkerExplorer';
import './account.css';

export type AccountView = 'masuk' | 'daftar' | 'verifikasi' | 'lupa-sandi' | 'reset-sandi' | 'onboarding' | 'dashboard';
type AccountProps = { view: AccountView; navigate: (path: string) => void };
type Profile = { roles: string[]; regions: string[]; skills: string[]; experience: string; education: string; salary: number | null };
type Session = { user: null | { email: string; verified: boolean; profile: Profile | null }; csrf: string };
type Action = 'register' | 'login' | 'verify' | 'forgot' | 'reset' | 'logout' | 'profile' | 'delete';
type Write = (action: Action, body: object) => Promise<Session | undefined>;

const auth = {
  masuk: { title: 'Masuk ke TalentGage', detail: 'Buka profil dan lihat saran peran Anda.', action: 'login', submit: 'Masuk' },
  daftar: { title: 'Buat akun', detail: 'Gunakan email dan kata sandi untuk membuat akun. Profil kerja bisa diisi setelah verifikasi.', action: 'register', submit: 'Daftar' },
  verifikasi: { title: 'Verifikasi email', detail: 'Masukkan kode 8 digit untuk alamat email yang didaftarkan.', action: 'verify', submit: 'Verifikasi email' },
  'lupa-sandi': { title: 'Lupa kata sandi', detail: 'Masukkan email akun untuk meminta kode reset.', action: 'forgot', submit: 'Minta kode reset' },
  'reset-sandi': { title: 'Atur kata sandi baru', detail: 'Masukkan kode reset 8 digit dan kata sandi baru.', action: 'reset', submit: 'Simpan kata sandi baru' },
} as const;
const emptyProfile: Profile = { roles: [], regions: [], skills: [], experience: '', education: '', salary: null };
const experienceOptions = ['Tanpa pengalaman', 'Kurang dari 1 tahun', '1–3 tahun', '3–5 tahun', 'Lebih dari 5 tahun'];
const educationOptions = ['SD', 'SMP', 'SMA/SMK', 'D1/D2', 'D3', 'D4/S1', 'S2', 'S3'];
const salaryMax = 1_000_000_000;
const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });

// ponytail: Codes and labels copied from worker-map.json, without loading map geometry in the form.
const regions = Object.entries({
  '3201': 'Kabupaten Bogor', '3202': 'Kabupaten Sukabumi', '3203': 'Kabupaten Cianjur', '3204': 'Kabupaten Bandung',
  '3205': 'Kabupaten Garut', '3206': 'Kabupaten Tasikmalaya', '3207': 'Kabupaten Ciamis', '3208': 'Kabupaten Kuningan',
  '3209': 'Kabupaten Cirebon', '3210': 'Kabupaten Majalengka', '3211': 'Kabupaten Sumedang', '3212': 'Kabupaten Indramayu',
  '3213': 'Kabupaten Subang', '3214': 'Kabupaten Purwakarta', '3215': 'Kabupaten Karawang', '3216': 'Kabupaten Bekasi',
  '3217': 'Kabupaten Bandung Barat', '3218': 'Kabupaten Pangandaran', '3271': 'Kota Bogor', '3272': 'Kota Sukabumi',
  '3273': 'Kota Bandung', '3274': 'Kota Cirebon', '3275': 'Kota Bekasi', '3276': 'Kota Depok', '3277': 'Kota Cimahi',
  '3278': 'Kota Tasikmalaya', '3279': 'Kota Banjar',
}).sort((a, b) => a[1].localeCompare(b[1], 'id'));
const regionNames = new Map(regions);

// ponytail: Editorial role guide, not a vacancy feed or qualification model.
const roleGuide = [
  { name: 'Staf administrasi', skills: ['excel', 'microsoft excel', 'google sheets', 'entri data', 'pengarsipan'], task: 'Susun berkas dan perbarui catatan administrasi.' },
  { name: 'Admin gudang', skills: ['excel', 'microsoft excel', 'inventaris', 'stok opname', 'pergudangan'], task: 'Cocokkan catatan stok dengan barang masuk dan keluar.' },
  { name: 'Staf layanan pelanggan', skills: ['komunikasi', 'layanan pelanggan', 'crm', 'penanganan keluhan'], task: 'Jawab pertanyaan pelanggan dan catat kasus yang perlu ditindaklanjuti.' },
  { name: 'Operator produksi', skills: ['pengemasan', 'mesin produksi', 'kontrol kualitas', 'keselamatan kerja'], task: 'Ikuti prosedur produksi dan catat hasil pemeriksaan.' },
  { name: 'Desainer grafis', skills: ['canva', 'figma', 'photoshop', 'illustrator', 'desain grafis'], task: 'Susun tata letak untuk katalog atau materi komunikasi.' },
  { name: 'Analis data', skills: ['sql', 'python', 'statistika', 'visualisasi data', 'power bi'], task: 'Rapikan data dan rangkum temuan dalam tabel atau grafik.' },
  { name: 'Staf penjualan', skills: ['komunikasi', 'negosiasi', 'penjualan', 'crm'], task: 'Jelaskan produk dan tindak lanjuti kebutuhan pelanggan.' },
];
const normalize = (text: string) => text.trim().normalize('NFC').toLocaleLowerCase('id');
const chars = (text: string) => [...text].length;
const bytes = (value: string) => new TextEncoder().encode(value).length;
const validPassword = (password: string) => !!password.trim() && chars(password) >= 12 && bytes(password) <= 72 && !/\p{Cc}/u.test(password);
const validLine = (value: string) => !!value.trim() && chars(value) <= 64 && !/\p{Cc}/u.test(value);
function uniqueLines(values: string[]) {
  const seen = new Set<string>();
  return values.map(value => value.trim()).filter(value => {
    const key = normalize(value);
    if (!validLine(value) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function recommend({ roles, skills }: Pick<Profile, 'roles' | 'skills'>) {
  // Treat spreadsheet aliases as one match, and use guide order to break ties.
  const key = (skill: string) => normalize(skill).replace(/^microsoft excel$/, 'excel');
  const confirmed = new Map(skills.map(skill => [key(skill), skill]));
  return roleGuide.map((role, index) => ({
    ...role, index, chosen: roles.some(value => normalize(value) === normalize(role.name)),
    matches: [...new Set(role.skills.map(key))].flatMap(skill => {
      const name = confirmed.get(skill);
      return name === undefined ? [] : [name];
    }),
  })).filter(role => role.chosen || role.matches.length)
    .sort((a, b) => Number(b.chosen) - Number(a.chosen) || b.matches.length - a.matches.length || a.index - b.index).slice(0, 3);
}

if (import.meta.env.DEV) {
  const result = recommend({ roles: ['staf layanan pelanggan'], skills: ['SQL', 'Microsoft Excel', 'Excel'] });
  console.assert(!recommend(emptyProfile).length && result[0]?.chosen && result[1]?.name === 'Staf administrasi' &&
    result[1].matches.length === 1 && validPassword('é'.repeat(36)) && !validPassword('é'.repeat(37)), 'Account recommendation and password regression');
}

const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const list = (value: unknown, cap: number): value is string[] => Array.isArray(value) && value.length <= cap && value.every(item => typeof item === 'string' && validLine(item));
function validProfile(value: unknown): value is Profile {
  return record(value) && list(value.roles, 5) && list(value.regions, 5) && value.regions.every(id => regionNames.has(id)) &&
    list(value.skills, 20) && typeof value.experience === 'string' && chars(value.experience) <= 64 &&
    typeof value.education === 'string' && chars(value.education) <= 64 && (value.salary === null ||
      typeof value.salary === 'number' && Number.isSafeInteger(value.salary) && value.salary >= 0);
}
function isSession(value: unknown): value is Session {
  return record(value) && typeof value.csrf === 'string' && /^[\x21-\x7e]{1,512}$/.test(value.csrf) && (value.user === null ||
    record(value.user) && typeof value.user.email === 'string' && value.user.email.length <= 254 &&
    typeof value.user.verified === 'boolean' && (value.user.profile === null || validProfile(value.user.profile)));
}

async function request(path: Action | 'session', signal: AbortSignal, write?: { csrf: string; body: object }) {
  const fallback = write ? 'Permintaan akun gagal. Coba lagi.' : 'Sesi akun tidak dapat dimuat. Coba lagi.';
  const body = write && JSON.stringify(write.body);
  if (body && bytes(body) > 4096) throw new Error('Isian melebihi 4 KiB. Kurangi panjang isian lalu coba lagi.');
  const response = await fetch(`/account/${path}`, {
    mode: 'same-origin', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
    ...(write && { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TalentGage-CSRF': write.csrf, 'X-TalentGage-Request': '1' }, body }),
  }).catch(() => { throw new Error(fallback); });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(record(data) && typeof data.message === 'string' && data.message.trim() ? data.message.slice(0, 300) : fallback);
  if (!write && !isSession(data)) throw new Error(fallback);
  return data;
}

function AccountLink({ to, navigate, children }: { to: string; navigate: AccountProps['navigate']; children: ReactNode }) {
  return <a href={`#${to}`} onClick={event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(to);
  }}>{children}</a>;
}

function validatePassword(field: Element | RadioNodeList | null, password: string) {
  if (validPassword(password)) return true;
  if (field instanceof HTMLInputElement) {
    field.setCustomValidity('Gunakan 12 karakter atau lebih, maksimal 72 byte UTF-8, tanpa karakter kontrol.');
    field.reportValidity();
  }
  return false;
}

function AuthForm({ view, email, busy, write, onDone, navigate }: {
  view: keyof typeof auth; email: string; busy: boolean; write: Write; onDone: (action: Action, session: Session, email: string) => void;
  navigate: AccountProps['navigate'];
}) {
  const config = auth[view];
  const newPassword = view === 'daftar' || view === 'reset-sandi';
  const hasCode = view === 'verifikasi' || view === 'reset-sandi';
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const inputs = new FormData(form);
    const currentEmail = String(inputs.get('email') ?? '').trim();
    const password = String(inputs.get('password') ?? '');
    const passwordField = form.elements.namedItem('password');
    if (passwordField && !validatePassword(passwordField, password)) return;
    const body = { email: currentEmail, ...(hasCode && { code: String(inputs.get('code') ?? '') }), ...(passwordField && { password }) };
    const next = await write(config.action, body);
    if (next) onDone(config.action, next, currentEmail);
  }
  const link = (to: string, text: string) => <AccountLink to={to} navigate={navigate}>{text}</AccountLink>;
  return <>
    <form className="tg-account-form" onSubmit={submit}>
      <div className="tg-account-field">
        <label htmlFor="tg-account-email">Email</label>
        <input id="tg-account-email" name="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} defaultValue={email} maxLength={254}
          pattern=".+[.][Tt][Ee][Ss][Tt]" title="Gunakan email akun uji berakhiran .test" aria-describedby="tg-account-email-help"
          readOnly={view === 'verifikasi'} required />
        <small id="tg-account-email-help">Gunakan alamat uji berakhiran .test, misalnya pengguna@contoh.test.</small>
      </div>
      {hasCode && <label className="tg-account-field">{view === 'verifikasi' ? 'Kode verifikasi' : 'Kode reset'}
        <input className="tg-account-code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" maxLength={8} title="Masukkan tepat 8 digit (0–9)" required />
      </label>}
      {(view === 'masuk' || newPassword) && <div className="tg-account-field">
        <label htmlFor="tg-account-password">{view === 'reset-sandi' ? 'Kata sandi baru' : 'Kata sandi'}</label>
        <input id="tg-account-password" name="password" type="password" autoComplete={newPassword ? 'new-password' : 'current-password'} maxLength={144} required
          aria-describedby={newPassword ? 'tg-account-password-help' : undefined} onInput={event => event.currentTarget.setCustomValidity('')} />
        {newPassword && <small id="tg-account-password-help">Minimal 12 karakter, maksimal 72 byte UTF-8.</small>}
      </div>}
      <button className="tg-account-primary" type="submit" disabled={busy}>{busy ? 'Memproses…' : config.submit}</button>
    </form>
    <div className="tg-account-links" aria-label="Pilihan akun">
      {view === 'masuk' ? <>{link('/lupa-sandi', 'Lupa kata sandi?')}{link('/daftar', 'Buat akun')}{link('/verifikasi', 'Sudah punya kode verifikasi?')}</> :
        <>{link('/masuk', 'Kembali ke masuk')}{view === 'lupa-sandi' && link('/reset-sandi', 'Sudah punya kode reset?')}
          {view === 'reset-sandi' && link('/lupa-sandi', 'Minta kode reset lagi')}
          {view === 'verifikasi' && link('/daftar', 'Kembali ke daftar')}</>}
    </div>
  </>;
}

function Recommendations({ profile, preview }: { profile: Profile; preview?: boolean }) {
  const results = recommend(profile);
  const description = results.length ? `${results.length} saran peran: ${results.map(role => role.name).join(', ')}.` : 'Belum ada saran peran.';
  return <section className={preview ? 'tg-account-preview' : 'tg-account-recommendations'} aria-labelledby="tg-account-rec-heading">
    <h2 id="tg-account-rec-heading">{preview ? 'Pratinjau saran peran' : 'Saran peran untuk Anda'}</h2>
    <p>Saran didasarkan pada minat dan keterampilan yang Anda pilih, bukan daftar lowongan atau peluang diterima.</p>
    {preview && <p className="tg-account-sr" role="status">{description}</p>}
    {results.length ? <ul className="tg-account-role-list">{results.map(role => <li key={role.name}>
      <h3>{role.name}</h3>
      <p>{role.task}</p>
      <p className="tg-account-reason">{role.chosen && 'Sesuai minat Anda.'}{role.chosen && role.matches.length > 0 && ' '}
        {role.matches.length > 0 && <>Keterampilan terkait: {role.matches.join(', ')}.</>}</p>
    </li>)}</ul> : <p className="tg-account-empty">{preview ? 'Pilih peran atau tambahkan keterampilan untuk melihat saran di sini.' : 'Belum ada saran. Edit profil untuk memilih peran atau menambah keterampilan.'}</p>}
    {results.length > 0 && <details className="tg-account-method"><summary>Cara saran diurutkan</summary>
      <p>Peran yang Anda pilih tampil lebih dulu. Setelah itu, urutannya mengikuti jumlah keterampilan yang cocok, lalu urutan tetap panduan peran. Pendidikan, pengalaman, wilayah, dan target gaji tidak dipakai untuk mengurutkan saran.</p>
    </details>}
  </section>;
}

function ProfileSummary({ profile }: { profile: Profile }) {
  const items = [
    ['Minat peran', profile.roles.join(', ')], ['Wilayah', profile.regions.map(id => regionNames.get(id)).join(', ')],
    ['Keterampilan', profile.skills.join(', ')], ['Pengalaman', profile.experience], ['Pendidikan', profile.education],
    ['Target gaji per bulan', profile.salary === null ? '' : rupiah.format(profile.salary)],
  ];
  return <dl className="tg-account-summary">{items.map(([label, value]) => <div key={label}>
    <dt>{label}</dt><dd>{value || 'Belum diisi'}</dd>
  </div>)}</dl>;
}

const stages = ['Minat kerja', 'Keterampilan', 'Tinjau dan simpan'];
function ProfileForm({ initial, busy, write, navigate, onSaved }: {
  initial: Profile | null; busy: boolean; write: Write; navigate: AccountProps['navigate']; onSaved: () => void;
}) {
  const [profile, setProfile] = useState(initial ?? emptyProfile);
  const [step, setStep] = useState(0);
  const [region, setRegion] = useState('');
  const [skill, setSkill] = useState('');
  const [salary, setSalary] = useState(initial?.salary?.toString() ?? '');
  const [status, setStatus] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const regionInput = useRef<HTMLSelectElement>(null);
  const skillInput = useRef<HTMLInputElement>(null);
  const update = <K extends keyof Profile>(key: K, value: Profile[K]) => setProfile(prior => ({ ...prior, [key]: value }));
  useEffect(() => { if (moved.current) heading.current?.focus(); }, [step]);
  function move(to: number) {
    moved.current = true;
    setStatus('');
    setStep(to);
  }
  function addSkill() {
    if (!validLine(skill)) { setStatus('Tulis satu keterampilan, maksimal 64 karakter.'); skillInput.current?.focus(); return false; }
    if (profile.skills.some(value => normalize(value) === normalize(skill))) { setStatus('Keterampilan itu sudah ada.'); skillInput.current?.focus(); return false; }
    if (profile.skills.length >= 20) { setStatus('Hapus satu keterampilan sebelum menambahkan yang baru.'); return false; }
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
    if (step < 2) { move(step + 1); return; }
    const next = await write('profile', profile);
    if (next?.user?.verified && next.user.profile) onSaved();
  }
  const changeRegion = (id: string) => {
    if (!regionNames.has(id) || profile.regions.includes(id) || profile.regions.length >= 5) return;
    update('regions', [...profile.regions, id]);
    setRegion('');
    setStatus(`${regionNames.get(id)} ditambahkan.`);
    if (profile.regions.length < 4) regionInput.current?.focus();
  };
  return <>
    <ol className="tg-account-steps" aria-label="Tahap profil">{stages.map((stage, index) => <li key={stage} aria-current={index === step ? 'step' : undefined}>
      <span aria-hidden="true">{index + 1}</span>{stage}
    </li>)}</ol>
    <div className="tg-account-grid">
      <div className="tg-account-work">
        <h2 id="tg-account-stage-heading" tabIndex={-1} ref={heading}>{stages[step]}</h2>
        <div className="tg-account-stage" key={step}>
          {step === 1 && <div className="tg-account-import">
            <CvImport onApply={fields => {
              const experience = experienceOptions.find(value => normalize(value) === normalize(fields.experience ?? ''));
              const education = educationOptions.find(value => normalize(value) === normalize(fields.education ?? ''));
              const allSkills = uniqueLines([...profile.skills, ...(fields.skills ?? [])]);
              setProfile(prior => ({ ...prior, skills: allSkills.slice(0, 20),
                experience: experience ?? prior.experience, education: education ?? prior.education,
              }));
              setStatus(['Tinjau perubahan pada formulir sebelum menyimpan.',
                allSkills.length > 20 && 'Sebagian keterampilan tidak ditambahkan karena batas 20.',
                fields.experience && !experience && 'Pilih sendiri kategori pengalaman yang sesuai.',
                fields.education && !education && 'Pilih sendiri kategori pendidikan yang sesuai.',
              ].filter(Boolean).join(' '));
            }} />
          </div>}
          <form className="tg-account-form tg-account-profile" aria-labelledby="tg-account-stage-heading" onSubmit={submit}>
            {step === 0 && <>
              <fieldset>
                <legend>Peran yang ingin dijelajahi</legend>
                <p id="tg-account-role-help">Pilih hingga 5 peran. {profile.roles.length} dipilih.</p>
                <div className="tg-account-choices">{[...new Set([...roleGuide.map(role => role.name), ...profile.roles])].map(role => <label key={role}>
                  <input type="checkbox" checked={profile.roles.includes(role)} disabled={profile.roles.length >= 5 && !profile.roles.includes(role)} aria-describedby="tg-account-role-help"
                    onChange={event => update('roles', event.target.checked ? [...profile.roles, role] : profile.roles.filter(value => value !== role))} />{role}
                </label>)}</div>
              </fieldset>
              <div>
                <label className="tg-account-field">Wilayah yang diminati
                  <select ref={regionInput} value={region} onChange={event => setRegion(event.target.value)} aria-describedby="tg-account-region-help" disabled={profile.regions.length >= 5}>
                    <option value="">Pilih kabupaten atau kota</option>
                    {regions.filter(([id]) => !profile.regions.includes(id)).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </label>
                <p id="tg-account-region-help">Pilih hingga 5 wilayah. {profile.regions.length} dipilih.</p>
                <button type="button" onClick={() => changeRegion(region)} disabled={!region || profile.regions.length >= 5}>Tambah wilayah</button>
                <RemovalList label="Wilayah pilihan" items={profile.regions} name={id => regionNames.get(id) ?? id}
                  remove={id => { update('regions', profile.regions.filter(value => value !== id)); setStatus(`${regionNames.get(id)} dihapus.`); }} />
              </div>
            </>}
            {step === 1 && <>
              <div>
                <label className="tg-account-field">Keterampilan
                  <input ref={skillInput} value={skill} onChange={event => setSkill(event.target.value)} placeholder="Misalnya Excel atau pengemasan"
                    autoComplete="off" maxLength={64} aria-describedby="tg-account-skill-help" disabled={profile.skills.length >= 20}
                    onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); addSkill(); } }} />
                </label>
                <p id="tg-account-skill-help">Tambahkan satu per satu, maksimal 20. {profile.skills.length} ditambahkan.</p>
                <button type="button" onClick={addSkill} disabled={!skill.trim() || profile.skills.length >= 20}>Tambah keterampilan</button>
                <RemovalList label="Keterampilan yang ditambahkan" items={profile.skills} name={value => value}
                  remove={value => { update('skills', profile.skills.filter(item => item !== value)); setStatus('Keterampilan dihapus.'); }} />
              </div>
              <div className="tg-account-selects">
                <label className="tg-account-field">Pengalaman kerja
                  <select value={profile.experience} onChange={event => update('experience', event.target.value)}>
                    <option value="">Belum diisi</option>{experienceOptions.map(value => <option key={value}>{value}</option>)}
                  </select>
                </label>
                <label className="tg-account-field">Pendidikan terakhir
                  <select value={profile.education} onChange={event => update('education', event.target.value)}>
                    <option value="">Belum diisi</option>{educationOptions.map(value => <option key={value}>{value}</option>)}
                  </select>
                </label>
              </div>
              <label className="tg-account-field">Target gaji per bulan (rupiah)
                <input type="number" min={0} max={salaryMax} step={1} inputMode="numeric" value={salary} onChange={event => {
                  setSalary(event.target.value);
                  update('salary', event.target.value === '' ? null : event.target.valueAsNumber);
                }} />
              </label>
            </>}
            {step === 2 && <>
              <p>Periksa isian di bawah. Profil ini hanya disimpan setelah Anda menekan tombol Simpan profil.</p>
              <ProfileSummary profile={profile} />
            </>}
            <p className="tg-account-status" role="status">{status}</p>
            <div className="tg-account-actions">
              <button className="tg-account-primary" type="submit" disabled={busy}>{step === 2 ? busy ? 'Menyimpan…' : 'Simpan profil' : 'Lanjut'}</button>
              {step > 0 && <button type="button" disabled={busy} onClick={() => move(step - 1)}>Kembali</button>}
              <AccountLink to="/dashboard" navigate={navigate}>{initial ? 'Batal mengedit' : 'Isi nanti'}</AccountLink>
            </div>
          </form>
        </div>
      </div>
      <Recommendations profile={profile} preview />
    </div>
  </>;
}

function RemovalList({ label, items, name, remove }: { label: string; items: string[]; name: (item: string) => string; remove: (item: string) => void }) {
  if (!items.length) return null;
  return <ul className="tg-account-removals" aria-label={label}>{items.map(item => <li key={item}>
    <span>{name(item)}</span><button type="button" aria-label={`Hapus ${name(item)}`} onClick={event => {
      const buttons = [...(event.currentTarget.closest('ul')?.querySelectorAll('button') ?? [])];
      const index = buttons.indexOf(event.currentTarget);
      const fallback = event.currentTarget.closest('div')?.querySelector<HTMLElement>('input, select');
      const focus = buttons[index + 1] ?? buttons[index - 1] ?? fallback;
      remove(item);
      requestAnimationFrame(() => focus?.focus());
    }}>Hapus</button>
  </li>)}</ul>;
}

function Dashboard({ profile, busy, write, navigate, onExit }: {
  profile: Profile | null; busy: boolean; write: Write; navigate: AccountProps['navigate']; onExit: (message: string) => void;
}) {
  const [mapRegion, setMapRegion] = useState(profile?.regions[0] ?? '');
  return <>
    <div className="tg-account-actions">
      <AccountLink to="/onboarding" navigate={navigate}>{profile ? 'Edit profil' : 'Isi profil'}</AccountLink>
      <button type="button" disabled={busy} onClick={async () => { if (await write('logout', {})) onExit('Anda telah keluar.'); }}>Keluar</button>
    </div>
    <section className="tg-account-map" aria-labelledby="tg-account-map-heading">
      <h2 id="tg-account-map-heading">Konteks wilayah</h2>
      <p>Peta menampilkan data agregat. Data wilayah tidak menilai prospek seseorang.</p>
      {!!profile?.regions.length && <label className="tg-account-field">Wilayah pilihan untuk peta
        <select value={mapRegion} onChange={event => setMapRegion(event.target.value)}>
          {profile.regions.map(id => <option key={id} value={id}>{regionNames.get(id)}</option>)}
        </select>
      </label>}
      <WorkerMapPreview mode="dashboard" regionId={mapRegion || undefined} />
    </section>
    <div className="tg-account-grid">
      <Recommendations profile={profile ?? emptyProfile} />
      <section className="tg-account-preview" aria-labelledby="tg-account-profile-heading">
        <h2 id="tg-account-profile-heading">Profil kerja</h2>
        {profile ? <ProfileSummary profile={profile} /> : <p>Profil belum diisi. Isi kapan saja untuk mendapat saran peran.</p>}
      </section>
    </div>
    <section className="tg-account-find" aria-labelledby="tg-account-find-heading">
      <h2 id="tg-account-find-heading">Cari lowongan di sumber resmi</h2>
      <p>TalentGage belum menayangkan lowongan aktual. Periksa syarat dan tenggat di sumber resmi.</p>
      <a href="https://karirhub.kemnaker.go.id/">Buka Karirhub Kemnaker</a>
    </section>
    <details className="tg-account-delete"><summary>Hapus akun</summary>
      <form className="tg-account-form" onSubmit={async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const password = String(new FormData(form).get('password') ?? '');
        if (!validatePassword(form.elements.namedItem('password'), password)) return;
        if (await write('delete', { password })) onExit('Akun telah dihapus.');
      }}>
        <p>Penghapusan akun dan profil tidak bisa dibatalkan. Masukkan kata sandi untuk mengonfirmasi.</p>
        <label className="tg-account-field">Kata sandi<input type="password" name="password" autoComplete="current-password" maxLength={144} required
          onInput={event => event.currentTarget.setCustomValidity('')} /></label>
        <button className="tg-account-danger" type="submit" disabled={busy}>Hapus akun permanen</button>
      </form>
    </details>
  </>;
}

export default function Account({ view, navigate }: AccountProps) {
  const [session, setSession] = useState<Session>();
  const [load, setLoad] = useState(0);
  const [sessionError, setSessionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ view: AccountView; message: string }>();
  const [notice, setNotice] = useState<{ view: AccountView; message: string }>();
  const [email, setEmail] = useState('');
  const pending = useRef<AbortController | undefined>(undefined);
  const errorBox = useRef<HTMLParagraphElement>(null);
  const route = useRef(view);
  route.current = view;

  useEffect(() => {
    const controller = new AbortController();
    request('session', controller.signal).then(value => {
      if (!controller.signal.aborted && isSession(value)) setSession(value);
    }).catch((error: Error) => { if (!controller.signal.aborted) setSessionError(error.message); });
    return () => controller.abort();
  }, [load]);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => { if (error?.view === view) errorBox.current?.focus(); }, [error, view]);

  const write: Write = async (action, body) => {
    if (!session || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const data = await request(action, controller.signal, { csrf: session.csrf, body });
      const next = isSession(data) ? data : action === 'forgot' ? session : await request('session', controller.signal);
      if (!isSession(next)) throw new Error('Sesi akun tidak dapat diperbarui. Muat ulang halaman.');
      if (controller.signal.aborted) return;
      setSession(next);
      if (action === 'profile' && !next.user?.profile) throw new Error('Profil belum dapat dikonfirmasi tersimpan. Coba lagi.');
      return route.current === view ? next : undefined;
    } catch (error) {
      if (!controller.signal.aborted && route.current === view) setError({ view, message: error instanceof Error ? error.message : 'Permintaan akun gagal. Coba lagi.' });
    } finally {
      pending.current = undefined;
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  function go(to: AccountView, message = '') {
    setError(undefined);
    setNotice(message ? { view: to, message } : undefined);
    navigate(`/${to}`);
  }
  function accountHome(next: Session) { return next.user?.profile ? 'dashboard' : 'onboarding'; }
  function afterAuth(action: Action, next: Session, inputEmail: string) {
    setEmail(next.user?.email ?? inputEmail);
    if (action === 'register') go('verifikasi');
    else if (action === 'forgot') {
      setEmail(inputEmail);
      go('reset-sandi', 'Jika akun memenuhi syarat, kode tersedia melalui kotak keluar lokal yang dikonfigurasi.');
    }
    else if (action === 'reset') go('masuk', 'Kata sandi baru telah disimpan. Masuk dengan kata sandi baru.');
    else if (next.user?.verified) go(accountHome(next));
    else if (action === 'verify') go('masuk', 'Email telah diverifikasi. Masuk untuk melanjutkan.');
    else go('verifikasi');
  }
  const user = session?.user;
  const isProfile = view === 'onboarding' || view === 'dashboard';
  const config = isProfile ? undefined : auth[view];
  const title = config?.title ?? (view === 'dashboard' ? 'Dasbor kerja Anda' : user?.profile ? 'Edit profil kerja' : 'Siapkan profil kerja');
  const detail = config?.detail ?? (view === 'dashboard' ? 'Lihat saran peran dan data wilayah Jawa Barat.' : 'Semua isian opsional. Pilih yang relevan, lalu tinjau sebelum menyimpan.');
  return <main id="main-content" className={`tg-account${isProfile ? ' tg-account-wide' : ''}`}>
    <header className="tg-account-intro"><h1 tabIndex={-1}>{title}</h1><p>{detail}</p></header>
    {notice?.view === view && <p className="tg-account-notice" role="status">{notice.message}</p>}
    {error?.view === view && <p className="tg-account-error" role="alert" tabIndex={-1} ref={errorBox}>{error.message}</p>}
    {sessionError ? <div className="tg-account-work"><p role="alert">{sessionError}</p>
      <button type="button" onClick={() => { setSessionError(''); setLoad(count => count + 1); }}>Muat ulang sesi</button>
    </div> : !session ? <p role="status">Memuat sesi akun…</p> : isProfile ? user?.verified ? <>
      {view === 'dashboard' ? <Dashboard profile={user.profile} write={write} busy={busy} navigate={navigate}
        onExit={message => { setEmail(''); go('masuk', message); }} /> : <ProfileForm initial={user.profile} busy={busy} write={write} navigate={navigate} onSaved={() => go('dashboard', 'Profil disimpan.')} />}
    </> : <div className="tg-account-work">
      <p>{user ? 'Verifikasi email untuk membuka profil.' : 'Masuk terlebih dahulu untuk membuka profil.'}</p>
      <AccountLink to={user ? '/verifikasi' : '/masuk'} navigate={navigate}>{user ? 'Verifikasi email' : 'Masuk ke akun'}</AccountLink>
    </div> : <div className="tg-account-grid tg-account-auth">
      <div className="tg-account-work">
        {user?.verified && (view === 'masuk' || view === 'daftar' || view === 'verifikasi') ? <>
          <p>Anda sudah masuk.</p><AccountLink to={`/${accountHome(session)}`} navigate={navigate}>Lanjut ke akun</AccountLink>
        </> : view === 'verifikasi' && !user ? <>
          <p>Masuk dengan akun yang didaftarkan sebelum memasukkan kode verifikasi.</p>
          <AccountLink to="/masuk" navigate={navigate}>Masuk untuk verifikasi</AccountLink>
        </> : <AuthForm key={view} view={view} email={view === 'verifikasi' ? user?.email ?? email : email || user?.email || ''}
          busy={busy} write={write} onDone={afterAuth} navigate={navigate} />}
      </div>
      <aside className="tg-account-preview" aria-labelledby="tg-account-local-heading">
        <h2 id="tg-account-local-heading">Pratinjau lokal</h2>
        <p>Kode uji muncul di kotak keluar lokal privat jika fitur akun diaktifkan. Ikuti panduan pratinjau untuk membukanya. Pratinjau ini tidak mengirim email sungguhan.</p>
        <p>Profil kerja tidak tampil di portal publik.</p>
      </aside>
    </div>}
  </main>;
}
