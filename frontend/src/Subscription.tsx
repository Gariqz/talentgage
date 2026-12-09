import { useEffect, useMemo, useRef, useState } from 'react';
import { rupiah } from './data/constants';
import { type AuthUser, type SubscriptionPlanId } from './account/session';
import {
  fetchSubscriptionPlans,
  type PaymentMethodInfo,
  type SubscriptionPlanInfo,
} from './account/subscriptionApi';
import { GagiAiLogo } from './components/BankLogos';
import DemoPaymentModal from './components/DemoPaymentModal';
import { useScrollRevealSections, useStaggerReveal } from './motion/useMotion';
import './subscription.css';

export type SubscriptionProps = {
  user: AuthUser | null;
  csrf: string;
  initialPlan?: string;
  navigate: (path: string) => void;
  onSessionRefresh: () => Promise<void> | void;
  onOpenChat: () => void;
};

const FALLBACK_PLANS: readonly SubscriptionPlanInfo[] = [
  {
    id: 'free',
    name: 'Gratis',
    tagline: 'Eksplorasi penuh lowongan dan data pasar kerja Jawa Barat',
    monthlyPrice: 0,
    yearlyPrice: 0,
    yearlyMonthlyEquivalent: 0,
    highlighted: false,
    badge: 'Paket Dasar',
    features: [
      'Pencarian lowongan di 27 kabupaten dan kota Jawa Barat',
      'Direktori 59+ perusahaan lengkap dengan kontak resmi',
      'Matriks pelamar, kuota posisi, dan peta data kerja BPS',
      'Simpan lowongan favorit dan pantau kecocokan dasar profil',
    ],
    excluded: [
      'Gagi AI (Smart Career Assistant + Pin Chat)',
      'AI Seeker pencari kerja otomatis',
      'Analisis kesenjangan keahlian dan draf surat lamaran',
    ],
  },
  {
    id: 'pro_karier',
    name: 'Pro Karier',
    tagline: 'Asisten AI karier pribadi dan pencarian kerja otomatis',
    monthlyPrice: 39_000,
    yearlyPrice: 348_000,
    yearlyMonthlyEquivalent: 29_000,
    highlighted: true,
    badge: 'Paling Populer',
    features: [
      'Semua fitur Gratis tetap aktif tanpa batas pencarian',
      'Gagi AI (Smart Career Assistant + Pin Chat) untuk konsultasi karier',
      'AI Seeker pencari kerja otomatis sesuai profil dan preferensi',
      'Analisis kesenjangan keahlian dan draf surat lamaran personal',
      'Latihan wawancara terarah untuk posisi targetmu',
    ],
    excluded: [
      'Audit peluang lintas 27 wilayah berbasis data BPS',
      'Skrip wawancara mendalam per perusahaan dan evaluasi jurusan',
    ],
  },
  {
    id: 'pro_max',
    name: 'Pro Max',
    tagline: 'Pendampingan AI menyeluruh untuk akselerasi dan pindah jalur karier',
    monthlyPrice: 79_000,
    yearlyPrice: 708_000,
    yearlyMonthlyEquivalent: 59_000,
    highlighted: false,
    badge: 'Lengkap',
    features: [
      'Semua fitur Pro Karier dengan kedalaman analisis maksimal',
      'Kurasi lowongan berpeluang diterima tertinggi berbasis profil dan BPS',
      'Evaluasi menyeluruh kesesuaian jurusan, ekspektasi gaji, dan daya saing',
      'Penyusunan poin CV dan skrip persiapan wawancara per posisi target',
      'Prioritas akses awal untuk fitur analitik karier terbaru',
    ],
    excluded: [],
  },
];

type ComparisonRow = {
  feature: string;
  free: string;
  proKarier: string;
  proMax: string;
};

const COMPARISON_ROWS: readonly ComparisonRow[] = [
  {
    feature: 'Pencarian lowongan 27 kab/kota Jawa Barat',
    free: 'Penuh tanpa batas',
    proKarier: 'Penuh tanpa batas',
    proMax: 'Penuh tanpa batas',
  },
  {
    feature: 'Direktori 59+ perusahaan & kontak resmi',
    free: 'Tersedia',
    proKarier: 'Tersedia',
    proMax: 'Tersedia',
  },
  {
    feature: 'Matriks pendaftar & peta data kerja BPS',
    free: 'Tersedia',
    proKarier: 'Tersedia',
    proMax: 'Tersedia',
  },
  {
    feature: 'Gagi AI (Smart Career Assistant + Pin Chat)',
    free: 'Belum termasuk',
    proKarier: 'Aktif penuh',
    proMax: 'Aktif penuh + prioritas',
  },
  {
    feature: 'AI Seeker pencari kerja otomatis',
    free: 'Belum termasuk',
    proKarier: 'Aktif',
    proMax: 'Aktif + kurasi peluang BPS',
  },
  {
    feature: 'Analisis kesenjangan keahlian & draf surat lamaran',
    free: 'Belum termasuk',
    proKarier: 'Aktif',
    proMax: 'Mendalam per posisi',
  },
  {
    feature: 'Latihan wawancara & skrip tanya jawab',
    free: 'Belum termasuk',
    proKarier: 'Latihan terarah',
    proMax: 'Skrip khusus per perusahaan',
  },
  {
    feature: 'Evaluasi kesesuaian jurusan & daya saing gaji',
    free: 'Belum termasuk',
    proKarier: 'Ringkas',
    proMax: 'Audit lengkap',
  },
];

const FAQ_ITEMS: readonly { question: string; answer: string }[] = [
  {
    question: 'Apakah fitur inti pencari kerja tetap gratis selamanya?',
    answer:
      'Ya. Pengguna paket Gratis tetap mendapat seluruh fitur inti: pencarian lowongan di 27 kabupaten dan kota Jawa Barat, direktori 59+ perusahaan lengkap dengan kontak resmi, matriks pendaftar, dan peta data ketenagakerjaan BPS.',
  },
  {
    question: 'Bagaimana cara kerja pembayaran pada halaman ini?',
    answer:
      'Aktivasi paket berbayar saat ini berjalan dalam mode demo tanpa penagihan uang sungguhan. Kamu bisa mencoba alur QRIS, Virtual Account bank, E-Wallet, atau Kartu untuk mengaktifkan Pro Karier maupun Pro Max langsung di akunmu.',
  },
  {
    question: 'Apa beda utama Pro Karier dan Pro Max?',
    answer:
      'Pro Karier membuka Gagi AI (Smart Career Assistant + Pin Chat), AI Seeker pencari kerja otomatis, analisis kesenjangan keahlian, draf surat lamaran, dan latihan wawancara. Pro Max menambahkan kurasi peluang diterima tertinggi berbasis data BPS, audit daya saing gaji dan jurusan, serta skrip wawancara khusus per perusahaan.',
  },
  {
    question: 'Berapa penghematan jika memilih tagihan tahunan?',
    answer:
      'Tagihan tahunan menghemat sekitar 25% dibanding membayar setiap bulan: Pro Karier menjadi Rp 29.000/bulan (ditagih Rp 348.000/tahun) dan Pro Max menjadi Rp 59.000/bulan (ditagih Rp 708.000/tahun).',
  },
];

function isPaidPlanId(value: string | undefined): value is 'pro_karier' | 'pro_max' {
  return value === 'pro_karier' || value === 'pro_max';
}

function getEffectiveActivePlan(user: AuthUser | null): SubscriptionPlanId | null {
  if (!user) return null;
  if (user.subscription.status === 'active') {
    return user.subscription.planId;
  }
  return 'free';
}

function formatPlanExpiry(expiresAt: string | null): string {
  if (!expiresAt) return '';
  const parsed = new Date(expiresAt);
  if (Number.isNaN(parsed.getTime())) return '';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parsed);
}

export default function Subscription({
  user,
  csrf,
  initialPlan,
  navigate,
  onSessionRefresh,
  onOpenChat,
}: SubscriptionProps) {
  const pageRef = useRef<HTMLElement>(null);
  const cardsRef = useRef<HTMLDivElement>(null);
  const autoOpenedPlanRef = useRef<string | null>(null);

  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [plans, setPlans] = useState<SubscriptionPlanInfo[]>(() => [...FALLBACK_PLANS]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodInfo[]>([]);
  const [checkoutPlan, setCheckoutPlan] = useState<SubscriptionPlanInfo | null>(null);

  useScrollRevealSections(pageRef, '.tg-sub-compare, .tg-sub-faq', '');
  useStaggerReveal(cardsRef, '.tg-plan-card', billingCycle);

  useEffect(() => {
    const controller = new AbortController();
    fetchSubscriptionPlans(controller.signal)
      .then(data => {
        if (controller.signal.aborted) return;
        if (Array.isArray(data.plans) && data.plans.length > 0) {
          setPlans(data.plans);
        }
        if (Array.isArray(data.paymentMethods) && data.paymentMethods.length > 0) {
          setPaymentMethods(data.paymentMethods);
        }
      })
      .catch(() => {
        // Keep static fallback catalog if request fails or offline
      });
    return () => controller.abort();
  }, []);

  const activePlanId = getEffectiveActivePlan(user);
  const normalizedInitialPlan = isPaidPlanId(initialPlan) ? initialPlan : undefined;

  useEffect(() => {
    if (!user || !normalizedInitialPlan) return;
    if (autoOpenedPlanRef.current === normalizedInitialPlan) return;
    if (activePlanId === normalizedInitialPlan) return;

    const matched = plans.find(plan => plan.id === normalizedInitialPlan);
    if (matched) {
      autoOpenedPlanRef.current = normalizedInitialPlan;
      setCheckoutPlan(matched);
    }
  }, [user, normalizedInitialPlan, activePlanId, plans]);

  const orderedPlans = useMemo(() => {
    const order: Record<string, number> = { free: 0, pro_karier: 1, pro_max: 2 };
    return [...plans].sort((a, b) => (order[a.id] ?? 9) - (order[b.id] ?? 9));
  }, [plans]);

  const activeExpiryLabel = formatPlanExpiry(user?.subscription.expiresAt ?? null);

  function handleSelectPlan(plan: SubscriptionPlanInfo) {
    if (plan.id === 'free') {
      navigate(user ? '/lowongan' : '/daftar');
      return;
    }
    if (!user) {
      navigate('/daftar');
      return;
    }
    setCheckoutPlan(plan);
  }

  return (
    <main id="main-content" className="tg-sub-page" lang="id" ref={pageRef}>
      <section className="tg-sub-hero" aria-labelledby="tg-sub-heading">
        <div className="tg-sub-eyebrow">
          <GagiAiLogo size={24} />
          <span>Langganan Gagi AI &amp; AI Seeker</span>
        </div>

        <h1 id="tg-sub-heading" tabIndex={-1}>
          Buka Asisten Karier &amp; Pencari Lowongan Cerdas
        </h1>

        <p className="tg-sub-lead">
          Pengguna paket <strong>Gratis</strong> tetap mendapat seluruh fitur inti pencarian lowongan
          di 27 kabupaten dan kota Jawa Barat, direktori 59+ perusahaan lengkap dengan kontak resmi,
          matriks pendaftar, dan peta data kerja BPS.
        </p>

        {user && (
          <div className="tg-sub-status-bar" role="status">
            <span>
              Paket aktifmu saat ini: <strong>{user.subscription.planName}</strong>
              {activeExpiryLabel ? ` (berlaku hingga ${activeExpiryLabel})` : ''}
            </span>
            {user.subscription.isPro && (
              <button type="button" className="tg-sub-status-cta" onClick={onOpenChat}>
                Buka Gagi AI
              </button>
            )}
          </div>
        )}

        <div className="tg-sub-billing-wrap">
          <div className="tg-sub-billing-toggle" role="tablist" aria-label="Pilih siklus penagihan">
            <button
              type="button"
              role="tab"
              aria-selected={billingCycle === 'monthly'}
              className={billingCycle === 'monthly' ? 'tg-sub-cycle-btn is-active' : 'tg-sub-cycle-btn'}
              onClick={() => setBillingCycle('monthly')}
            >
              Bulanan
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={billingCycle === 'yearly'}
              className={billingCycle === 'yearly' ? 'tg-sub-cycle-btn is-active' : 'tg-sub-cycle-btn'}
              onClick={() => setBillingCycle('yearly')}
            >
              <span>Tahunan</span>
              <span className="tg-sub-save-pill">Hemat 25%</span>
            </button>
          </div>
        </div>
      </section>

      <section className="tg-sub-plans" aria-label="Pilihan paket langganan">
        <div className="tg-plan-grid" ref={cardsRef}>
          {orderedPlans.map(plan => {
            const isActivePlan = user !== null && activePlanId === plan.id;
            const isPopular = plan.id === 'pro_karier' || plan.highlighted;
            const isHighlightedByQuery = normalizedInitialPlan === plan.id;

            const displayedMonthly =
              plan.id === 'free'
                ? 0
                : billingCycle === 'yearly'
                  ? plan.yearlyMonthlyEquivalent
                  : plan.monthlyPrice;

            const cardClass = [
              'tg-plan-card',
              isPopular ? 'is-popular' : '',
              isActivePlan ? 'is-active-plan' : '',
              isHighlightedByQuery ? 'is-focused-plan' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <article key={plan.id} className={cardClass} aria-labelledby={`plan-title-${plan.id}`}>
                <div className="tg-plan-head">
                  <div className="tg-plan-badges">
                    <span className={isPopular ? 'tg-plan-badge is-popular' : 'tg-plan-badge'}>
                      {plan.id === 'pro_karier' ? 'Paling Populer' : plan.badge}
                    </span>
                    {isActivePlan && <span className="tg-plan-active-chip">Aktif</span>}
                  </div>
                  <h2 id={`plan-title-${plan.id}`}>{plan.name}</h2>
                  <p className="tg-plan-tagline">{plan.tagline}</p>
                </div>

                <div className="tg-plan-price-block">
                  <div className="tg-plan-price-row">
                    <strong className="tg-plan-price tg-num">{rupiah.format(displayedMonthly)}</strong>
                    <span className="tg-plan-period">
                      {plan.id === 'free' ? '/selamanya' : '/bln'}
                    </span>
                  </div>
                  <p className="tg-plan-billing-note">
                    {plan.id === 'free'
                      ? 'Tanpa kartu kredit, langsung aktif untuk seluruh pencari kerja'
                      : billingCycle === 'yearly'
                        ? `Ditagih ${rupiah.format(plan.yearlyPrice)}/tahun (hemat 25%)`
                        : 'Tagihan bulanan fleksibel, tanpa biaya tersembunyi'}
                  </p>
                </div>

                <div className="tg-plan-cta-wrap">
                  {isActivePlan ? (
                    <button type="button" className="tg-plan-cta is-disabled" disabled>
                      Paket Aktif Saat Ini
                    </button>
                  ) : plan.id === 'free' ? (
                    <button
                      type="button"
                      className="tg-sub-btn-secondary tg-plan-cta"
                      onClick={() => handleSelectPlan(plan)}
                    >
                      Mulai Gratis Sekarang
                    </button>
                  ) : !user ? (
                    <button
                      type="button"
                      className={
                        isPopular ? 'tg-sub-btn-primary tg-plan-cta' : 'tg-sub-btn-secondary tg-plan-cta'
                      }
                      onClick={() => handleSelectPlan(plan)}
                    >
                      Masuk / Daftar untuk Berlangganan
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={
                        isPopular ? 'tg-sub-btn-primary tg-plan-cta' : 'tg-sub-btn-secondary tg-plan-cta'
                      }
                      onClick={() => handleSelectPlan(plan)}
                    >
                      Pilih {plan.name}
                    </button>
                  )}
                </div>

                <ul className="tg-plan-features" aria-label={`Fitur paket ${plan.name}`}>
                  {plan.features.map(feature => (
                    <li key={feature} className="is-included">
                      <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                      <span>{feature}</span>
                    </li>
                  ))}
                  {plan.excluded.map(item => (
                    <li key={item} className="is-excluded">
                      <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        aria-hidden="true"
                      >
                        <path d="M5 12h14" />
                      </svg>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>

        {!user && (
          <div className="tg-sub-guest-notice" role="region" aria-label="Panduan masuk sebelum aktivasi">
            <div className="tg-sub-guest-copy">
              <strong>Belum masuk ke akun TalentGage?</strong>
              <p>Masuk atau buat akun dalam 1 menit lalu lanjutkan aktivasi paket.</p>
            </div>
            <div className="tg-sub-guest-actions">
              <button
                type="button"
                className="tg-sub-btn-primary"
                onClick={() => navigate('/daftar')}
              >
                Daftar Akun
              </button>
              <button
                type="button"
                className="tg-sub-btn-secondary"
                onClick={() => navigate('/masuk')}
              >
                Masuk
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="tg-sub-compare" aria-labelledby="tg-sub-compare-title">
        <div className="tg-sub-section-head">
          <h2 id="tg-sub-compare-title">Perbandingan Fitur Paket</h2>
          <p>
            Lihat detail kemampuan pencarian lowongan, direktori perusahaan, dan pendampingan AI di
            setiap tingkat paket.
          </p>
        </div>

        <div className="tg-sub-table-wrap" tabIndex={0} role="region" aria-label="Tabel perbandingan paket">
          <table className="tg-sub-table">
            <thead>
              <tr>
                <th scope="col">Fitur &amp; Kemampuan</th>
                <th scope="col">Gratis</th>
                <th scope="col" className="is-popular-col">
                  Pro Karier
                </th>
                <th scope="col">Pro Max</th>
              </tr>
            </thead>
            <tbody>
              {COMPARISON_ROWS.map(row => (
                <tr key={row.feature}>
                  <th scope="row">{row.feature}</th>
                  <td>{row.free}</td>
                  <td className="is-popular-col">{row.proKarier}</td>
                  <td>{row.proMax}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="tg-sub-faq" aria-labelledby="tg-sub-faq-title">
        <div className="tg-sub-section-head">
          <h2 id="tg-sub-faq-title">Pertanyaan Umum</h2>
          <p>Informasi singkat seputar paket langganan dan aktivasi mode demo.</p>
        </div>

        <div className="tg-faq-list">
          {FAQ_ITEMS.map((item, idx) => (
            <details key={item.question} className="tg-faq-item" open={idx === 0 || idx === 1}>
              <summary>{item.question}</summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      </section>

      {checkoutPlan && user && (
        <DemoPaymentModal
          plan={checkoutPlan}
          billingCycle={billingCycle}
          csrf={csrf}
          paymentMethods={paymentMethods}
          onClose={() => setCheckoutPlan(null)}
          onSessionRefresh={onSessionRefresh}
          onOpenChat={onOpenChat}
          onGoHome={() => navigate('/dashboard')}
        />
      )}
    </main>
  );
}
