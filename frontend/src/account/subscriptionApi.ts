import { getClientId } from '../analytics/tracker';
import type { PaymentMethodId } from '../components/BankLogos';
import {
  normalizeSubscription,
  type SubscriptionPlanId,
  type SubscriptionSummary,
} from './session';

export type SubscriptionPlanInfo = {
  id: SubscriptionPlanId;
  name: string;
  tagline: string;
  monthlyPrice: number;
  yearlyPrice: number;
  yearlyMonthlyEquivalent: number;
  highlighted: boolean;
  badge: string;
  features: string[];
  excluded: string[];
};

export type PaymentMethodInfo = {
  id: PaymentMethodId;
  category: string;
  label: string;
  subtitle: string;
  adminFee: number;
};

export type SubscriptionPlansResponse = {
  plans: SubscriptionPlanInfo[];
  taxRatePercent: number;
  paymentMethods: PaymentMethodInfo[];
};

export type PaymentOrderSummary = {
  id: string;
  planId: SubscriptionPlanId | string;
  planName: string;
  billingCycle: 'monthly' | 'yearly' | string;
  paymentMethod: PaymentMethodId | string;
  paymentLabel: string;
  subtotal: number;
  taxPpn: number;
  adminFee: number;
  totalAmount: number;
  vaOrCode: string;
  qrPayload: string;
  status: 'pending' | 'paid' | 'expired' | 'cancelled' | string;
  createdAt: string;
  expiresAt: string;
  paidAt: string | null;
};

export type SubscriptionMeResponse = {
  subscription: SubscriptionSummary;
  orders: PaymentOrderSummary[];
};

export type ChatRecommendedJob = {
  id: string;
  title: string;
  companyName: string;
  companyLogoUrl: string;
  city: string;
  acceptanceChance: number;
  fitScore: number;
  workMode: string;
};

export type ChatMessageRecord = {
  id: string;
  role: 'user' | 'assistant' | string;
  content: string;
  recommendedJobs: ChatRecommendedJob[];
  pinned: boolean;
  createdAt: string;
};

export type ChatStateResponse = {
  messages: ChatMessageRecord[];
  subscription: SubscriptionSummary;
  canChat: boolean;
  locked?: boolean;
  pinnedMessage?: ChatMessageRecord | null;
  aiConfigured?: boolean;
};

export type ChatSendResponse = {
  userMessage: ChatMessageRecord;
  assistantMessage: ChatMessageRecord;
  pinnedMessage?: ChatMessageRecord | null;
  messages?: ChatMessageRecord[];
  subscription?: SubscriptionSummary;
};

export type CheckoutCreateResponse = {
  order: PaymentOrderSummary;
  subscription?: SubscriptionSummary;
};

export type CheckoutConfirmResponse = {
  order: PaymentOrderSummary;
  subscription: SubscriptionSummary;
};

export type SubscriptionCancelResponse = {
  subscription: SubscriptionSummary;
};

export type ChatPinResponse = {
  message?: ChatMessageRecord;
  pinnedMessage?: ChatMessageRecord | null;
  ok?: boolean;
  pinned?: boolean;
};

export type SmartAiSeekerItem = {
  jobId: string;
  title: string;
  companyId: string;
  companyName: string;
  logoUrl: string;
  city: string;
  regionId: string;
  workMode: string;
  employmentType: string;
  salary: [number, number] | null;
  fitScore: number;
  acceptanceChance: number;
  competitionLevel: string;
  applicantTotal: number;
  estimatedAcceptanceRate: number;
  reason: string;
  matchedSkills: string[];
};

export type SmartAiSeekerResponse = {
  summary: string;
  profileCompleteness: number;
  usedLlm: boolean;
  providerLabel: string;
  items: SmartAiSeekerItem[];
};

export class SubscriptionApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'SubscriptionApiError';
    this.status = status;
    this.code = code;
  }
}

export function isSubscriptionRequiredError(error: unknown): boolean {
  return (
    error instanceof SubscriptionApiError &&
    (error.status === 402 || error.code === 'SUBSCRIPTION_REQUIRED')
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractApiErrorInfo(
  data: unknown,
  status: number,
  fallbackMessage: string,
): { code: string; message: string } {
  const defaultCode = status === 402 ? 'SUBSCRIPTION_REQUIRED' : 'REQUEST_FAILED';
  if (!isRecord(data)) {
    return { code: defaultCode, message: fallbackMessage };
  }
  const rawCode =
    typeof data.error === 'string' && data.error.trim()
      ? data.error.trim()
      : typeof data.code === 'string' && data.code.trim()
        ? data.code.trim()
        : defaultCode;
  const rawMessage =
    typeof data.message === 'string' && data.message.trim()
      ? data.message.trim().slice(0, 300)
      : fallbackMessage;
  return { code: rawCode, message: rawMessage };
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

async function requestSubscriptionJson<T>(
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
  }).catch((err: unknown) => {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new SubscriptionApiError(fallbackError, 0, 'NETWORK_ERROR');
  });

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const { code, message } = extractApiErrorInfo(data, response.status, fallbackError);
    throw new SubscriptionApiError(message, response.status, code);
  }
  if (!isRecord(data)) {
    throw new SubscriptionApiError(fallbackError, response.status, 'INVALID_RESPONSE');
  }
  return data as T;
}

export async function fetchSubscriptionPlans(
  signal?: AbortSignal,
): Promise<SubscriptionPlansResponse> {
  return requestSubscriptionJson<SubscriptionPlansResponse>(
    '/api/subscription/plans',
    'GET',
    'Daftar paket langganan tidak dapat dimuat. Silakan coba lagi.',
    { signal },
  );
}

export async function fetchMySubscription(
  signal?: AbortSignal,
): Promise<SubscriptionMeResponse> {
  const data = await requestSubscriptionJson<SubscriptionMeResponse>(
    '/api/subscription/me',
    'GET',
    'Status langganan tidak dapat dimuat. Silakan coba lagi.',
    { signal },
  );
  return {
    ...data,
    subscription: normalizeSubscription(data.subscription),
    orders: Array.isArray(data.orders) ? data.orders : [],
  };
}

export async function createDemoCheckout(
  payload: {
    planId: string;
    billingCycle: 'monthly' | 'yearly';
    paymentMethod: string;
  },
  csrf: string,
  signal?: AbortSignal,
): Promise<CheckoutCreateResponse> {
  const data = await requestSubscriptionJson<CheckoutCreateResponse>(
    '/api/subscription/checkout',
    'POST',
    'Pesanan pembayaran tidak dapat dibuat. Periksa pilihan paket dan metode bayar.',
    { csrf, body: payload, signal },
  );
  return {
    ...data,
    subscription: data.subscription ? normalizeSubscription(data.subscription) : undefined,
  };
}

export async function confirmDemoPayment(
  orderId: string,
  csrf: string,
  signal?: AbortSignal,
): Promise<CheckoutConfirmResponse> {
  const data = await requestSubscriptionJson<CheckoutConfirmResponse>(
    '/api/subscription/confirm',
    'POST',
    'Konfirmasi pembayaran belum berhasil. Silakan coba lagi.',
    { csrf, body: { orderId }, signal },
  );
  return {
    ...data,
    subscription: normalizeSubscription(data.subscription),
  };
}

export async function cancelSubscription(
  csrf: string,
  signal?: AbortSignal,
): Promise<SubscriptionCancelResponse> {
  const data = await requestSubscriptionJson<SubscriptionCancelResponse>(
    '/api/subscription/cancel',
    'POST',
    'Pembatalan langganan belum berhasil. Silakan coba lagi.',
    { csrf, body: {}, signal },
  );
  return {
    subscription: normalizeSubscription(data.subscription),
  };
}

export async function fetchChatMessages(signal?: AbortSignal): Promise<ChatStateResponse> {
  const data = await requestSubscriptionJson<ChatStateResponse>(
    '/api/chat/messages',
    'GET',
    'Riwayat percakapan Gagi AI tidak dapat dimuat. Silakan coba lagi.',
    { signal },
  );
  const canChat = typeof data.locked === 'boolean'
    ? !data.locked
    : Boolean(data.canChat);
  return {
    ...data,
    messages: Array.isArray(data.messages) ? data.messages : [],
    subscription: normalizeSubscription(data.subscription),
    canChat,
    locked: typeof data.locked === 'boolean' ? data.locked : !canChat,
    pinnedMessage: data.pinnedMessage ?? null,
  };
}

export async function sendChatMessage(
  message: string,
  mode: 'assistant' | 'seeker' = 'assistant',
  csrf: string,
  signal?: AbortSignal,
): Promise<ChatSendResponse> {
  const data = await requestSubscriptionJson<ChatSendResponse>(
    '/api/chat/send',
    'POST',
    'Pesan ke Gagi AI tidak dapat dikirim. Silakan coba lagi.',
    { csrf, body: { message, mode }, signal },
  );
  return {
    ...data,
    pinnedMessage: data.pinnedMessage ?? null,
    subscription: data.subscription ? normalizeSubscription(data.subscription) : undefined,
  };
}

export async function toggleChatPin(
  messageId: string,
  pinned: boolean,
  csrf: string,
  signal?: AbortSignal,
): Promise<ChatPinResponse> {
  const data = await requestSubscriptionJson<ChatPinResponse>(
    '/api/chat/pin',
    'POST',
    'Status sematan pesan belum dapat diperbarui.',
    { csrf, body: { messageId, pinned }, signal },
  );
  return {
    ...data,
    pinnedMessage: data.pinnedMessage ?? null,
  };
}

export async function clearChatHistory(
  csrf: string,
  signal?: AbortSignal,
): Promise<{ ok: boolean }> {
  return requestSubscriptionJson<{ ok: boolean }>(
    '/api/chat/messages',
    'DELETE',
    'Riwayat percakapan belum dapat dibersihkan.',
    { csrf, signal },
  );
}

export async function runSmartAiSeeker(
  csrf: string,
  params?: {
    query?: string;
    region?: string;
    education?: string;
    workMode?: string;
    limit?: number;
  },
  signal?: AbortSignal,
): Promise<SmartAiSeekerResponse> {
  const data = await requestSubscriptionJson<SmartAiSeekerResponse>(
    '/api/ai/seeker',
    'POST',
    'Pencarian AI Seeker belum dapat dijalankan. Silakan coba lagi.',
    { csrf, body: params ?? {}, signal },
  );
  return {
    ...data,
    items: Array.isArray(data.items) ? data.items : [],
  };
}
