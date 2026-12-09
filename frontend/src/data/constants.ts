export const KARIRHUB_URL = 'https://karirhub.kemnaker.go.id/';
export const BPS_RELEASE_URL = 'https://jabar.bps.go.id/id/pressrelease/2026/11/05/169973/tingkat-pengangguran-terbuka--tpt--sebesar-6-67-persen.html';

export const EXPERIENCE_OPTIONS = [
  'Tanpa pengalaman',
  'Kurang dari 1 tahun',
  '1–3 tahun',
  '3–5 tahun',
  'Lebih dari 5 tahun',
] as const;

export const EDUCATION_OPTIONS = [
  'SD',
  'SMP',
  'SMA/SMK',
  'D1/D2',
  'D3',
  'D4/S1',
  'S2',
  'S3',
] as const;

export const WORK_MODE_OPTIONS = ['Onsite', 'Hybrid', 'Remote'] as const;

export const EMPLOYMENT_TYPE_OPTIONS = ['Full-time', 'Magang', 'Kontrak', 'Part-time'] as const;

export const EDUCATION_STATUS_OPTIONS = ['Lulus', 'Sedang kuliah', 'Sedang sekolah'] as const;

export const GENDER_OPTIONS = [
  'Laki-laki',
  'Perempuan',
  'Memilih tidak menyebutkan',
] as const;

export type RegionType = 'Kabupaten' | 'Kota';
export type RegionEntry = { id: string; name: string; type: RegionType };

const RAW_REGIONS: readonly RegionEntry[] = [
  { id: '3201', name: 'Kabupaten Bogor', type: 'Kabupaten' },
  { id: '3202', name: 'Kabupaten Sukabumi', type: 'Kabupaten' },
  { id: '3203', name: 'Kabupaten Cianjur', type: 'Kabupaten' },
  { id: '3204', name: 'Kabupaten Bandung', type: 'Kabupaten' },
  { id: '3205', name: 'Kabupaten Garut', type: 'Kabupaten' },
  { id: '3206', name: 'Kabupaten Tasikmalaya', type: 'Kabupaten' },
  { id: '3207', name: 'Kabupaten Ciamis', type: 'Kabupaten' },
  { id: '3208', name: 'Kabupaten Kuningan', type: 'Kabupaten' },
  { id: '3209', name: 'Kabupaten Cirebon', type: 'Kabupaten' },
  { id: '3210', name: 'Kabupaten Majalengka', type: 'Kabupaten' },
  { id: '3211', name: 'Kabupaten Sumedang', type: 'Kabupaten' },
  { id: '3212', name: 'Kabupaten Indramayu', type: 'Kabupaten' },
  { id: '3213', name: 'Kabupaten Subang', type: 'Kabupaten' },
  { id: '3214', name: 'Kabupaten Purwakarta', type: 'Kabupaten' },
  { id: '3215', name: 'Kabupaten Karawang', type: 'Kabupaten' },
  { id: '3216', name: 'Kabupaten Bekasi', type: 'Kabupaten' },
  { id: '3217', name: 'Kabupaten Bandung Barat', type: 'Kabupaten' },
  { id: '3218', name: 'Kabupaten Pangandaran', type: 'Kabupaten' },
  { id: '3271', name: 'Kota Bogor', type: 'Kota' },
  { id: '3272', name: 'Kota Sukabumi', type: 'Kota' },
  { id: '3273', name: 'Kota Bandung', type: 'Kota' },
  { id: '3274', name: 'Kota Cirebon', type: 'Kota' },
  { id: '3275', name: 'Kota Bekasi', type: 'Kota' },
  { id: '3276', name: 'Kota Depok', type: 'Kota' },
  { id: '3277', name: 'Kota Cimahi', type: 'Kota' },
  { id: '3278', name: 'Kota Tasikmalaya', type: 'Kota' },
  { id: '3279', name: 'Kota Banjar', type: 'Kota' },
];

export const REGIONS: readonly RegionEntry[] = [...RAW_REGIONS].sort((a, b) =>
  a.name.localeCompare(b.name, 'id'),
);

export const REGION_NAMES = new Map<string, string>(REGIONS.map(r => [r.id, r.name]));
export const REGION_BY_NAME = new Map<string, string>(REGIONS.map(r => [r.name, r.id]));

export type RoleGuideEntry = {
  name: string;
  skills: readonly string[];
  task: string;
};

export const ROLE_GUIDE: readonly RoleGuideEntry[] = [
  { name: 'Staf administrasi', skills: ['excel', 'microsoft excel', 'google sheets', 'entri data', 'pengarsipan'], task: 'Susun berkas dan perbarui catatan administrasi.' },
  { name: 'Admin gudang', skills: ['excel', 'microsoft excel', 'inventaris', 'stok opname', 'pergudangan'], task: 'Cocokkan catatan stok dengan barang masuk dan keluar.' },
  { name: 'Staf layanan pelanggan', skills: ['komunikasi', 'layanan pelanggan', 'crm', 'penanganan keluhan'], task: 'Jawab pertanyaan pelanggan dan catat kasus yang perlu ditindaklanjuti.' },
  { name: 'Operator produksi', skills: ['pengemasan', 'mesin produksi', 'kontrol kualitas', 'keselamatan kerja'], task: 'Ikuti prosedur produksi dan catat hasil pemeriksaan.' },
  { name: 'Desainer grafis', skills: ['canva', 'figma', 'photoshop', 'illustrator', 'desain grafis'], task: 'Susun tata letak untuk katalog atau materi komunikasi.' },
  { name: 'Analis data', skills: ['sql', 'python', 'statistika', 'visualisasi data', 'power bi'], task: 'Rapikan data dan rangkum temuan dalam tabel atau grafik.' },
  { name: 'Staf penjualan', skills: ['komunikasi', 'negosiasi', 'penjualan', 'crm'], task: 'Jelaskan produk dan tindak lanjuti kebutuhan pelanggan.' },
];

export const rupiah = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

export function normalizeText(text: string): string {
  return text.trim().normalize('NFC').toLocaleLowerCase('id');
}

export function matchesKeyword(query: string, text: string): boolean {
  const trimmed = query.toLocaleLowerCase('id').trim();
  if (!trimmed) return true;
  const content = text.toLocaleLowerCase('id');
  return trimmed.split(/\s+/).every(word => content.includes(word));
}

export function parseSalaryBound(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return /^\d+$/.test(trimmed) && Number.isSafeInteger(Number(trimmed)) ? Number(trimmed) : NaN;
}

export function overlapsSalary(
  salary: readonly [number, number] | null,
  min: number | null,
  max: number | null,
  includeUnknown: boolean,
): boolean {
  return (
    (min === null && max === null) ||
    (salary ? (min === null || salary[1] >= min) && (max === null || salary[0] <= max) : includeUnknown)
  );
}

export type RoleRecommendation = RoleGuideEntry & {
  index: number;
  chosen: boolean;
  matches: string[];
};

export function recommendRoles({ roles, skills }: { roles: string[]; skills: string[] }): RoleRecommendation[] {
  const key = (skill: string) => normalizeText(skill).replace(/^microsoft excel$/, 'excel');
  const confirmed = new Map(skills.map(skill => [key(skill), skill]));
  return ROLE_GUIDE.map((role, index) => ({
    ...role,
    index,
    chosen: roles.some(value => normalizeText(value) === normalizeText(role.name)),
    matches: [...new Set(role.skills.map(key))].flatMap(skill => {
      const name = confirmed.get(skill);
      return name === undefined ? [] : [name];
    }),
  }))
    .filter(role => role.chosen || role.matches.length > 0)
    .sort((a, b) => Number(b.chosen) - Number(a.chosen) || b.matches.length - a.matches.length || a.index - b.index)
    .slice(0, 3);
}

export type JobSort =
  | 'recommended'
  | 'chance'
  | 'newest'
  | 'default'
  | 'title'
  | 'salary-desc'
  | 'salary-asc';

export const JOB_SORT_LABELS: Record<JobSort, string> = {
  recommended: 'Paling cocok',
  chance: 'Peluang diterima tertinggi',
  newest: 'Terbaru',
  default: 'Bawaan',
  title: 'Judul (A-Z)',
  'salary-desc': 'Gaji tertinggi',
  'salary-asc': 'Gaji terendah',
};

export const JOB_SORT_OPTIONS: readonly [JobSort, string][] = [
  ['recommended', JOB_SORT_LABELS.recommended],
  ['chance', JOB_SORT_LABELS.chance],
  ['newest', JOB_SORT_LABELS.newest],
  ['salary-desc', JOB_SORT_LABELS['salary-desc']],
  ['salary-asc', JOB_SORT_LABELS['salary-asc']],
  ['title', JOB_SORT_LABELS.title],
  ['default', JOB_SORT_LABELS.default],
];

export type JobUrlParams = {
  q?: string;
  lokasi?: string;
  pendidikan?: string;
  pengalaman?: string;
  perusahaan?: string;
  workMode?: string;
  employmentType?: string;
  gajiMin?: string;
  gajiMax?: string;
  tanpaGaji?: boolean | string;
  usia?: string;
  jenisKelamin?: string;
  urut?: string;
  tersimpan?: boolean | string;
  page?: number;
};

function isTruthyFlag(value: boolean | string | undefined): boolean {
  return value === true || value === '1' || value === 'true';
}

export function buildJobsUrl(params: JobUrlParams, detailId?: string): string {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.lokasi) search.set('lokasi', params.lokasi);
  if (params.pendidikan) search.set('pendidikan', params.pendidikan);
  if (params.pengalaman) search.set('pengalaman', params.pengalaman);
  if (params.perusahaan) search.set('perusahaan', params.perusahaan);
  if (params.workMode) search.set('workMode', params.workMode);
  if (params.employmentType) search.set('employmentType', params.employmentType);
  if (params.gajiMin) search.set('gajiMin', params.gajiMin);
  if (params.gajiMax) search.set('gajiMax', params.gajiMax);
  if (isTruthyFlag(params.tanpaGaji)) search.set('tanpaGaji', '1');
  if (params.usia) search.set('usia', params.usia);
  if (params.jenisKelamin) search.set('jenisKelamin', params.jenisKelamin);
  if (params.urut && params.urut !== 'default') search.set('urut', params.urut);
  if (isTruthyFlag(params.tersimpan)) search.set('tersimpan', '1');
  if (params.page && Number.isInteger(params.page) && params.page > 1) {
    search.set('page', String(params.page));
  }
  return `/lowongan${detailId ? `/${detailId}` : ''}${search.size ? `?${search}` : ''}`;
}

export type WorkerUrlParams = {
  wilayah?: string;
  indikator?: 'tpt' | 'employed' | string;
  tipe?: RegionType | '' | string;
  banding?: string;
};

export function buildWorkerUrl(params: WorkerUrlParams): string {
  const search = new URLSearchParams();
  const regionId = params.wilayah && REGION_NAMES.has(params.wilayah) ? params.wilayah : undefined;
  if (regionId) search.set('wilayah', regionId);
  if (params.indikator === 'employed') search.set('indikator', 'employed');
  if (params.tipe === 'Kabupaten' || params.tipe === 'Kota') search.set('tipe', params.tipe);
  if (params.banding && params.banding !== regionId && REGION_NAMES.has(params.banding)) {
    search.set('banding', params.banding);
  }
  return `/data-tenaga-kerja${search.size ? `?${search}` : ''}`;
}

export const ACCOUNT_TITLES = {
  masuk: 'Masuk',
  daftar: 'Daftar',
  onboarding: 'Profil kerja',
  dashboard: 'Dasbor',
  profil: 'Edit profil & CV',
  pengaturan: 'Pengaturan & Hub AI',
} as const;

export type AccountView = keyof typeof ACCOUNT_TITLES;
export const ACCOUNT_VIEWS: readonly AccountView[] = [
  'masuk',
  'daftar',
  'onboarding',
  'dashboard',
  'profil',
  'pengaturan',
];
export type PortalView = 'lowongan' | 'perusahaan' | 'data-tenaga-kerja';
export type WorkerIndicator = 'tpt' | 'employed';

export type HashRoute =
  | { kind: 'landing'; path: '/' }
  | {
      kind: 'portal';
      path: string;
      view: PortalView;
      detailId: string | undefined;
      query: string;
      placement: string;
      education: string;
      experience: string;
      company: string;
      workMode: string;
      employmentType: string;
      min: string;
      max: string;
      includeUnknown: boolean;
      usia?: string;
      jenisKelamin?: string;
      sort: JobSort;
      savedOnly: boolean;
      page: number;
      regionId: string | undefined;
      indicator: WorkerIndicator;
      regionType: RegionType | '';
      compareId: string | undefined;
    }
  | { kind: 'account'; path: string; accountView: AccountView }
  | { kind: 'subscription'; plan?: string; path: string }
  | { kind: 'team'; path: '/tim' }
  | { kind: 'not-found'; path: string };

const JOB_SORTS = new Set<string>([
  'recommended',
  'chance',
  'newest',
  'default',
  'title',
  'salary-desc',
  'salary-asc',
]);

export function readHashRoute(hash: string): HashRoute {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const queryIndex = raw.indexOf('?');
  const rawPath = queryIndex === -1 ? raw : raw.slice(0, queryIndex);
  const search = queryIndex === -1 ? undefined : raw.slice(queryIndex + 1);

  if (rawPath === '' || rawPath === '/') {
    return { kind: 'landing', path: '/' };
  }

  const path = rawPath + (search === undefined ? '' : `?${search}`);
  const portalMatch = /^\/(lowongan|perusahaan|data-tenaga-kerja)(?:\/([a-z0-9-]+))?\/?$/.exec(rawPath);
  if (portalMatch) {
    const view = portalMatch[1] as PortalView;
    const detailId = view === 'lowongan' || view === 'perusahaan' ? portalMatch[2] : undefined;
    const params = new URLSearchParams(search ?? '');
    const rawRegion = params.get('wilayah') ?? '';
    const regionId = REGION_NAMES.has(rawRegion) ? rawRegion : undefined;
    const rawCompare = params.get('banding') ?? '';
    const compareId = rawCompare && rawCompare !== regionId && REGION_NAMES.has(rawCompare) ? rawCompare : undefined;
    const rawType = params.get('tipe') ?? '';
    const regionType: RegionType | '' = rawType === 'Kabupaten' || rawType === 'Kota' ? rawType : '';
    const rawSort = params.get('urut') ?? '';
    const sort: JobSort = JOB_SORTS.has(rawSort) ? (rawSort as JobSort) : 'default';
    const rawPage = Number(params.get('page') ?? '');
    const page = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 1000 ? rawPage : 1;

    return {
      kind: 'portal',
      path,
      view,
      detailId,
      query: params.get('q')?.slice(0, 100) ?? '',
      placement: params.get('lokasi')?.slice(0, 64) ?? '',
      education: params.get('pendidikan')?.slice(0, 64) ?? '',
      experience: params.get('pengalaman')?.slice(0, 64) ?? '',
      company: params.get('perusahaan')?.slice(0, 64) ?? '',
      workMode: params.get('workMode')?.slice(0, 40) ?? '',
      employmentType: params.get('employmentType')?.slice(0, 40) ?? '',
      min: params.get('gajiMin')?.slice(0, 20) ?? '',
      max: params.get('gajiMax')?.slice(0, 20) ?? '',
      includeUnknown: params.get('tanpaGaji') === '1' || params.get('tanpaGaji') === 'true',
      usia: params.get('usia')?.slice(0, 8) ?? '',
      jenisKelamin: params.get('jenisKelamin')?.slice(0, 40) ?? '',
      sort,
      savedOnly: params.get('tersimpan') === '1' || params.get('tersimpan') === 'true',
      page,
      regionId,
      indicator: params.get('indikator') === 'employed' ? 'employed' : 'tpt',
      regionType,
      compareId,
    };
  }

  if (/^\/(langganan|subscription)\/?$/.test(rawPath)) {
    const params = new URLSearchParams(search ?? '');
    const rawPlan = params.get('paket')?.trim().slice(0, 40) ?? '';
    return {
      kind: 'subscription',
      plan: rawPlan || undefined,
      path,
    };
  }

  if (/^\/(tim|tentang-tim|pengembang)\/?$/.test(rawPath)) {
    return { kind: 'team', path: '/tim' };
  }

  const accountKey = /^\/([a-z-]+)\/?$/.exec(rawPath)?.[1];
  if (accountKey && Object.hasOwn(ACCOUNT_TITLES, accountKey)) {
    return {
      kind: 'account',
      path,
      accountView: accountKey as AccountView,
    };
  }

  return { kind: 'not-found', path };
}
