import { getClientId } from '../analytics/tracker';
import { normalizeText, type AccountView } from '../data/constants';

export type { AccountView };

export type FullProfile = {
  roles: string[];
  regions: string[];
  skills: string[];
  experience: string;
  experienceYears: number | null;
  education: string;
  educationStatus: string;
  institution: string;
  major: string;
  semesterOrGradYear: string;
  gpa: string;
  workModes: string[];
  employmentTypes: string[];
  certifications: string[];
  portfolioUrl: string;
  bio: string;
  salary: number | null;
  age: number | null;
  gender: string;
  domicileRegion: string;
  phone: string;
  cvText: string;
};

export type AiConnectionSummary = {
  provider: string;
  baseUrl: string;
  model: string;
  keyHint: string;
  connected: boolean;
  authMode: string;
};

export type AiPreset = {
  id: string;
  label: string;
  baseUrl: string;
  defaultModel: string;
  models: string[];
  requiresKey: boolean;
  docsUrl: string;
  helpText: string;
};

export type AiConfigResponse = {
  connection: AiConnectionSummary | null;
  presets: AiPreset[];
  envConfigured?: boolean;
  openrouterOAuth?: boolean;
  aiConfigured?: boolean;
};

export type AiTestResponse = {
  ok: boolean;
  provider: string;
  model: string;
  reply: string;
  latencyMs?: number;
};

export type AiCvResponse = {
  profile: FullProfile;
  summary: string;
  extractedSkills: string[];
  provider: string;
  model: string;
};

export type SubscriptionPlanId = 'free' | 'pro_karier' | 'pro_max';

export type SubscriptionSummary = {
  planId: SubscriptionPlanId;
  planName: string;
  billingCycle: 'monthly' | 'yearly';
  status: 'active' | 'cancelled';
  isPro: boolean;
  startedAt: string | null;
  expiresAt: string | null;
};

export const DEFAULT_FREE_SUBSCRIPTION: SubscriptionSummary = {
  planId: 'free',
  planName: 'Gratis',
  billingCycle: 'monthly',
  status: 'active',
  isPro: false,
  startedAt: null,
  expiresAt: null,
};

export type Capabilities = {
  accounts: boolean;
  openrouterOAuth: boolean;
  openaiOAuth: boolean;
  aiConfigured: boolean;
};

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  verified: boolean;
  profile: FullProfile | null;
  savedJobs: string[];
  aiConnection: AiConnectionSummary | null;
  subscription: SubscriptionSummary;
};

export type Session = {
  user: AuthUser | null;
  csrf: string;
  capabilities: Capabilities;
};

export const emptyProfile: FullProfile = {
  roles: [],
  regions: [],
  skills: [],
  experience: '',
  experienceYears: null,
  education: '',
  educationStatus: '',
  institution: '',
  major: '',
  semesterOrGradYear: '',
  gpa: '',
  workModes: [],
  employmentTypes: [],
  certifications: [],
  portfolioUrl: '',
  bio: '',
  salary: null,
  age: null,
  gender: '',
  domicileRegion: '',
  phone: '',
  cvText: '',
};

const chars = (text: string) => [...text].length;
const bytes = (value: string) => new TextEncoder().encode(value).length;

export const PASSWORD_MIN_BYTES = 8;
export const PASSWORD_MAX_BYTES = 72;
export const PASSWORD_ERROR_MESSAGE =
  'Kata sandi harus terdiri dari 8 hingga 72 karakter.';

export function validPassword(password: string): boolean {
  return (
    !!password.trim() &&
    bytes(password) >= PASSWORD_MIN_BYTES &&
    bytes(password) <= PASSWORD_MAX_BYTES &&
    !/\p{Cc}/u.test(password)
  );
}

export function passwordValidationError(password: string): string {
  return validPassword(password) ? '' : PASSWORD_ERROR_MESSAGE;
}

export function validLine(value: string): boolean {
  return !!value.trim() && chars(value) <= 120 && !/\p{Cc}/u.test(value);
}

export function uniqueLines(values: string[]): string[] {
  const seen = new Set<string>();
  return values
    .map(value => value.trim())
    .filter(value => {
      const key = normalizeText(value);
      if (!validLine(value) || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return uniqueLines(value.filter((item): item is string => typeof item === 'string'));
}

function asNullableInteger(value: unknown, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  if (rounded < 0 || rounded > max) return null;
  return rounded;
}

export function normalizeProfile(raw: unknown): FullProfile {
  if (!isRecord(raw)) {
    return {
      ...emptyProfile,
      roles: [],
      regions: [],
      skills: [],
      workModes: [],
      employmentTypes: [],
      certifications: [],
    };
  }

  const age = asNullableInteger(raw.age, 100);

  return {
    roles: asStringList(raw.roles),
    regions: asStringList(raw.regions),
    skills: asStringList(raw.skills),
    experience: asString(raw.experience),
    experienceYears: asNullableInteger(raw.experienceYears, 60),
    education: asString(raw.education),
    educationStatus: asString(raw.educationStatus),
    institution: asString(raw.institution),
    major: asString(raw.major),
    semesterOrGradYear: asString(raw.semesterOrGradYear),
    gpa: asString(raw.gpa),
    workModes: asStringList(raw.workModes),
    employmentTypes: asStringList(raw.employmentTypes),
    certifications: asStringList(raw.certifications),
    portfolioUrl: asString(raw.portfolioUrl),
    bio: typeof raw.bio === 'string' ? raw.bio.trim() : '',
    salary: asNullableInteger(raw.salary, 1_000_000_000),
    age: age !== null && age >= 15 ? age : null,
    gender: asString(raw.gender),
    domicileRegion: asString(raw.domicileRegion),
    phone: asString(raw.phone),
    cvText: typeof raw.cvText === 'string' ? raw.cvText.trim() : '',
  };
}

function normalizeCapabilities(raw: unknown): Capabilities {
  if (!isRecord(raw)) {
    return {
      accounts: true,
      openrouterOAuth: false,
      openaiOAuth: false,
      aiConfigured: false,
    };
  }
  return {
    accounts: typeof raw.accounts === 'boolean' ? raw.accounts : true,
    openrouterOAuth: typeof raw.openrouterOAuth === 'boolean' ? raw.openrouterOAuth : false,
    openaiOAuth: typeof raw.openaiOAuth === 'boolean' ? raw.openaiOAuth : false,
    aiConfigured: typeof raw.aiConfigured === 'boolean' ? raw.aiConfigured : false,
  };
}

export function normalizeSubscription(raw: unknown): SubscriptionSummary {
  if (!isRecord(raw)) {
    return { ...DEFAULT_FREE_SUBSCRIPTION };
  }

  const rawPlanId = asString(raw.planId);
  const planId: SubscriptionPlanId =
    rawPlanId === 'pro_karier' || rawPlanId === 'pro_max' ? rawPlanId : 'free';
  const defaultName =
    planId === 'pro_karier' ? 'Pro Karier' : planId === 'pro_max' ? 'Pro Max' : 'Gratis';
  const planName = asString(raw.planName) || defaultName;
  const billingCycle = raw.billingCycle === 'yearly' ? 'yearly' : 'monthly';
  const status = raw.status === 'cancelled' ? 'cancelled' : 'active';
  const isPro = typeof raw.isPro === 'boolean' ? raw.isPro : planId !== 'free';
  const startedAt = asString(raw.startedAt) || null;
  const expiresAt = asString(raw.expiresAt) || null;

  return {
    planId,
    planName,
    billingCycle,
    status,
    isPro,
    startedAt,
    expiresAt,
  };
}

function normalizeSession(raw: unknown, fallbackError: string): Session {
  if (!isRecord(raw) || typeof raw.csrf !== 'string' || !raw.csrf.trim()) {
    throw new Error(fallbackError);
  }

  let user: AuthUser | null = null;
  if (raw.user !== null && raw.user !== undefined) {
    const rawUser = raw.user;
    if (!isRecord(rawUser) || typeof rawUser.email !== 'string') {
      throw new Error(fallbackError);
    }
    user = {
      id: typeof rawUser.id === 'string' ? rawUser.id : '',
      email: rawUser.email,
      name: typeof rawUser.name === 'string' ? rawUser.name : '',
      verified: typeof rawUser.verified === 'boolean' ? rawUser.verified : true,
      profile: rawUser.profile ? normalizeProfile(rawUser.profile) : null,
      savedJobs: Array.isArray(rawUser.savedJobs)
        ? rawUser.savedJobs.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        : [],
      aiConnection: isRecord(rawUser.aiConnection)
        ? (rawUser.aiConnection as AiConnectionSummary)
        : null,
      subscription: normalizeSubscription(rawUser.subscription),
    };
  }

  return {
    user,
    csrf: raw.csrf,
    capabilities: normalizeCapabilities(raw.capabilities),
  };
}

function extractApiError(data: unknown, fallback: string): string {
  if (isRecord(data) && typeof data.message === 'string' && data.message.trim()) {
    return data.message.trim().slice(0, 300);
  }
  return fallback;
}

function buildHeaders(csrf?: string, hasBody = false): Record<string, string> {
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

async function requestSession(
  url: string,
  method: 'GET' | 'POST',
  fallbackError: string,
  options?: { csrf?: string; body?: unknown; signal?: AbortSignal },
): Promise<Session> {
  const hasBody = method === 'POST';
  const response = await fetch(url, {
    method,
    mode: 'same-origin',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal: options?.signal,
    headers: buildHeaders(options?.csrf, hasBody),
    body: hasBody ? JSON.stringify(options?.body ?? {}) : undefined,
  }).catch(() => {
    throw new Error(fallbackError);
  });

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(extractApiError(data, fallbackError));
  }
  return normalizeSession(data, fallbackError);
}

async function requestJson<T>(
  url: string,
  method: 'GET' | 'POST' | 'DELETE',
  fallbackError: string,
  options?: { csrf?: string; body?: unknown; signal?: AbortSignal },
): Promise<T> {
  const hasBody = method === 'POST';
  const response = await fetch(url, {
    method,
    mode: 'same-origin',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal: options?.signal,
    headers: buildHeaders(options?.csrf, hasBody),
    body: hasBody ? JSON.stringify(options?.body ?? {}) : undefined,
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

export async function fetchSession(signal?: AbortSignal): Promise<Session> {
  return requestSession('/api/auth/session', 'GET', 'Sesi akun tidak dapat dimuat. Silakan coba lagi.', {
    signal,
  });
}

export async function registerAccount(
  body: { email: string; password: string; name?: string },
  csrf: string,
  signal?: AbortSignal,
): Promise<Session> {
  return requestSession('/api/auth/register', 'POST', 'Pendaftaran akun belum berhasil. Silakan coba lagi.', {
    csrf,
    body,
    signal,
  });
}

export async function loginAccount(
  body: { email: string; password: string },
  csrf: string,
  signal?: AbortSignal,
): Promise<Session> {
  return requestSession('/api/auth/login', 'POST', 'Masuk ke akun belum berhasil. Periksa email dan kata sandi Anda.', {
    csrf,
    body,
    signal,
  });
}

export async function logoutAccount(csrf: string, signal?: AbortSignal): Promise<Session> {
  return requestSession('/api/auth/logout', 'POST', 'Gagal keluar dari sesi akun. Silakan coba lagi.', {
    csrf,
    body: {},
    signal,
  });
}

export async function deleteAccount(
  password: string,
  csrf: string,
  signal?: AbortSignal,
): Promise<Session> {
  return requestSession('/api/auth/delete', 'POST', 'Akun belum dapat dihapus saat ini. Silakan coba lagi.', {
    csrf,
    body: { password },
    signal,
  });
}

export async function saveProfile(
  profile: FullProfile,
  csrf: string,
  signal?: AbortSignal,
): Promise<Session> {
  return requestSession('/api/profile', 'POST', 'Profil belum dapat disimpan. Periksa kembali isian Anda.', {
    csrf,
    body: normalizeProfile(profile),
    signal,
  });
}

export async function toggleSavedJob(
  jobId: string,
  csrf: string,
  signal?: AbortSignal,
): Promise<Session> {
  return requestSession('/api/saved', 'POST', 'Gagal memperbarui lowongan tersimpan. Silakan coba lagi.', {
    csrf,
    body: { jobId },
    signal,
  });
}

export async function fetchAiConfig(signal?: AbortSignal): Promise<AiConfigResponse> {
  return requestJson<AiConfigResponse>(
    '/api/ai/config',
    'GET',
    'Pengaturan AI belum dapat dimuat. Silakan coba lagi.',
    { signal },
  );
}

export async function saveAiConfig(
  body: {
    provider: string;
    baseUrl: string;
    apiKey?: string;
    model: string;
    authMode?: string;
  },
  csrf: string,
  signal?: AbortSignal,
): Promise<{ connection: AiConnectionSummary }> {
  return requestJson<{ connection: AiConnectionSummary }>(
    '/api/ai/config',
    'POST',
    'Pengaturan koneksi AI belum dapat disimpan. Periksa isian Anda lalu coba lagi.',
    { csrf, body, signal },
  );
}

export async function deleteAiConfig(
  csrf: string,
  signal?: AbortSignal,
): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>(
    '/api/ai/config',
    'DELETE',
    'Koneksi AI belum dapat dihapus. Silakan coba lagi.',
    { csrf, signal },
  );
}

export async function testAiConnection(
  body: {
    provider?: string;
    baseUrl?: string;
    apiKey?: string;
    model?: string;
  },
  csrf: string,
  signal?: AbortSignal,
): Promise<AiTestResponse> {
  return requestJson<AiTestResponse>(
    '/api/ai/test',
    'POST',
    'Uji koneksi AI belum berhasil. Periksa alamat layanan, model, atau kunci API Anda.',
    { csrf, body, signal },
  );
}

export async function startOpenRouterOAuth(
  callbackUrl: string,
  signal?: AbortSignal,
): Promise<{ authUrl: string }> {
  return requestJson<{ authUrl: string }>(
    `/api/ai/openrouter/start?callbackUrl=${encodeURIComponent(callbackUrl)}`,
    'GET',
    'Tautan masuk OpenRouter belum dapat disiapkan. Silakan coba lagi.',
    { signal },
  );
}

export async function exchangeOpenRouterCode(
  code: string,
  csrf: string,
  signal?: AbortSignal,
): Promise<{ connection: AiConnectionSummary }> {
  return requestJson<{ connection: AiConnectionSummary }>(
    '/api/ai/openrouter/exchange',
    'POST',
    'Otorisasi OpenRouter belum dapat diselesaikan. Silakan coba hubungkan ulang.',
    { csrf, body: { code }, signal },
  );
}

export async function extractCvWithAi(
  text: string,
  csrf: string,
  signal?: AbortSignal,
): Promise<AiCvResponse> {
  const data = await requestJson<AiCvResponse>(
    '/api/ai/cv',
    'POST',
    'Ekstraksi CV belum berhasil. Pastikan koneksi AI aktif lalu coba lagi.',
    { csrf, body: { text }, signal },
  );
  return {
    ...data,
    profile: normalizeProfile(data.profile),
  };
}
