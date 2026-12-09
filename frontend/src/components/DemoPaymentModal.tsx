import { useEffect, useMemo, useRef, useState } from 'react';
import { rupiah } from '../data/constants';
import { type SubscriptionSummary } from '../account/session';
import {
  confirmDemoPayment,
  createDemoCheckout,
  SubscriptionApiError,
  type PaymentMethodInfo,
  type PaymentOrderSummary,
  type SubscriptionPlanInfo,
} from '../account/subscriptionApi';
import {
  CardBrandLogos,
  GagiAiLogo,
  PaymentMethodLogo,
  QrisLogo,
  type PaymentMethodId,
} from './BankLogos';
import { QrMatrix } from './QrMatrix';

export type DemoPaymentModalProps = {
  plan: SubscriptionPlanInfo;
  billingCycle: 'monthly' | 'yearly';
  csrf: string;
  paymentMethods?: PaymentMethodInfo[];
  onClose: () => void;
  onSessionRefresh: () => Promise<void> | void;
  onOpenChat: () => void;
  onGoHome: () => void;
};

type PaymentTabId = 'qris' | 'va' | 'ewallet' | 'card';

const FALLBACK_PAYMENT_METHODS: readonly PaymentMethodInfo[] = [
  {
    id: 'qris',
    category: 'QRIS',
    label: 'QRIS Instan',
    subtitle: 'Scan QR dengan mobile banking atau e-wallet',
    adminFee: 0,
  },
  {
    id: 'va_bca',
    category: 'Bank VA',
    label: 'BCA Virtual Account',
    subtitle: 'Konfirmasi otomatis via myBCA / KlikBCA',
    adminFee: 4_000,
  },
  {
    id: 'va_mandiri',
    category: 'Bank VA',
    label: 'Mandiri Virtual Account',
    subtitle: "Bayar cepat via Livin' by Mandiri",
    adminFee: 4_000,
  },
  {
    id: 'va_bni',
    category: 'Bank VA',
    label: 'BNI Virtual Account',
    subtitle: 'Bayar mudah via BNI Mobile Banking',
    adminFee: 4_000,
  },
  {
    id: 'va_bri',
    category: 'Bank VA',
    label: 'BRI Virtual Account',
    subtitle: 'Bayar melalui BRImo atau ATM BRI',
    adminFee: 4_000,
  },
  {
    id: 'va_permata',
    category: 'Bank VA',
    label: 'Permata Virtual Account',
    subtitle: 'Mendukung jaringan ATM Prima & Bersama',
    adminFee: 4_000,
  },
  {
    id: 'va_bjb',
    category: 'Bank VA',
    label: 'Bank BJB Virtual Account',
    subtitle: 'Bayar langsung lewat DIGI bank bjb',
    adminFee: 4_000,
  },
  {
    id: 'ewallet_gopay',
    category: 'E-Wallet',
    label: 'GoPay',
    subtitle: 'Bayar instan dengan aplikasi Gojek',
    adminFee: 0,
  },
  {
    id: 'ewallet_ovo',
    category: 'E-Wallet',
    label: 'OVO',
    subtitle: 'Verifikasi notifikasi pada aplikasi OVO',
    adminFee: 0,
  },
  {
    id: 'ewallet_dana',
    category: 'E-Wallet',
    label: 'DANA',
    subtitle: 'Selesaikan pembayaran via dompet DANA',
    adminFee: 0,
  },
  {
    id: 'ewallet_shopeepay',
    category: 'E-Wallet',
    label: 'ShopeePay',
    subtitle: 'Konfirmasi cepat lewat aplikasi Shopee',
    adminFee: 0,
  },
  {
    id: 'card',
    category: 'Kartu',
    label: 'Kartu Kredit / Debit',
    subtitle: 'Visa atau Mastercard (mode demo)',
    adminFee: 2_500,
  },
];

const VA_METHODS: readonly { id: PaymentMethodId; shortName: string; appHint: string }[] = [
  { id: 'va_bca', shortName: 'BCA', appHint: 'myBCA / BCA mobile / ATM BCA' },
  { id: 'va_mandiri', shortName: 'Mandiri', appHint: "Livin' by Mandiri / ATM Mandiri" },
  { id: 'va_bni', shortName: 'BNI', appHint: 'BNI Mobile Banking / ATM BNI' },
  { id: 'va_bri', shortName: 'BRI', appHint: 'BRImo / ATM BRI' },
  { id: 'va_permata', shortName: 'Permata', appHint: 'PermataMobile X / ATM Prima' },
  { id: 'va_bjb', shortName: 'Bank BJB', appHint: 'DIGI bank bjb / ATM bjb' },
];

const EWALLET_METHODS: readonly { id: PaymentMethodId; shortName: string }[] = [
  { id: 'ewallet_gopay', shortName: 'GoPay' },
  { id: 'ewallet_ovo', shortName: 'OVO' },
  { id: 'ewallet_dana', shortName: 'DANA' },
  { id: 'ewallet_shopeepay', shortName: 'ShopeePay' },
];

const INITIAL_COUNTDOWN_SECONDS = 14 * 60 + 59;

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDateId(iso: string | null | undefined): string {
  if (!iso) return 'Aktif 30 hari sejak pembayaran';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Aktif sesuai siklus paket';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parsed);
}

function formatCardNumberInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiryInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export default function DemoPaymentModal({
  plan,
  billingCycle,
  csrf,
  paymentMethods,
  onClose,
  onSessionRefresh,
  onOpenChat,
  onGoHome,
}: DemoPaymentModalProps) {
  const catalog = useMemo(
    () => (paymentMethods && paymentMethods.length > 0 ? paymentMethods : FALLBACK_PAYMENT_METHODS),
    [paymentMethods],
  );

  const [activeTab, setActiveTab] = useState<PaymentTabId>('qris');
  const [selectedVa, setSelectedVa] = useState<PaymentMethodId>('va_bca');
  const [selectedEwallet, setSelectedEwallet] = useState<PaymentMethodId>('ewallet_gopay');
  const [breakdownOpen, setBreakdownOpen] = useState(true);
  const [secondsLeft, setSecondsLeft] = useState(INITIAL_COUNTDOWN_SECONDS);

  const [order, setOrder] = useState<PaymentOrderSummary | null>(null);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);

  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Client-only card demo form state (never persisted or transmitted to server)
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [cardValidationError, setCardValidationError] = useState('');

  const [receipt, setReceipt] = useState<{
    order: PaymentOrderSummary;
    subscription: SubscriptionSummary;
  } | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const orderCacheRef = useRef<Map<string, PaymentOrderSummary>>(new Map());
  const requestSeqRef = useRef(0);
  const copyTimerRef = useRef<number | null>(null);

  const activeMethod: PaymentMethodId = useMemo(() => {
    if (activeTab === 'qris') return 'qris';
    if (activeTab === 'va') return selectedVa;
    if (activeTab === 'ewallet') return selectedEwallet;
    return 'card';
  }, [activeTab, selectedVa, selectedEwallet]);

  const activeMethodInfo = useMemo(
    () => catalog.find(item => item.id === activeMethod) ?? FALLBACK_PAYMENT_METHODS[0],
    [catalog, activeMethod],
  );

  const baseSubtotal = billingCycle === 'yearly' ? plan.yearlyPrice : plan.monthlyPrice;
  const displayedSubtotal = order?.subtotal ?? baseSubtotal;
  const displayedTax = order?.taxPpn ?? Math.round(displayedSubtotal * 0.11);
  const displayedAdmin = order?.adminFee ?? activeMethodInfo.adminFee;
  const displayedTotal = order?.totalAmount ?? displayedSubtotal + displayedTax + displayedAdmin;

  // Manage body scroll lock, focus restoration, and Escape key close
  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus({ preventScroll: true });
    }, 10);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !confirming) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      previousFocus?.focus({ preventScroll: true });
    };
  }, [onClose, confirming]);

  // Countdown timer starting at 14:59
  useEffect(() => {
    setSecondsLeft(INITIAL_COUNTDOWN_SECONDS);
  }, [plan.id, billingCycle]);

  useEffect(() => {
    if (receipt || secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [receipt, secondsLeft]);

  // Create or reuse pending order when plan, cycle, or payment method changes
  useEffect(() => {
    if (receipt) return;
    const cacheKey = `${plan.id}:${billingCycle}:${activeMethod}`;
    const cached = orderCacheRef.current.get(cacheKey);
    if (cached && cached.status === 'pending') {
      setOrder(cached);
      setCreatingOrder(false);
      setOrderError('');
      return;
    }

    const seq = ++requestSeqRef.current;
    const controller = new AbortController();
    setCreatingOrder(true);
    setOrderError('');
    setConfirmError('');

    createDemoCheckout(
      {
        planId: plan.id,
        billingCycle,
        paymentMethod: activeMethod,
      },
      csrf,
      controller.signal,
    )
      .then(res => {
        if (controller.signal.aborted || seq !== requestSeqRef.current) return;
        orderCacheRef.current.set(cacheKey, res.order);
        setOrder(res.order);
        setCreatingOrder(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || seq !== requestSeqRef.current) return;
        const msg =
          error instanceof SubscriptionApiError && error.message
            ? error.message
            : 'Pesanan demo belum dapat disiapkan. Silakan coba lagi.';
        setOrder(null);
        setOrderError(msg);
        setCreatingOrder(false);
      });

    return () => {
      controller.abort();
    };
  }, [plan.id, billingCycle, activeMethod, csrf, receipt, reloadNonce]);

  async function handleCopyText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedKey(null);
      }, 2000);
    } catch {
      setCopiedKey(null);
    }
  }

  function handleFillDemoCard() {
    setCardNumber('4242 4242 4242 4242');
    setCardExpiry('12/28');
    setCardCvv('123');
    setCardHolder('PENGGUNA DEMO');
    setCardValidationError('');
  }

  async function handleConfirmPayment() {
    if (confirming || creatingOrder) return;
    setConfirmError('');
    setCardValidationError('');

    if (activeTab === 'card') {
      const digitsOnly = cardNumber.replace(/\D/g, '');
      const expiryOk = /^\d{2}\/\d{2}$/.test(cardExpiry.trim());
      const cvvOk = /^\d{3,4}$/.test(cardCvv.trim());
      const holderOk = cardHolder.trim().length >= 2;
      if (digitsOnly.length < 13 || !expiryOk || !cvvOk || !holderOk) {
        setCardValidationError(
          'Lengkapi nomor kartu, masa berlaku, CVV, dan nama, atau tekan tombol Gunakan Kartu Demo.',
        );
        return;
      }
    }

    let activeOrder = order;
    setConfirming(true);
    try {
      if (!activeOrder || activeOrder.paymentMethod !== activeMethod) {
        const created = await createDemoCheckout(
          {
            planId: plan.id,
            billingCycle,
            paymentMethod: activeMethod,
          },
          csrf,
        );
        activeOrder = created.order;
        orderCacheRef.current.set(`${plan.id}:${billingCycle}:${activeMethod}`, activeOrder);
        setOrder(activeOrder);
      }

      const confirmed = await confirmDemoPayment(activeOrder.id, csrf);
      setReceipt({
        order: confirmed.order,
        subscription: confirmed.subscription,
      });
      await Promise.resolve(onSessionRefresh());
    } catch (error: unknown) {
      const msg =
        error instanceof SubscriptionApiError && error.message
          ? error.message
          : 'Konfirmasi pembayaran demo belum berhasil. Silakan coba lagi.';
      setConfirmError(msg);
    } finally {
      setConfirming(false);
    }
  }

  const activeVaMeta = VA_METHODS.find(item => item.id === selectedVa) ?? VA_METHODS[0];
  const activeEwalletMeta =
    EWALLET_METHODS.find(item => item.id === selectedEwallet) ?? EWALLET_METHODS[0];
  const cycleLabel = billingCycle === 'yearly' ? 'Tahunan' : 'Bulanan';

  return (
    <div
      className="tg-snap-backdrop"
      role="presentation"
      onClick={event => {
        if (event.target === event.currentTarget && !confirming) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="tg-snap-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tg-snap-title"
      >
        <header className="tg-snap-head">
          <div className="tg-snap-head-top">
            <div className="tg-snap-brand">
              <GagiAiLogo size={32} />
              <div>
                <h2 id="tg-snap-title" className="tg-snap-brand-title">
                  TalentGage Checkout
                </h2>
                <span className="tg-snap-demo-badge">Demo Pembayaran</span>
              </div>
            </div>
            <button
              ref={closeButtonRef}
              type="button"
              className="tg-snap-close"
              onClick={onClose}
              disabled={confirming}
              aria-label="Tutup jendela pembayaran"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>

          {!receipt && (
            <div className="tg-snap-meta-bar">
              <div className="tg-snap-order-id">
                <span>Order ID</span>
                <strong>{order?.id ?? (creatingOrder ? 'Menyiapkan...' : 'Pratinjau')}</strong>
              </div>
              <div className="tg-snap-timer" aria-label="Batas waktu pembayaran demo">
                <span>Bayar dalam</span>
                <strong className={secondsLeft <= 60 ? 'is-urgent' : undefined}>
                  {formatCountdown(secondsLeft)}
                </strong>
              </div>
            </div>
          )}
        </header>

        <div className="tg-snap-body">
          {receipt ? (
            <section className="tg-snap-receipt" aria-live="polite">
              <div className="tg-snap-receipt-icon" aria-hidden="true">
                <svg
                  width="32"
                  height="32"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </div>
              <h3>Pembayaran Demo Berhasil</h3>
              <p className="tg-snap-receipt-sub">
                Paket <strong>{receipt.subscription.planName}</strong> ({cycleLabel}) kini aktif di
                akunmu.
              </p>

              <dl className="tg-snap-receipt-list">
                <div>
                  <dt>Order ID</dt>
                  <dd className="tg-mono">{receipt.order.id}</dd>
                </div>
                <div>
                  <dt>Metode Pembayaran</dt>
                  <dd>{receipt.order.paymentLabel}</dd>
                </div>
                <div>
                  <dt>Subtotal Paket</dt>
                  <dd className="tg-num">{rupiah.format(receipt.order.subtotal)}</dd>
                </div>
                <div>
                  <dt>PPN 11%</dt>
                  <dd className="tg-num">{rupiah.format(receipt.order.taxPpn)}</dd>
                </div>
                <div>
                  <dt>Biaya Admin</dt>
                  <dd className="tg-num">{rupiah.format(receipt.order.adminFee)}</dd>
                </div>
                <div className="is-total">
                  <dt>Total Dibayar</dt>
                  <dd className="tg-num">{rupiah.format(receipt.order.totalAmount)}</dd>
                </div>
                <div>
                  <dt>Masa Berlaku</dt>
                  <dd>{formatDateId(receipt.subscription.expiresAt)}</dd>
                </div>
              </dl>

              <div className="tg-snap-receipt-actions">
                <button
                  type="button"
                  className="tg-sub-btn-primary"
                  onClick={() => {
                    onClose();
                    onOpenChat();
                  }}
                >
                  Buka Gagi AI Sekarang
                </button>
                <button
                  type="button"
                  className="tg-sub-btn-secondary"
                  onClick={() => {
                    onClose();
                    onGoHome();
                  }}
                >
                  Kembali ke Beranda
                </button>
              </div>
            </section>
          ) : (
            <>
              <section className="tg-snap-summary" aria-label="Ringkasan biaya langganan">
                <div className="tg-snap-summary-top">
                  <div>
                    <span className="tg-snap-plan-label">
                      {plan.name} | {cycleLabel}
                    </span>
                    <strong className="tg-snap-total-amount tg-num">
                      {rupiah.format(displayedTotal)}
                    </strong>
                  </div>
                  <button
                    type="button"
                    className="tg-snap-accordion-btn"
                    aria-expanded={breakdownOpen}
                    onClick={() => setBreakdownOpen(prev => !prev)}
                  >
                    {breakdownOpen ? 'Tutup rincian' : 'Rincian harga'}
                  </button>
                </div>

                {breakdownOpen && (
                  <dl className="tg-snap-breakdown">
                    <div>
                      <dt>Subtotal paket ({cycleLabel.toLowerCase()})</dt>
                      <dd className="tg-num">{rupiah.format(displayedSubtotal)}</dd>
                    </div>
                    <div>
                      <dt>PPN 11%</dt>
                      <dd className="tg-num">{rupiah.format(displayedTax)}</dd>
                    </div>
                    <div>
                      <dt>Biaya admin ({activeMethodInfo.category})</dt>
                      <dd className="tg-num">
                        {displayedAdmin === 0 ? 'Rp 0 (Gratis)' : rupiah.format(displayedAdmin)}
                      </dd>
                    </div>
                    <div className="is-total">
                      <dt>Total Pembayaran</dt>
                      <dd className="tg-num">{rupiah.format(displayedTotal)}</dd>
                    </div>
                  </dl>
                )}
              </section>

              <div className="tg-snap-tabs" role="tablist" aria-label="Pilih metode pembayaran">
                {(
                  [
                    { id: 'qris', label: 'QRIS' },
                    { id: 'va', label: 'Virtual Account' },
                    { id: 'ewallet', label: 'E-Wallet' },
                    { id: 'card', label: 'Kartu' },
                  ] as const
                ).map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    className={activeTab === tab.id ? 'tg-snap-tab is-active' : 'tg-snap-tab'}
                    onClick={() => {
                      setActiveTab(tab.id);
                      setConfirmError('');
                      setCardValidationError('');
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {orderError && (
                <div className="tg-snap-alert is-error" role="alert">
                  <p>{orderError}</p>
                  <button
                    type="button"
                    className="tg-snap-retry-btn"
                    onClick={() => setReloadNonce(prev => prev + 1)}
                  >
                    Muat Ulang
                  </button>
                </div>
              )}

              {activeTab === 'qris' && (
                <section className="tg-snap-panel" aria-label="Pembayaran QRIS Instan">
                  <div className="tg-snap-channel-head">
                    <QrisLogo size={26} />
                    <div>
                      <strong>QRIS Instan</strong>
                      <span>Bebas biaya admin, mendukung semua bank & e-wallet</span>
                    </div>
                  </div>

                  {creatingOrder && !order ? (
                    <div className="tg-snap-loading">Menyiapkan kode QRIS...</div>
                  ) : order ? (
                    <div className="tg-snap-qris-box">
                      <div className="tg-snap-qr-frame">
                        <QrMatrix
                          value={order.qrPayload}
                          size={184}
                          label={`Kode QRIS untuk pesanan ${order.id}`}
                        />
                      </div>
                      <p className="tg-snap-qr-hint">
                        Pindai kode QR di atas menggunakan aplikasi mobile banking atau e-wallet,
                        lalu konfirmasi pembayaran demo.
                      </p>
                      <div className="tg-snap-qr-meta">
                        <span>Total: {rupiah.format(order.totalAmount)}</span>
                        <span>ID: {order.id}</span>
                      </div>
                    </div>
                  ) : null}

                  {confirmError && (
                    <p className="tg-snap-alert is-error" role="alert">
                      {confirmError}
                    </p>
                  )}

                  <button
                    type="button"
                    className="tg-sub-btn-primary tg-snap-pay-btn"
                    disabled={confirming || creatingOrder || !order}
                    onClick={() => void handleConfirmPayment()}
                  >
                    {confirming ? 'Memproses Pembayaran...' : 'Konfirmasi Pembayaran Demo'}
                  </button>
                </section>
              )}

              {activeTab === 'va' && (
                <section className="tg-snap-panel" aria-label="Pembayaran Virtual Account">
                  <div className="tg-snap-bank-grid" role="group" aria-label="Pilih bank Virtual Account">
                    {VA_METHODS.map(bank => {
                      const selected = selectedVa === bank.id;
                      return (
                        <button
                          key={bank.id}
                          type="button"
                          aria-pressed={selected}
                          className={selected ? 'tg-snap-choice is-selected' : 'tg-snap-choice'}
                          onClick={() => {
                            setSelectedVa(bank.id);
                            setConfirmError('');
                          }}
                        >
                          <PaymentMethodLogo method={bank.id} size={24} />
                          <span>{bank.shortName}</span>
                        </button>
                      );
                    })}
                  </div>

                  {creatingOrder && (!order || order.paymentMethod !== selectedVa) ? (
                    <div className="tg-snap-loading">
                      Membuat nomor Virtual Account {activeVaMeta.shortName}...
                    </div>
                  ) : order ? (
                    <div className="tg-snap-va-box">
                      <div className="tg-snap-va-row">
                        <div>
                          <span className="tg-snap-va-label">
                            Nomor Virtual Account {activeVaMeta.shortName}
                          </span>
                          <strong className="tg-snap-va-number tg-mono">{order.vaOrCode}</strong>
                        </div>
                        <button
                          type="button"
                          className="tg-snap-copy-btn"
                          onClick={() => void handleCopyText(order.vaOrCode, 'va')}
                        >
                          {copiedKey === 'va' ? 'Tersalin!' : 'Salin'}
                        </button>
                      </div>

                      <div className="tg-snap-guide">
                        <strong>Panduan singkat pembayaran:</strong>
                        <ol>
                          <li>Buka {activeVaMeta.appHint} dan pilih menu Virtual Account.</li>
                          <li>Masukkan nomor VA di atas dan pastikan nominal {rupiah.format(order.totalAmount)}.</li>
                          <li>Tekan tombol konfirmasi di bawah untuk menyelesaikan demo.</li>
                        </ol>
                      </div>
                    </div>
                  ) : null}

                  {confirmError && (
                    <p className="tg-snap-alert is-error" role="alert">
                      {confirmError}
                    </p>
                  )}

                  <button
                    type="button"
                    className="tg-sub-btn-primary tg-snap-pay-btn"
                    disabled={confirming || creatingOrder || !order}
                    onClick={() => void handleConfirmPayment()}
                  >
                    {confirming ? 'Memproses Pembayaran...' : 'Konfirmasi Pembayaran Demo'}
                  </button>
                </section>
              )}

              {activeTab === 'ewallet' && (
                <section className="tg-snap-panel" aria-label="Pembayaran E-Wallet">
                  <div className="tg-snap-ewallet-grid" role="group" aria-label="Pilih dompet digital">
                    {EWALLET_METHODS.map(wallet => {
                      const selected = selectedEwallet === wallet.id;
                      return (
                        <button
                          key={wallet.id}
                          type="button"
                          aria-pressed={selected}
                          className={selected ? 'tg-snap-choice is-selected' : 'tg-snap-choice'}
                          onClick={() => {
                            setSelectedEwallet(wallet.id);
                            setConfirmError('');
                          }}
                        >
                          <PaymentMethodLogo method={wallet.id} size={24} />
                          <span>{wallet.shortName}</span>
                        </button>
                      );
                    })}
                  </div>

                  {creatingOrder && (!order || order.paymentMethod !== selectedEwallet) ? (
                    <div className="tg-snap-loading">
                      Menyiapkan kode pembayaran {activeEwalletMeta.shortName}...
                    </div>
                  ) : order ? (
                    <div className="tg-snap-va-box">
                      <div className="tg-snap-va-row">
                        <div>
                          <span className="tg-snap-va-label">
                            Kode Pembayaran {activeEwalletMeta.shortName}
                          </span>
                          <strong className="tg-snap-va-number tg-mono">{order.vaOrCode}</strong>
                        </div>
                        <button
                          type="button"
                          className="tg-snap-copy-btn"
                          onClick={() => void handleCopyText(order.vaOrCode, 'ewallet')}
                        >
                          {copiedKey === 'ewallet' ? 'Tersalin!' : 'Salin'}
                        </button>
                      </div>
                      <p className="tg-snap-deeplink-note">
                        Permintaan pembayaran {activeEwalletMeta.shortName} siap dikonfirmasi
                        langsung di mode demo ini tanpa memotong saldo asli.
                      </p>
                    </div>
                  ) : null}

                  {confirmError && (
                    <p className="tg-snap-alert is-error" role="alert">
                      {confirmError}
                    </p>
                  )}

                  <button
                    type="button"
                    className="tg-sub-btn-primary tg-snap-pay-btn"
                    disabled={confirming || creatingOrder || !order}
                    onClick={() => void handleConfirmPayment()}
                  >
                    {confirming ? 'Memproses Pembayaran...' : 'Konfirmasi Pembayaran Demo'}
                  </button>
                </section>
              )}

              {activeTab === 'card' && (
                <section className="tg-snap-panel" aria-label="Pembayaran Kartu Kredit atau Debit">
                  <div className="tg-snap-channel-head tg-snap-card-head">
                    <div className="tg-snap-channel-left">
                      <CardBrandLogos size={26} />
                      <div>
                        <strong>Kartu Kredit / Debit</strong>
                        <span>Data kartu hanya dipakai di peramban untuk demo</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="tg-snap-fill-demo-btn"
                      onClick={handleFillDemoCard}
                    >
                      Gunakan Kartu Demo
                    </button>
                  </div>

                  <form
                    className="tg-snap-card-form"
                    onSubmit={event => {
                      event.preventDefault();
                      void handleConfirmPayment();
                    }}
                    noValidate
                  >
                    <label className="tg-snap-field">
                      <span>Nomor Kartu</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder="4242 4242 4242 4242"
                        value={cardNumber}
                        onChange={event => {
                          setCardNumber(formatCardNumberInput(event.target.value));
                          setCardValidationError('');
                        }}
                      />
                    </label>

                    <div className="tg-snap-field-row">
                      <label className="tg-snap-field">
                        <span>Masa Berlaku</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder="12/28"
                          maxLength={5}
                          value={cardExpiry}
                          onChange={event => {
                            setCardExpiry(formatExpiryInput(event.target.value));
                            setCardValidationError('');
                          }}
                        />
                      </label>
                      <label className="tg-snap-field">
                        <span>CVV</span>
                        <input
                          type="password"
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder="123"
                          maxLength={4}
                          value={cardCvv}
                          onChange={event => {
                            setCardCvv(event.target.value.replace(/\D/g, '').slice(0, 4));
                            setCardValidationError('');
                          }}
                        />
                      </label>
                    </div>

                    <label className="tg-snap-field">
                      <span>Nama Pemegang Kartu</span>
                      <input
                        type="text"
                        autoComplete="off"
                        placeholder="PENGGUNA DEMO"
                        value={cardHolder}
                        onChange={event => {
                          setCardHolder(event.target.value.slice(0, 60));
                          setCardValidationError('');
                        }}
                      />
                    </label>

                    {(cardValidationError || confirmError) && (
                      <p className="tg-snap-alert is-error" role="alert">
                        {cardValidationError || confirmError}
                      </p>
                    )}

                    <button
                      type="submit"
                      className="tg-sub-btn-primary tg-snap-pay-btn"
                      disabled={confirming || creatingOrder}
                    >
                      {confirming ? 'Memproses Pembayaran...' : 'Bayar Sekarang (Demo)'}
                    </button>
                  </form>
                </section>
              )}

              <p className="tg-snap-footer-note">
                Pembayaran berjalan dalam mode demo untuk mengaktifkan fitur berlangganan tanpa
                penagihan uang sungguhan.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
