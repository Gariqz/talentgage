import type { EnrichedJob } from '../portal/catalog';

const CLIENT_ID_KEY = 'tg_client_id';
const CLIENT_ID_PATTERN = /^[A-Za-z0-9_:-]{4,128}$/;

let memoryClientId: string | null = null;

function createRandomClientId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      const id = `tg_${crypto.randomUUID()}`;
      if (CLIENT_ID_PATTERN.test(id)) {
        return id;
      }
    }
  } catch {
    // Fallback below when Web Crypto is unavailable.
  }
  const randomPart = Math.random().toString(36).slice(2, 12);
  const timePart = Date.now().toString(36);
  return `tg_${timePart}_${randomPart}`;
}

export function getClientId(): string {
  if (memoryClientId && CLIENT_ID_PATTERN.test(memoryClientId)) {
    return memoryClientId;
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const stored = window.localStorage.getItem(CLIENT_ID_KEY)?.trim() ?? '';
      if (stored && CLIENT_ID_PATTERN.test(stored)) {
        memoryClientId = stored;
        return stored;
      }
      const generated = createRandomClientId();
      window.localStorage.setItem(CLIENT_ID_KEY, generated);
      memoryClientId = generated;
      return generated;
    }
  } catch {
    // Ignore storage access restrictions in private mode or SSR.
  }

  memoryClientId = createRandomClientId();
  return memoryClientId;
}

export type UserEventType =
  | 'search'
  | 'filter'
  | 'view_job'
  | 'save_job'
  | 'apply_click'
  | 'dismiss_job';

export type UserEventInput = {
  eventType: UserEventType;
  jobId?: string;
  query?: string;
  regionId?: string;
  sector?: string;
  workMode?: string;
  skills?: string[];
};

export type SuggestedChip = {
  label: string;
  kind: string;
  value: string;
  reason: string;
  score: number;
};

export type RecommendationResponse = {
  jobs: EnrichedJob[];
  chips: SuggestedChip[];
  recentSearches: string[];
  personalized: boolean;
};

export type SearchSuggestResponse = {
  suggestions: SuggestedChip[];
  recentSearches: string[];
  popularRoles: string[];
  popularSkills: string[];
};

function buildClientHeaders(csrf?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'X-TalentGage-Client': getClientId(),
    'X-TalentGage-Request': '1',
  };
  if (csrf && csrf.trim()) {
    headers['X-CSRF-Token'] = csrf.trim();
  }
  return headers;
}

function extractApiErrorMessage(data: unknown, fallback: string): string {
  if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
    const message = (data as Record<string, unknown>).message;
    if (typeof message === 'string' && message.trim()) {
      return message.trim().slice(0, 300);
    }
  }
  return fallback;
}

export function trackEvent(event: UserEventInput, csrf?: string): void {
  if (typeof fetch !== 'function') return;

  try {
    const payload: Record<string, unknown> = {
      eventType: event.eventType,
    };
    if (event.jobId !== undefined) payload.jobId = event.jobId;
    if (event.query !== undefined) payload.query = event.query;
    if (event.regionId !== undefined) payload.regionId = event.regionId;
    if (event.sector !== undefined) payload.sector = event.sector;
    if (event.workMode !== undefined) payload.workMode = event.workMode;
    if (event.skills !== undefined) payload.skills = event.skills;

    void fetch('/api/events', {
      method: 'POST',
      mode: 'same-origin',
      credentials: 'same-origin',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        ...buildClientHeaders(csrf),
      },
      body: JSON.stringify(payload),
    }).catch(() => {
      // Behavioral tracking is best-effort and must never interrupt the user.
    });
  } catch {
    // Ignore errors in non-browser runtimes.
  }
}

export async function fetchRecommendations(
  limit = 6,
  signal?: AbortSignal,
): Promise<RecommendationResponse> {
  const fallback = 'Rekomendasi lowongan belum dapat dimuat. Silakan coba lagi.';
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), 50) : 6;
  const response = await fetch(`/api/recommendations?limit=${encodeURIComponent(String(safeLimit))}`, {
    mode: 'same-origin',
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
    headers: buildClientHeaders(),
  }).catch(() => {
    throw new Error(fallback);
  });

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(extractApiErrorMessage(data, fallback));
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error(fallback);
  }
  return data as RecommendationResponse;
}

export async function fetchSearchSuggestions(
  q: string,
  signal?: AbortSignal,
): Promise<SearchSuggestResponse> {
  const fallback = 'Saran pencarian belum dapat dimuat. Silakan coba lagi.';
  const response = await fetch(`/api/search/suggest?q=${encodeURIComponent(q)}`, {
    mode: 'same-origin',
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
    headers: buildClientHeaders(),
  }).catch(() => {
    throw new Error(fallback);
  });

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(extractApiErrorMessage(data, fallback));
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error(fallback);
  }
  return data as SearchSuggestResponse;
}
