import { useEffect, useState, type FormEvent } from 'react';
import AiSettings from './AiSettings';
import { AccountLink } from './AuthForm';
import { rupiah } from '../data/constants';
import {
  deleteAccount,
  fetchSession,
  logoutAccount,
  type AuthUser,
  type Capabilities,
  type Session,
} from './session';
import {
  cancelSubscription,
  fetchMySubscription,
  type PaymentOrderSummary,
} from './subscriptionApi';

type SettingsViewProps = {
  user: AuthUser;
  csrf: string;
  capabilities?: Capabilities;
  navigate: (path: string) => void;
  onSessionChange: (next: Session) => void;
  onExit: (message: string) => void;
  onError: (message: string) => void;
};

function formatShortDate(value: string | null): string {
  if (!value) return '-';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function orderStatusInfo(status: string): { label: string; tone: 'paid' | 'pending' | 'muted' } {
  if (status === 'paid') return { label: 'Lunas', tone: 'paid' };
  if (status === 'pending') return { label: 'Menunggu', tone: 'pending' };
  if (status === 'expired') return { label: 'Kedaluwarsa', tone: 'muted' };
  if (status === 'cancelled') return { label: 'Dibatalkan', tone: 'muted' };
  return { label: status || 'Menunggu', tone: 'pending' };
}

export default function SettingsView({
  user,
  csrf,
  capabilities,
  navigate,
  onSessionChange,
  onExit,
  onError,
}: SettingsViewProps) {
  const [busy, setBusy] = useState(false);
  const [orders, setOrders] = useState<PaymentOrderSummary[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState('');
  const [subBusy, setSubBusy] = useState(false);
  const [subNotice, setSubNotice] = useState('');
  const [subError, setSubError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setOrdersLoading(true);
    setOrdersError('');
    fetchMySubscription(controller.signal)
      .then(res => {
        if (controller.signal.aborted) return;
        setOrders(res.orders);
        setOrdersLoading(false);
      })
      .catch(err => {
        if (controller.signal.aborted) return;
        setOrdersError(
          err instanceof Error
            ? err.message
            : 'Riwayat langganan belum dapat dimuat.',
        );
        setOrdersLoading(false);
      });
    return () => controller.abort();
  }, [user.subscription.planId, user.subscription.status]);

  async function handleResetToFree() {
    if (subBusy || !user.subscription.isPro) return;
    setSubBusy(true);
    setSubError('');
    setSubNotice('');
    try {
      await cancelSubscription(csrf);
      const [nextSession, subState] = await Promise.all([
        fetchSession(),
        fetchMySubscription(),
      ]);
      onSessionChange(nextSession);
      setOrders(subState.orders);
      setSubNotice('Paket akun telah dikembalikan ke Gratis.');
    } catch (err) {
      setSubError(
        err instanceof Error
          ? err.message
          : 'Paket belum dapat dikembalikan ke Gratis.',
      );
    } finally {
      setSubBusy(false);
    }
  }

  async function handleLogout() {
    if (busy) return;
    setBusy(true);
    onError('');
    try {
      const next = await logoutAccount(csrf);
      onSessionChange(next);
      onExit('Kamu telah keluar dari akun.');
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Gagal keluar dari sesi akun. Silakan coba lagi.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const form = event.currentTarget;
    const password = String(new FormData(form).get('password') ?? '');
    if (!password.trim()) {
      onError('Masukkan kata sandi untuk mengonfirmasi penghapusan akun.');
      return;
    }

    setBusy(true);
    onError('');
    try {
      const next = await deleteAccount(password, csrf);
      onSessionChange(next);
      onExit('Akun telah dihapus.');
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Akun belum dapat dihapus saat ini.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      <section className="tg-account-work" aria-labelledby="tg-settings-account-heading">
        <h2 id="tg-settings-account-heading">Informasi Akun</h2>
        <dl className="tg-account-summary">
          <div>
            <dt>Nama</dt>
            <dd>{user.name || 'Belum diisi'}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{user.email}</dd>
          </div>
          <div>
            <dt>Status profil</dt>
            <dd>{user.profile ? 'Sudah diisi' : 'Belum dilengkapi'}</dd>
          </div>
        </dl>
        <div className="tg-account-actions" style={{ marginTop: '1rem' }}>
          <AccountLink to="/profil" navigate={navigate}>
            Edit Profil &amp; CV
          </AccountLink>
          <AccountLink to="/dashboard" navigate={navigate}>
            Lihat Dasbor
          </AccountLink>
        </div>
      </section>

      <AiSettings
        csrf={csrf}
        capabilities={capabilities}
        onSessionChange={onSessionChange}
      />

      <section
        className="tg-settings-section"
        aria-labelledby="tg-settings-subscription-heading"
      >
        <div className="tg-settings-subscription-head">
          <div>
            <h2 id="tg-settings-subscription-heading">Langganan &amp; Pembayaran Demo</h2>
            <p className="tg-account-status" style={{ marginTop: '.25rem' }}>
              Kelola status paket aktif, akses Gagi AI, dan riwayat invoice demo.
            </p>
          </div>
          <span
            className={`tg-plan-badge${user.subscription.isPro ? ' is-pro' : ''}`}
          >
            {user.subscription.planName}
          </span>
        </div>

        <dl className="tg-account-summary">
          <div>
            <dt>Paket aktif</dt>
            <dd>
              {user.subscription.planName}
              {user.subscription.isPro
                ? ` (${user.subscription.billingCycle === 'yearly' ? 'Tahunan' : 'Bulanan'})`
                : ''}
            </dd>
          </div>
          {user.subscription.isPro && user.subscription.expiresAt && (
            <div>
              <dt>Berlaku hingga</dt>
              <dd>{formatShortDate(user.subscription.expiresAt)}</dd>
            </div>
          )}
        </dl>

        {subNotice && (
          <p className="tg-account-notice" role="status" style={{ marginBottom: 0 }}>
            {subNotice}
          </p>
        )}
        {subError && (
          <p className="tg-account-error" role="alert" style={{ marginBottom: 0 }}>
            {subError}
          </p>
        )}

        <div className="tg-settings-actions">
          <AccountLink
            to="/langganan"
            navigate={navigate}
            className="tg-settings-cta"
          >
            Kelola / Upgrade Paket
          </AccountLink>
          {user.subscription.isPro && (
            <button
              type="button"
              disabled={subBusy}
              onClick={() => void handleResetToFree()}
            >
              {subBusy ? 'Memproses…' : 'Kembalikan ke Paket Gratis'}
            </button>
          )}
        </div>

        <div className="tg-settings-orders">
          <h3>Riwayat Pembayaran Demo</h3>
          {ordersLoading ? (
            <p className="tg-account-status">Memuat riwayat pembayaran…</p>
          ) : ordersError ? (
            <p className="tg-account-error" role="alert" style={{ marginBottom: 0 }}>
              {ordersError}
            </p>
          ) : orders.length === 0 ? (
            <p className="tg-account-status">Belum ada riwayat pembayaran demo.</p>
          ) : (
            <div className="tg-settings-orders-wrap">
              <table className="tg-settings-orders-table">
                <thead>
                  <tr>
                    <th scope="col">Order ID</th>
                    <th scope="col">Paket</th>
                    <th scope="col">Metode</th>
                    <th scope="col">Total (termasuk PPN 11%)</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map(order => {
                    const statusMeta = orderStatusInfo(order.status);
                    return (
                      <tr key={order.id}>
                        <td>
                          <code>{order.id}</code>
                        </td>
                        <td>{order.planName}</td>
                        <td>{order.paymentLabel || order.paymentMethod}</td>
                        <td>{rupiah.format(order.totalAmount)}</td>
                        <td>
                          <span className={`tg-order-status is-${statusMeta.tone}`}>
                            {statusMeta.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <section className="tg-account-work" aria-labelledby="tg-settings-session-heading">
        <h2 id="tg-settings-session-heading">Sesi &amp; Keamanan Akun</h2>
        <p className="tg-account-status" style={{ marginTop: '.35rem' }}>
          Keluar dari perangkat ini atau hapus akun beserta data profil yang tersimpan.
        </p>

        <div className="tg-account-actions" style={{ marginTop: '1rem' }}>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleLogout()}
          >
            {busy ? 'Memproses…' : 'Keluar dari akun'}
          </button>
        </div>

        <div className="tg-account-footer-links">
          <details className="tg-account-delete">
            <summary>Hapus akun permanen</summary>
            <form className="tg-account-form" onSubmit={handleDelete} noValidate>
              <p>
                Penghapusan akun dan profil tidak bisa dibatalkan. Masukkan kata sandi untuk mengonfirmasi.
              </p>
              <label className="tg-account-field">
                Kata sandi
                <input
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  maxLength={72}
                  required
                />
              </label>
              <button className="tg-account-danger" type="submit" disabled={busy}>
                Hapus akun permanen
              </button>
            </form>
          </details>
        </div>
      </section>
    </div>
  );
}
