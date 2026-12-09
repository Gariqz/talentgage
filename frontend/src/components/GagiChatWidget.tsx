import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { AuthUser } from '../account/session';
import {
  clearChatHistory,
  fetchChatMessages,
  isSubscriptionRequiredError,
  sendChatMessage,
  toggleChatPin,
  type ChatMessageRecord,
} from '../account/subscriptionApi';
import { GagiAiLogo } from './BankLogos';
import '../gagi-chat.css';

export type GagiChatWidgetProps = {
  user: AuthUser | null;
  csrf: string;
  navigate: (path: string) => void;
  openTrigger?: number;
};

type ChatMode = 'assistant' | 'seeker';

const QUICK_PROMPTS: ReadonlyArray<{ label: string; mode?: ChatMode }> = [
  { label: 'Carikan lowongan paling cocok', mode: 'seeker' },
  { label: 'Review peluang & CV saya' },
  { label: 'Latihan tanya wawancara' },
];

function buildPreviewMessages(mode: ChatMode): ChatMessageRecord[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'preview-pinned',
      role: 'assistant',
      content:
        'Tips Gagi AI: Lengkapi target peran, wilayah Jawa Barat, dan keahlian utama di profil agar AI Seeker dapat memprioritaskan lowongan dengan peluang diterima tertinggi.',
      recommendedJobs: [],
      pinned: true,
      createdAt: nowIso,
    },
    {
      id: 'preview-welcome',
      role: 'assistant',
      content:
        mode === 'seeker'
          ? 'Mode AI Seeker mencocokkan profilmu dengan lowongan aktif, lalu menampilkan rekomendasi peran beserta estimasi peluang diterima.'
          : 'Halo! Saya Gagi AI, asisten kariermu di TalentGage. Saya siap membantu review CV, menyusun strategi lamaran, hingga latihan wawancara.',
      recommendedJobs: [],
      pinned: false,
      createdAt: nowIso,
    },
  ];
}

function formatMessageTime(isoString: string): string {
  const parsed = Date.parse(isoString);
  if (Number.isNaN(parsed)) return '';
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(parsed));
}

function LockIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      focusable={false}
    >
      <rect
        x="4"
        y="9"
        width="12"
        height="8.5"
        rx="2.2"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path
        d="M6.8 9V6.5a3.2 3.2 0 1 1 6.4 0V9"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PinIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      focusable={false}
    >
      <path
        d="M12.6 3.2 16.8 7.4l-1.4 1.4-1.2-.4-2.9 2.9.6 2.5-1.3 1.3-2.9-2.9-3.6 3.6-.9-.9 3.6-3.6-2.9-2.9 1.3-1.3 2.5.6 2.9-2.9-.4-1.2 1.4-1.4Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TrashIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      focusable={false}
    >
      <path
        d="M3.5 5.5h13M7.5 5.5V4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M6.2 5.5l.7 10.2a1.2 1.2 0 0 0 1.2 1.1h3.8a1.2 1.2 0 0 0 1.2-1.1l.7-10.2"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CloseIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      focusable={false}
    >
      <path
        d="M5 5l10 10M15 5 5 15"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SendIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      focusable={false}
    >
      <path
        d="M17.5 2.5 9.2 10.8M17.5 2.5l-5.2 15-3.1-6.7-6.7-3.1 15-5.2Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function GagiChatWidget({ user, csrf, navigate, openTrigger }: GagiChatWidgetProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<ChatMode>('assistant');
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [canChatFromServer, setCanChatFromServer] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [pinningId, setPinningId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const launcherRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const prevTriggerRef = useRef<number>(0);
  const highlightTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const userId = user?.id ?? '';
  const isPro = Boolean(user?.subscription?.isPro);
  const locked = !isPro || canChatFromServer === false;

  useEffect(() => {
    if (typeof openTrigger === 'number' && openTrigger > prevTriggerRef.current) {
      prevTriggerRef.current = openTrigger;
      setOpen(true);
    } else if (typeof openTrigger === 'number') {
      prevTriggerRef.current = openTrigger;
    }
  }, [openTrigger]);

  useEffect(() => {
    setCanChatFromServer(null);
    setConfirmClear(false);
    setErrorMessage('');
    setMessages([]);
  }, [userId, isPro]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    setErrorMessage('');

    fetchChatMessages(controller.signal)
      .then(data => {
        if (controller.signal.aborted) return;
        setMessages(data.messages);
        setCanChatFromServer(data.canChat);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (isSubscriptionRequiredError(error)) {
          setCanChatFromServer(false);
          return;
        }
        if (!isPro) {
          setCanChatFromServer(false);
          return;
        }
        setErrorMessage(
          error instanceof Error && error.message
            ? error.message
            : 'Riwayat percakapan Gagi AI tidak dapat dimuat.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [open, userId, isPro]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      if (!locked && textareaRef.current) {
        textareaRef.current.focus();
      } else {
        closeButtonRef.current?.focus();
      }
    }, 30);
    return () => window.clearTimeout(timer);
  }, [open, locked]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (confirmClear) {
        setConfirmClear(false);
        return;
      }
      setOpen(false);
      requestAnimationFrame(() => launcherRef.current?.focus());
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, confirmClear]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [draft, open, locked]);

  useEffect(() => {
    if (!open || !messagesRef.current) return;
    messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
  }, [open, messages.length, sending]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const displayMessages = useMemo(() => {
    if (messages.length > 0) return messages;
    if (locked && !loading) {
      return buildPreviewMessages(mode);
    }
    return [];
  }, [messages, locked, loading, mode]);

  const pinnedMessage = useMemo(
    () => [...displayMessages].reverse().find(item => item.pinned) ?? null,
    [displayMessages],
  );

  function closePopup() {
    setConfirmClear(false);
    setOpen(false);
    requestAnimationFrame(() => launcherRef.current?.focus());
  }

  function handleJumpToPinned(messageId: string) {
    const container = messagesRef.current;
    if (!container) return;
    const escaped =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(messageId)
        : messageId.replace(/"/g, '\\"');
    const target = container.querySelector<HTMLElement>(`[data-chat-id="${escaped}"]`);
    if (!target) return;

    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    target.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'center',
    });

    setHighlightedId(messageId);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedId(null);
      highlightTimerRef.current = null;
    }, 1600);
  }

  async function handleTogglePin(messageId: string, nextPinned: boolean) {
    if (locked || pinningId === messageId || messageId.startsWith('preview-')) return;
    setPinningId(messageId);
    setErrorMessage('');
    try {
      const result = await toggleChatPin(messageId, nextPinned, csrf);
      setMessages(prev =>
        prev.map(item => {
          if (item.id === messageId) {
            return {
              ...item,
              ...(result.message ?? {}),
              pinned: typeof result.pinned === 'boolean' ? result.pinned : nextPinned,
            };
          }
          return nextPinned ? { ...item, pinned: false } : item;
        }),
      );
    } catch (error: unknown) {
      if (isSubscriptionRequiredError(error)) {
        setCanChatFromServer(false);
      } else {
        setErrorMessage(
          error instanceof Error && error.message
            ? error.message
            : 'Status sematan pesan belum dapat diperbarui.',
        );
      }
    } finally {
      setPinningId(null);
    }
  }

  async function handleCopyMessage(messageId: string, content: string) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(content);
      }
      setCopiedId(messageId);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedId(null);
        copyTimerRef.current = null;
      }, 1500);
    } catch {
      setErrorMessage('Teks pesan tidak dapat disalin otomatis.');
    }
  }

  async function handleClearHistory() {
    if (locked || clearing || messages.length === 0) return;
    setClearing(true);
    setErrorMessage('');
    try {
      await clearChatHistory(csrf);
      setMessages([]);
      setConfirmClear(false);
    } catch (error: unknown) {
      if (isSubscriptionRequiredError(error)) {
        setCanChatFromServer(false);
        setConfirmClear(false);
      } else {
        setErrorMessage(
          error instanceof Error && error.message
            ? error.message
            : 'Riwayat percakapan belum dapat dibersihkan.',
        );
      }
    } finally {
      setClearing(false);
    }
  }

  async function handleSend(overrideText?: string, overrideMode?: ChatMode) {
    const text = (overrideText ?? draft).trim();
    if (!text || sending || locked) return;

    const activeMode = overrideMode ?? mode;
    if (overrideMode && overrideMode !== mode) {
      setMode(overrideMode);
    }

    const tempId = `temp-user-${Date.now()}`;
    const optimisticUserMsg: ChatMessageRecord = {
      id: tempId,
      role: 'user',
      content: text,
      recommendedJobs: [],
      pinned: false,
      createdAt: new Date().toISOString(),
    };

    if (!overrideText) {
      setDraft('');
    }
    setErrorMessage('');
    setConfirmClear(false);
    setSending(true);
    setMessages(prev => [...prev, optimisticUserMsg]);

    try {
      const response = await sendChatMessage(text, activeMode, csrf);
      if (Array.isArray(response.messages) && response.messages.length > 0) {
        setMessages(response.messages);
      } else {
        setMessages(prev => [
          ...prev.filter(item => item.id !== tempId),
          response.userMessage,
          response.assistantMessage,
        ]);
      }
    } catch (error: unknown) {
      setMessages(prev => prev.filter(item => item.id !== tempId));
      if (isSubscriptionRequiredError(error)) {
        setCanChatFromServer(false);
      } else {
        if (!overrideText) {
          setDraft(text);
        }
        setErrorMessage(
          error instanceof Error && error.message
            ? error.message
            : 'Pesan ke Gagi AI tidak dapat dikirim. Silakan coba lagi.',
        );
      }
    } finally {
      setSending(false);
    }
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSend();
    }
  }

  function handleGoToSubscription() {
    setOpen(false);
    navigate('/langganan');
  }

  return (
    <div className="tg-chat-root">
      {open && (
        <section
          id="tg-chat-dialog"
          className="tg-chat-window"
          role="dialog"
          aria-label="Gagi AI Asisten Karier"
        >
          <header className="tg-chat-header">
            <div className="tg-chat-header-top">
              <div className="tg-chat-identity">
                <GagiAiLogo size={32} />
                <div className="tg-chat-title-wrap">
                  <h2 className="tg-chat-title">Gagi AI</h2>
                  <p className="tg-chat-subtitle">Asisten Karier &amp; AI Seeker</p>
                </div>
              </div>
              <div className="tg-chat-header-actions">
                {!locked && messages.length > 0 && (
                  <button
                    type="button"
                    className="tg-chat-icon-btn"
                    aria-label="Bersihkan riwayat chat"
                    title="Bersihkan riwayat chat"
                    disabled={clearing || sending}
                    onClick={() => setConfirmClear(prev => !prev)}
                  >
                    <TrashIcon />
                  </button>
                )}
                <button
                  ref={closeButtonRef}
                  type="button"
                  className="tg-chat-icon-btn"
                  aria-label="Tutup Gagi AI"
                  title="Tutup Gagi AI"
                  onClick={closePopup}
                >
                  <CloseIcon />
                </button>
              </div>
            </div>

            <div className="tg-chat-modes" role="group" aria-label="Mode Gagi AI">
              <button
                type="button"
                className={`tg-chat-mode-btn${mode === 'assistant' ? ' is-active' : ''}`}
                aria-pressed={mode === 'assistant'}
                onClick={() => setMode('assistant')}
              >
                Tanya Karier
              </button>
              <button
                type="button"
                className={`tg-chat-mode-btn${mode === 'seeker' ? ' is-active' : ''}`}
                aria-pressed={mode === 'seeker'}
                onClick={() => setMode('seeker')}
              >
                AI Seeker
              </button>
            </div>
          </header>

          {confirmClear && !locked && messages.length > 0 && (
            <div className="tg-chat-confirm-bar" role="alert">
              <span>Hapus seluruh riwayat chat?</span>
              <div className="tg-chat-confirm-actions">
                <button
                  type="button"
                  className="tg-chat-confirm-btn tg-chat-confirm-btn--danger"
                  disabled={clearing}
                  onClick={() => void handleClearHistory()}
                >
                  {clearing ? 'Menghapus...' : 'Ya, hapus'}
                </button>
                <button
                  type="button"
                  className="tg-chat-confirm-btn"
                  disabled={clearing}
                  onClick={() => setConfirmClear(false)}
                >
                  Batal
                </button>
              </div>
            </div>
          )}

          {pinnedMessage && (
            <div className="tg-chat-pinned-bar">
              <button
                type="button"
                className="tg-chat-pinned-jump"
                onClick={() => handleJumpToPinned(pinnedMessage.id)}
              >
                <span className="tg-chat-pinned-icon">
                  <PinIcon size={14} />
                </span>
                <span className="tg-chat-pinned-copy">
                  <span className="tg-chat-pinned-label">Pesan Disematkan</span>
                  <span className="tg-chat-pinned-preview">{pinnedMessage.content}</span>
                </span>
              </button>
              {!locked && !pinnedMessage.id.startsWith('preview-') && (
                <button
                  type="button"
                  className="tg-chat-unpin-btn"
                  disabled={pinningId === pinnedMessage.id}
                  onClick={() => void handleTogglePin(pinnedMessage.id, false)}
                >
                  Lepas
                </button>
              )}
            </div>
          )}

          <div
            ref={messagesRef}
            className="tg-chat-messages"
            data-lenis-prevent="true"
            aria-live="polite"
          >
            {loading && displayMessages.length === 0 && (
              <p className="tg-chat-status-note">Memuat percakapan Gagi AI...</p>
            )}

            {!loading && !locked && displayMessages.length === 0 && (
              <article className="tg-chat-msg tg-chat-msg--assistant">
                <div className="tg-chat-bubble">
                  <div className="tg-chat-assistant-head">
                    <GagiAiLogo size={20} />
                    <span>Gagi AI</span>
                  </div>
                  <p className="tg-chat-msg-text">
                    {mode === 'seeker'
                      ? 'Mode AI Seeker aktif. Tulis peran, lokasi, atau klik prompt cepat di bawah untuk melihat rekomendasi lowongan dengan peluang terbaik.'
                      : 'Halo! Pilih topik cepat di bawah atau tulis pertanyaanmu seputar CV, peluang diterima, dan persiapan wawancara.'}
                  </p>
                </div>
              </article>
            )}

            {displayMessages.map(msg => {
              const isUser = msg.role === 'user';
              const isPreview = msg.id.startsWith('preview-');
              const formattedTime = formatMessageTime(msg.createdAt);
              const jobs = Array.isArray(msg.recommendedJobs) ? msg.recommendedJobs : [];

              return (
                <article
                  key={msg.id}
                  data-chat-id={msg.id}
                  className={`tg-chat-msg ${isUser ? 'tg-chat-msg--user' : 'tg-chat-msg--assistant'}${msg.pinned ? ' is-pinned' : ''}${highlightedId === msg.id ? ' is-highlighted' : ''}`}
                >
                  <div className="tg-chat-bubble">
                    {!isUser && (
                      <div className="tg-chat-assistant-head">
                        <GagiAiLogo size={20} />
                        <span>Gagi AI</span>
                      </div>
                    )}
                    <p className="tg-chat-msg-text">{msg.content}</p>

                    {!isUser && jobs.length > 0 && (
                      <div className="tg-chat-job-list">
                        {jobs.map(job => (
                          <a
                            key={job.id}
                            href={`#/lowongan/${job.id}`}
                            className="tg-chat-job-card"
                            onClick={event => {
                              event.preventDefault();
                              navigate(`/lowongan/${job.id}`);
                            }}
                          >
                            <img
                              className="tg-chat-job-logo"
                              src={job.companyLogoUrl || '/brand/talentgage-symbol.svg'}
                              alt=""
                              loading="lazy"
                              onError={event => {
                                const img = event.currentTarget;
                                if (img.dataset.fallbackApplied === '1') return;
                                img.dataset.fallbackApplied = '1';
                                img.src = '/brand/talentgage-symbol.svg';
                              }}
                            />
                            <span className="tg-chat-job-info">
                              <span className="tg-chat-job-title">{job.title}</span>
                              <span className="tg-chat-job-sub">
                                {job.companyName}
                                {job.city ? ` · ${job.city}` : ''}
                              </span>
                            </span>
                            <span className="tg-chat-job-chance">
                              Peluang {Math.round(job.acceptanceChance)}%
                            </span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="tg-chat-msg-meta">
                    {formattedTime && <span>{formattedTime}</span>}
                    <div className="tg-chat-msg-actions">
                      {!locked && !isPreview && !msg.id.startsWith('temp-') && (
                        <button
                          type="button"
                          className={`tg-chat-micro-btn${msg.pinned ? ' is-active' : ''}`}
                          disabled={pinningId === msg.id}
                          onClick={() => void handleTogglePin(msg.id, !msg.pinned)}
                        >
                          {msg.pinned ? 'Tersemat' : 'Pin'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="tg-chat-micro-btn"
                        onClick={() => void handleCopyMessage(msg.id, msg.content)}
                      >
                        {copiedId === msg.id ? 'Tersalin' : 'Salin'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}

            {sending && (
              <div className="tg-chat-typing" role="status" aria-live="polite">
                <GagiAiLogo size={20} />
                <span>Gagi AI sedang mengetik...</span>
                <span className="tg-chat-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
              </div>
            )}
          </div>

          {errorMessage && (
            <div className="tg-chat-error" role="alert">
              <span>{errorMessage}</span>
              <button
                type="button"
                className="tg-chat-error-close"
                onClick={() => setErrorMessage('')}
              >
                Tutup
              </button>
            </div>
          )}

          {locked ? (
            <div className="tg-chat-lock-box">
              <div className="tg-chat-lock-preview" aria-hidden="true">
                <LockIcon size={16} />
                <span>Aktifkan paket Pro untuk mulai mengobrol dengan Gagi AI...</span>
              </div>
              <p className="tg-chat-lock-desc">
                Chat Gagi AI &amp; AI Seeker tersedia untuk pelanggan Pro Karier &amp; Pro Max
              </p>
              <button
                type="button"
                className="tg-chat-lock-cta"
                onClick={handleGoToSubscription}
              >
                Buka Akses Gagi AI (Lihat Paket)
              </button>
            </div>
          ) : (
            <div className="tg-chat-composer">
              <div className="tg-chat-prompts" role="group" aria-label="Prompt cepat Gagi AI">
                {QUICK_PROMPTS.map(item => (
                  <button
                    key={item.label}
                    type="button"
                    className="tg-chat-prompt-chip"
                    disabled={sending}
                    onClick={() => void handleSend(item.label, item.mode)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="tg-chat-input-row">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  className="tg-chat-textarea"
                  value={draft}
                  disabled={sending}
                  aria-label="Tulis pesan untuk Gagi AI"
                  placeholder={
                    mode === 'seeker'
                      ? 'Cari lowongan atau tanya kecocokan posisi...'
                      : 'Tanya seputar CV, peluang diterima, atau wawancara...'
                  }
                  onChange={event => setDraft(event.target.value)}
                  onKeyDown={handleComposerKeyDown}
                />
                <button
                  type="button"
                  className="tg-chat-send-btn"
                  aria-label="Kirim pesan"
                  disabled={sending || !draft.trim()}
                  onClick={() => void handleSend()}
                >
                  <SendIcon size={16} />
                  <span>Kirim</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      <button
        ref={launcherRef}
        type="button"
        className="tg-chat-launcher"
        aria-expanded={open}
        aria-controls="tg-chat-dialog"
        aria-label={open ? 'Tutup Gagi AI' : 'Buka Gagi AI'}
        onClick={() => setOpen(prev => !prev)}
      >
        <GagiAiLogo size={30} className="tg-chat-launcher-logo" />
        <span className="tg-chat-launcher-label">Gagi AI</span>
        {isPro ? (
          <span className="tg-chat-launcher-chip tg-chat-launcher-chip--pro">Pro</span>
        ) : (
          <span className="tg-chat-launcher-chip tg-chat-launcher-chip--locked">
            <LockIcon size={12} />
            <span>Lihat AI</span>
          </span>
        )}
      </button>
    </div>
  );
}

export default GagiChatWidget;
