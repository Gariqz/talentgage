import { REGION_NAMES, normalizeText, type AccountView } from '../data/constants';

export type { AccountView };

export type Profile = {
  roles: string[];
  regions: string[];
  skills: string[];
  experience: string;
  education: string;
  salary: number | null;
};

export type Capabilities = {
  accounts: boolean;
  cv: boolean;
};

export type AccountUser = {
  email: string;
  verified: boolean;
  profile: Profile | null;
  savedJobs: string[];
};

export type Session = {
  user: null | AccountUser;
  csrf: string;
  capabilities?: Capabilities;
};

export type AccountStatus = {
  accountsEnabled: boolean;
  cvEnabled: boolean;
};

export type AccountAction =
  | 'status'
  | 'session'
  | 'register'
  | 'login'
  | 'verify'
  | 'forgot'
  | 'reset'
  | 'logout'
  | 'profile'
  | 'saved'
  | 'delete'
  | 'cv';

export const emptyProfile: Profile = {
  roles: [],
  regions: [],
  skills: [],
  experience: '',
  education: '',
  salary: null,
};

const chars = (text: string) => [...text].length;
const bytes = (value: string) => new TextEncoder().encode(value).length;

export function validPassword(password: string): boolean {
  return !!password.trim() && chars(password) >= 12 && bytes(password) <= 72 && !/\p{Cc}/u.test(password);
}

export function validLine(value: string): boolean {
  return !!value.trim() && chars(value) <= 64 && !/\p{Cc}/u.test(value);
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

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function list(value: unknown, cap: number): value is string[] {
  return Array.isArray(value) && value.length <= cap && value.every(item => typeof item === 'string' && validLine(item));
}

export function validProfile(value: unknown): value is Profile {
  return (
    record(value) &&
    list(value.roles, 5) &&
    list(value.regions, 5) &&
    value.regions.every(id => REGION_NAMES.has(id)) &&
    list(value.skills, 20) &&
    typeof value.experience === 'string' &&
    chars(value.experience) <= 64 &&
    typeof value.education === 'string' &&
    chars(value.education) <= 64 &&
    (value.salary === null ||
      (typeof value.salary === 'number' &&
        Number.isSafeInteger(value.salary) &&
        value.salary >= 0 &&
        value.salary <= 1_000_000_000))
  );
}

function isCapabilities(value: unknown): value is Capabilities {
  return (
    record(value) &&
    typeof value.accounts === 'boolean' &&
    typeof value.cv === 'boolean'
  );
}

export function isStatus(value: unknown): value is AccountStatus {
  return (
    record(value) &&
    typeof value.accountsEnabled === 'boolean' &&
    typeof value.cvEnabled === 'boolean'
  );
}

export function isSession(value: unknown): value is Session {
  if (
    !record(value) ||
    typeof value.csrf !== 'string' ||
    !/^[\x21-\x7e]{1,512}$/.test(value.csrf)
  ) {
    return false;
  }
  if (value.capabilities !== undefined && !isCapabilities(value.capabilities)) {
    return false;
  }
  if (value.user === null) return true;
  return (
    record(value.user) &&
    typeof value.user.email === 'string' &&
    value.user.email.length <= 254 &&
    typeof value.user.verified === 'boolean' &&
    (value.user.profile === null || validProfile(value.user.profile)) &&
    Array.isArray(value.user.savedJobs) &&
    value.user.savedJobs.length <= 200 &&
    value.user.savedJobs.every(id => typeof id === 'string' && id.length > 0 && id.length <= 128 && !/\p{Cc}/u.test(id))
  );
}

function normalizeSessionPayload(data: unknown): unknown {
  if (record(data) && record(data.user) && data.user.savedJobs === undefined) {
    return { ...data, user: { ...data.user, savedJobs: [] } };
  }
  return data;
}

export async function fetchAccountStatus(signal?: AbortSignal): Promise<AccountStatus> {
  const fallback = 'Status fitur akun tidak dapat dimuat. Coba lagi.';
  const response = await fetch('/account/status', {
    mode: 'same-origin',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal,
  }).catch(() => {
    throw new Error(fallback);
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(record(data) && typeof data.message === 'string' && data.message.trim() ? data.message.slice(0, 300) : fallback);
  }
  if (!isStatus(data)) throw new Error(fallback);
  return data;
}

export async function fetchAccountSession(signal?: AbortSignal): Promise<Session> {
  const fallback = 'Sesi akun tidak dapat dimuat. Coba lagi.';
  const response = await fetch('/account/session', {
    mode: 'same-origin',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal,
  }).catch(() => {
    throw new Error(fallback);
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(record(data) && typeof data.message === 'string' && data.message.trim() ? data.message.slice(0, 300) : fallback);
  }
  const normalized = normalizeSessionPayload(data);
  if (!isSession(normalized)) throw new Error(fallback);
  return normalized;
}

export async function postAccountAction(
  action: Exclude<AccountAction, 'session' | 'status'>,
  body: object,
  csrf: string,
  signal?: AbortSignal,
): Promise<Session> {
  const fallback = 'Permintaan akun gagal. Coba lagi.';
  const payload = JSON.stringify(body);
  if (bytes(payload) > 4096) {
    throw new Error('Isian terlalu panjang. Ringkas isian lalu coba lagi.');
  }
  const response = await fetch(`/account/${action}`, {
    method: 'POST',
    mode: 'same-origin',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'X-TalentGage-CSRF': csrf,
      'X-TalentGage-Request': '1',
    },
    body: payload,
  }).catch(() => {
    throw new Error(fallback);
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(record(data) && typeof data.message === 'string' && data.message.trim() ? data.message.slice(0, 300) : fallback);
  }
  const normalized = normalizeSessionPayload(data);
  if (!isSession(normalized)) {
    throw new Error('Sesi akun tidak dapat diperbarui. Muat ulang halaman.');
  }
  return normalized;
}
