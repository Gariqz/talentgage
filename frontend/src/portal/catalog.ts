import { getClientId } from '../analytics/tracker';

export type CompanySocials = {
  linkedin: string | null;
  instagram: string | null;
  tiktok: string | null;
  x: string | null;
  youtube: string | null;
};

export type EnrichedCompany = {
  id: string;
  name: string;
  city: string;
  regionId: string;
  sector: string;
  description: string;
  logoUrl: string;
  websiteUrl: string;
  careerUrl: string;
  socials: CompanySocials;
  jobCount: number;
  address: string;
  email: string;
  phone: string;
  companySize: string;
  industry: string;
  applicantTotal: number;
  totalQuota: number;
  estimatedAcceptanceRate: number;
  acceptanceChance: number;
  competitionLevel: string;
  trends?: TrendsData;
};

export type EnrichedJob = {
  id: string;
  title: string;
  companyId: string;
  companyName: string;
  companyLogoUrl: string;
  companySector: string;
  city: string;
  regionId: string;
  education: string;
  experience: string;
  workMode: string;
  employmentType: string;
  salary: [number, number] | null;
  description: string;
  task: string;
  skillsRequired: string[];
  majorsPreferred: string[];
  applyUrl: string;
  source: string;
  postedAt: string;
  updatedAt: string;
  expiresAt: string | null;
  freshnessLabel: string;
  fitScore: number;
  acceptanceChance: number;
  competitionLevel: string;
  applicantTotal: number;
  estimatedAcceptanceRate: number;
};

export type TrendPoint = {
  label: string;
  applicants: number;
  acceptedEstimate: number;
};

export type TrendsData = {
  daily: TrendPoint[];
  weekly: TrendPoint[];
  monthly: TrendPoint[];
};

export type MatchBreakdown = {
  overall: number;
  skillScore: number;
  educationScore: number;
  experienceScore: number;
  locationScore: number;
  salaryScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  majorMatch: boolean;
  reasons: string[];
};

export type JobDetailResponse = {
  job: EnrichedJob;
  company: EnrichedCompany;
  trends: TrendsData;
  matchBreakdown: MatchBreakdown;
};

export type JobsQueryParams = {
  q?: string;
  regionId?: string;
  education?: string;
  educationMode?: string;
  experience?: string;
  workMode?: string;
  employmentType?: string;
  sector?: string;
  companyId?: string;
  source?: string;
  salaryMin?: number;
  salaryMax?: number;
  age?: number | string;
  gender?: string;
  sort?: string;
  page?: number;
  limit?: number;
};

export type JobsListResponse = {
  jobs: EnrichedJob[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  syncedAt: string | null;
  sources: string[];
};

export type CompaniesResponse = {
  companies: EnrichedCompany[];
  total: number;
};

export type CompanyDetailResponse = {
  company: EnrichedCompany;
  jobs: EnrichedJob[];
  atsPlatforms: string[];
  trends: TrendsData;
};

export type SyncRunRecord = {
  id: number;
  startedAt: string;
  finishedAt: string | null;
  status: string;
  totalJobs: number;
  totalCompanies: number;
  sources: string[];
  note: string;
};

export type SyncStatusResponse = {
  running: boolean;
  lastRun: SyncRunRecord | null;
  totalJobs: number;
  totalCompanies: number;
};

export type AiMatchResponse = {
  summary: string;
  strengths: string[];
  gaps: string[];
  actionItems: string[];
  coverLetterDraft: string | null;
  provider: string;
  model: string;
};

// Legacy static catalog types and fallback loader.
export type CompanyRecord = {
  id: string;
  name: string;
  city: string;
  regionId: string;
  sector: string;
  description: string;
};

export type JobRecord = {
  id: string;
  title: string;
  company: string;
  city: string;
  regionId: string;
  education: string;
  experience: string;
  salary: readonly [number, number] | null;
  description: string;
  task: string;
};

export type PortalCatalog = {
  status: string;
  sourceNote: string;
  companies: CompanyRecord[];
  jobs: JobRecord[];
};

const CATALOG_URL = '/data/portal-catalog.json';
const MAX_CATALOG_BYTES = 2_000_000;

let cached: PortalCatalog | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length <= maxLength && !!value.trim();
}

function isValidSlug(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9-]+$/.test(value) && value.length <= 128;
}

function isValidSalary(value: unknown): value is readonly [number, number] | null {
  if (value === null) return true;
  if (!Array.isArray(value) || value.length !== 2) return false;
  const [min, max] = value;
  return (
    typeof min === 'number' &&
    typeof max === 'number' &&
    Number.isSafeInteger(min) &&
    Number.isSafeInteger(max) &&
    min >= 0 &&
    min <= max
  );
}

function isCompanyRecord(value: unknown): value is CompanyRecord {
  return (
    isRecord(value) &&
    isValidSlug(value.id) &&
    isNonEmptyString(value.name, 160) &&
    isNonEmptyString(value.city, 120) &&
    isNonEmptyString(value.regionId, 16) &&
    isNonEmptyString(value.sector, 120) &&
    isNonEmptyString(value.description, 1000)
  );
}

function isJobRecord(value: unknown, companyIds: Set<string>): value is JobRecord {
  return (
    isRecord(value) &&
    isValidSlug(value.id) &&
    isNonEmptyString(value.title, 160) &&
    typeof value.company === 'string' &&
    companyIds.has(value.company) &&
    isNonEmptyString(value.city, 120) &&
    isNonEmptyString(value.regionId, 16) &&
    isNonEmptyString(value.education, 64) &&
    isNonEmptyString(value.experience, 64) &&
    isValidSalary(value.salary) &&
    isNonEmptyString(value.description, 1500) &&
    isNonEmptyString(value.task, 1500)
  );
}

function parseCatalog(data: unknown): PortalCatalog {
  if (
    !isRecord(data) ||
    !isNonEmptyString(data.status, 64) ||
    !isNonEmptyString(data.sourceNote, 500) ||
    !Array.isArray(data.companies) ||
    data.companies.length === 0 ||
    data.companies.length > 500 ||
    !Array.isArray(data.jobs) ||
    data.jobs.length === 0 ||
    data.jobs.length > 2000
  ) {
    throw new Error('Data katalog portal tidak sesuai.');
  }

  const companyIds = new Set<string>();
  for (const item of data.companies) {
    if (!isCompanyRecord(item) || companyIds.has(item.id)) {
      throw new Error('Data perusahaan pada katalog tidak sesuai.');
    }
    companyIds.add(item.id);
  }

  const jobIds = new Set<string>();
  for (const item of data.jobs) {
    if (!isJobRecord(item, companyIds) || jobIds.has(item.id)) {
      throw new Error('Data lowongan pada katalog tidak sesuai.');
    }
    jobIds.add(item.id);
  }

  return data as PortalCatalog;
}

export function clearCatalogCache(): void {
  cached = null;
}

export async function loadPortalCatalog(signal?: AbortSignal): Promise<PortalCatalog> {
  if (cached) return cached;

  const response = await fetch(CATALOG_URL, { mode: 'same-origin', signal }).catch(() => {
    throw new Error('Katalog lowongan tidak dapat dimuat. Coba muat ulang halaman.');
  });

  if (!response.ok || Number(response.headers.get('content-length')) > MAX_CATALOG_BYTES) {
    throw new Error('Katalog lowongan tidak dapat dimuat. Coba muat ulang halaman.');
  }

  const data: unknown = await response.json().catch(() => {
    throw new Error('Data katalog lowongan tidak dapat dibaca.');
  });

  if (signal?.aborted) {
    throw new Error('Permintaan katalog dibatalkan.');
  }

  const catalog = parseCatalog(data);
  cached = catalog;
  return catalog;
}

function extractApiError(data: unknown, fallback: string): string {
  if (isRecord(data) && typeof data.message === 'string' && data.message.trim()) {
    return data.message.trim().slice(0, 300);
  }
  return fallback;
}

function apiHeaders(csrf?: string, hasBody = false): Record<string, string> {
  const headers: Record<string, string> = {
    'X-TalentGage-Client': getClientId(),
    'X-TalentGage-Request': '1',
  };
  if (hasBody) {
    headers['Content-Type'] = 'application/json';
  }
  if (csrf && csrf.trim()) {
    headers['X-CSRF-Token'] = csrf.trim();
  }
  return headers;
}

async function requestJson<T>(
  url: string,
  options: RequestInit,
  fallbackError: string,
): Promise<T> {
  const response = await fetch(url, {
    mode: 'same-origin',
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
  }).catch(() => {
    throw new Error(fallbackError);
  });

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(extractApiError(data, fallbackError));
  }
  if (!isRecord(data)) {
    throw new Error(fallbackError);
  }
  return data as T;
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalizeTrendPoints(raw: unknown): TrendPoint[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .map(point => ({
      label: asText(point.label),
      applicants: Math.max(0, Math.round(asNumber(point.applicants))),
      acceptedEstimate: Math.max(0, Math.round(asNumber(point.acceptedEstimate))),
    }));
}

function normalizeTrendsData(raw: unknown): TrendsData {
  if (!isRecord(raw)) {
    return { daily: [], weekly: [], monthly: [] };
  }
  return {
    daily: normalizeTrendPoints(raw.daily),
    weekly: normalizeTrendPoints(raw.weekly),
    monthly: normalizeTrendPoints(raw.monthly),
  };
}

function normalizeCompanySocials(raw: unknown): CompanySocials {
  if (!isRecord(raw)) {
    return { linkedin: null, instagram: null, tiktok: null, x: null, youtube: null };
  }
  const optStr = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  return {
    linkedin: optStr(raw.linkedin),
    instagram: optStr(raw.instagram),
    tiktok: optStr(raw.tiktok),
    x: optStr(raw.x),
    youtube: optStr(raw.youtube),
  };
}

export function normalizeEnrichedCompany(raw: unknown): EnrichedCompany {
  const rec = isRecord(raw) ? raw : {};
  const trends = isRecord(rec.trends) ? normalizeTrendsData(rec.trends) : undefined;
  return {
    id: asText(rec.id),
    name: asText(rec.name),
    city: asText(rec.city),
    regionId: asText(rec.regionId),
    sector: asText(rec.sector),
    description: asText(rec.description),
    logoUrl: asText(rec.logoUrl),
    websiteUrl: asText(rec.websiteUrl),
    careerUrl: asText(rec.careerUrl),
    socials: normalizeCompanySocials(rec.socials),
    jobCount: Math.max(0, Math.round(asNumber(rec.jobCount))),
    address: asText(rec.address),
    email: asText(rec.email),
    phone: asText(rec.phone),
    companySize: asText(rec.companySize),
    industry: asText(rec.industry),
    applicantTotal: Math.max(0, Math.round(asNumber(rec.applicantTotal))),
    totalQuota: Math.max(0, Math.round(asNumber(rec.totalQuota))),
    estimatedAcceptanceRate: Math.max(0, asNumber(rec.estimatedAcceptanceRate)),
    acceptanceChance: Math.max(0, Math.min(100, Math.round(asNumber(rec.acceptanceChance)))),
    competitionLevel: asText(rec.competitionLevel),
    ...(trends ? { trends } : {}),
  };
}

export async function fetchJobs(
  params: JobsQueryParams = {},
  signal?: AbortSignal,
): Promise<JobsListResponse> {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.regionId) search.set('regionId', params.regionId);
  if (params.education) search.set('education', params.education);
  if (params.educationMode) search.set('educationMode', params.educationMode);
  if (params.experience) search.set('experience', params.experience);
  if (params.workMode) search.set('workMode', params.workMode);
  if (params.employmentType) search.set('employmentType', params.employmentType);
  if (params.sector) search.set('sector', params.sector);
  if (params.companyId) search.set('companyId', params.companyId);
  if (params.source) search.set('source', params.source);
  if (params.salaryMin !== undefined && Number.isFinite(params.salaryMin)) {
    search.set('salaryMin', String(Math.max(0, Math.floor(params.salaryMin))));
  }
  if (params.salaryMax !== undefined && Number.isFinite(params.salaryMax)) {
    search.set('salaryMax', String(Math.max(0, Math.floor(params.salaryMax))));
  }
  if (params.age !== undefined && params.age !== '') {
    const parsedAge = typeof params.age === 'number' ? params.age : Number(String(params.age).trim());
    if (Number.isFinite(parsedAge) && parsedAge >= 15 && parsedAge <= 100) {
      search.set('age', String(Math.floor(parsedAge)));
    }
  }
  if (params.gender && params.gender.trim()) {
    search.set('gender', params.gender.trim());
  }
  if (params.sort) search.set('sort', params.sort);
  if (params.page !== undefined && Number.isInteger(params.page) && params.page >= 1) {
    search.set('page', String(params.page));
  }
  if (params.limit !== undefined && Number.isInteger(params.limit) && params.limit >= 1) {
    search.set('limit', String(params.limit));
  }

  const query = search.toString();
  const url = `/api/jobs${query ? `?${query}` : ''}`;
  return requestJson<JobsListResponse>(
    url,
    { method: 'GET', signal, headers: apiHeaders() },
    'Daftar lowongan belum dapat dimuat. Silakan coba lagi.',
  );
}

export async function fetchJobDetail(
  id: string,
  signal?: AbortSignal,
): Promise<JobDetailResponse> {
  const data = await requestJson<JobDetailResponse>(
    `/api/jobs/${encodeURIComponent(id)}`,
    { method: 'GET', signal, headers: apiHeaders() },
    'Detail lowongan belum dapat dimuat. Silakan coba lagi.',
  );
  return {
    ...data,
    company: normalizeEnrichedCompany(data.company),
    trends: normalizeTrendsData(data.trends),
  };
}

export async function fetchCompanies(
  params?: { q?: string; sector?: string; city?: string },
  signal?: AbortSignal,
): Promise<CompaniesResponse> {
  const search = new URLSearchParams();
  if (params?.q) search.set('q', params.q);
  if (params?.sector) search.set('sector', params.sector);
  if (params?.city) search.set('city', params.city);
  const query = search.toString();
  const url = `/api/companies${query ? `?${query}` : ''}`;
  const data = await requestJson<CompaniesResponse>(
    url,
    { method: 'GET', signal, headers: apiHeaders() },
    'Daftar perusahaan belum dapat dimuat. Silakan coba lagi.',
  );
  const companies = Array.isArray(data.companies)
    ? data.companies.map(normalizeEnrichedCompany)
    : [];
  return {
    companies,
    total: typeof data.total === 'number' ? data.total : companies.length,
  };
}

export async function fetchCompanyDetail(
  id: string,
  signal?: AbortSignal,
): Promise<CompanyDetailResponse> {
  const data = await requestJson<CompanyDetailResponse>(
    `/api/companies/${encodeURIComponent(id)}`,
    { method: 'GET', signal, headers: apiHeaders() },
    'Detail perusahaan belum dapat dimuat. Silakan coba lagi.',
  );
  return {
    company: normalizeEnrichedCompany(data.company),
    jobs: Array.isArray(data.jobs) ? data.jobs : [],
    atsPlatforms: Array.isArray(data.atsPlatforms) ? data.atsPlatforms : [],
    trends: normalizeTrendsData(data.trends),
  };
}

export async function fetchSyncStatus(signal?: AbortSignal): Promise<SyncStatusResponse> {
  return requestJson<SyncStatusResponse>(
    '/api/sync/status',
    { method: 'GET', signal, headers: apiHeaders() },
    'Status pembaruan lowongan belum dapat diperiksa.',
  );
}

export async function triggerJobSync(
  csrf: string,
  signal?: AbortSignal,
): Promise<SyncStatusResponse> {
  return requestJson<SyncStatusResponse>(
    '/api/sync',
    {
      method: 'POST',
      signal,
      headers: apiHeaders(csrf, true),
      body: '{}',
    },
    'Pembaruan lowongan belum dapat dijalankan. Silakan coba lagi.',
  );
}

export async function requestAiJobMatch(
  jobId: string,
  csrf: string,
  signal?: AbortSignal,
): Promise<AiMatchResponse> {
  return requestJson<AiMatchResponse>(
    '/api/ai/match',
    {
      method: 'POST',
      signal,
      headers: apiHeaders(csrf, true),
      body: JSON.stringify({ jobId }),
    },
    'Analisis kecocokan AI belum dapat dibuat. Periksa koneksi AI Anda lalu coba lagi.',
  );
}
