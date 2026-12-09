import { useState, type CSSProperties } from 'react';

export type PaymentMethodId =
  | 'qris'
  | 'va_bca'
  | 'va_mandiri'
  | 'va_bni'
  | 'va_bri'
  | 'va_permata'
  | 'va_bjb'
  | 'ewallet_gopay'
  | 'ewallet_ovo'
  | 'ewallet_dana'
  | 'ewallet_shopeepay'
  | 'card';

export type BankLogoProps = {
  size?: number;
  className?: string;
};

type PaymentBadgeConfig = {
  src: string;
  alt: string;
  fallbackText: string;
  accentColor: string;
  widthMultiplier?: number;
  innerPaddingY?: number;
};

function PaymentImageBadge({
  size = 24,
  className,
  src,
  alt,
  fallbackText,
  accentColor,
  widthMultiplier = 2.4,
  innerPaddingY = 4,
}: BankLogoProps & PaymentBadgeConfig) {
  const [failed, setFailed] = useState(false);

  const badgeStyle: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: size,
    minWidth: Math.round(size * widthMultiplier),
    padding: `${innerPaddingY}px 8px`,
    borderRadius: 7,
    backgroundColor: '#ffffff',
    border: '1px solid #d7e2e4',
    boxSizing: 'border-box',
    flexShrink: 0,
    lineHeight: 1,
  };

  const imgHeight = Math.max(11, size - innerPaddingY * 2);

  return (
    <span className={className} style={badgeStyle} aria-hidden="true">
      {failed ? (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            color: accentColor,
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontSize: Math.max(10, Math.round(size * 0.44)),
            fontWeight: 800,
            letterSpacing: '0.02em',
            whiteSpace: 'nowrap',
          }}
        >
          <svg
            width={Math.max(10, Math.round(size * 0.45))}
            height={Math.max(10, Math.round(size * 0.45))}
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            <rect x="1.5" y="3" width="13" height="10" rx="2" stroke={accentColor} strokeWidth="1.6" />
            <path d="M1.5 6.5h13" stroke={accentColor} strokeWidth="1.6" />
          </svg>
          {fallbackText}
        </span>
      ) : (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          style={{
            height: imgHeight,
            width: 'auto',
            maxWidth: Math.round(size * 2.8),
            objectFit: 'contain',
            display: 'block',
          }}
        />
      )}
    </span>
  );
}

export function BcaLogo({ size = 24, className }: BankLogoProps) {
  return (
    <PaymentImageBadge
      size={size}
      className={className}
      src="/icons/payments/bca.svg"
      alt="BCA"
      fallbackText="BCA"
      accentColor="#0060AF"
    />
  );
}

export function MandiriLogo({ size = 24, className }: BankLogoProps) {
  return (
    <PaymentImageBadge
      size={size}
      className={className}
      src="/icons/payments/mandiri.svg"
      alt="Mandiri"
      fallbackText="mandiri"
      accentColor="#003A70"
      widthMultiplier={2.6}
    />
  );
}

export function BniLogo({ size = 24, className }: BankLogoProps) {
  return (
    <PaymentImageBadge
      size={size}
      className={className}
      src="/icons/payments/bni.svg"
      alt="BNI"
      fallbackText="BNI"
      accentColor="#005E6A"
    />
  );
}

export function BriLogo({ size = 24, className }: BankLogoProps) {
  return (
    <PaymentImageBadge
      size={size}
      className={className}
      src="/icons/payments/bri.svg"
      alt="BRI"
      fallbackText="BRI"
      accentColor="#0857C3"
      innerPaddingY={3}
    />
  );
}

export function PermataLogo({ size = 24, className }: BankLogoProps) {
  return (
    <PaymentImageBadge
      size={size}
      className={className}
      src="/icons/payments/permata.svg"
      alt="PermataBank"
      fallbackText="Permata"
      accentColor="#0064FF"
      widthMultiplier={2.8}
    />
  );
}

export function BjbLogo({ size = 24, className }: BankLogoProps) {
  return (
    <PaymentImageBadge
      size={size}
      className={className}
      src="/icons/payments/bjb.svg"
      alt="bank bjb"
      fallbackText="bjb"
      accentColor="#1B517E"
      innerPaddingY={3}
    />
  );
}

export function QrisLogo({ size = 24, className }: BankLogoProps) {
  return (
    <PaymentImageBadge
      size={size}
      className={className}
      src="/icons/payments/qris.svg"
      alt="QRIS"
      fallbackText="QRIS"
      accentColor="#111827"
    />
  );
}

export function GopayLogo({ size = 24, className }: BankLogoProps) {
  return (
    <PaymentImageBadge
      size={size}
      className={className}
      src="/icons/payments/gopay.svg"
      alt="GoPay"
      fallbackText="gopay"
      accentColor="#00AED6"
      widthMultiplier={2.7}
      innerPaddingY={5}
    />
  );
}

export function OvoLogo({ size = 24, className }: BankLogoProps) {
  return (
    <PaymentImageBadge
      size={size}
      className={className}
      src="/icons/payments/ovo.svg"
      alt="OVO"
      fallbackText="OVO"
      accentColor="#5726D7"
    />
  );
}

export function DanaLogo({ size = 24, className }: BankLogoProps) {
  return (
    <PaymentImageBadge
      size={size}
      className={className}
      src="/icons/payments/dana.svg"
      alt="DANA"
      fallbackText="DANA"
      accentColor="#008CEB"
      widthMultiplier={2.6}
    />
  );
}

export function ShopeePayLogo({ size = 24, className }: BankLogoProps) {
  return (
    <PaymentImageBadge
      size={size}
      className={className}
      src="/icons/payments/shopeepay.svg"
      alt="ShopeePay"
      fallbackText="ShopeePay"
      accentColor="#E8451E"
      widthMultiplier={2.7}
      innerPaddingY={3}
    />
  );
}

export const ShopeepayLogo = ShopeePayLogo;

export function CardBrandLogos({ size = 24, className }: BankLogoProps) {
  return (
    <span
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        flexShrink: 0,
      }}
      aria-hidden="true"
    >
      <PaymentImageBadge
        size={size}
        src="/icons/payments/visa.svg"
        alt="Visa"
        fallbackText="VISA"
        accentColor="#1434CB"
        widthMultiplier={1.9}
        innerPaddingY={5}
      />
      <PaymentImageBadge
        size={size}
        src="/icons/payments/mastercard.svg"
        alt="Mastercard"
        fallbackText="MC"
        accentColor="#EB001B"
        widthMultiplier={1.7}
        innerPaddingY={4}
      />
    </span>
  );
}

export const CardLogos = CardBrandLogos;

export function GagiAiLogo({ size = 28, className }: BankLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      className={className}
      aria-hidden="true"
      focusable={false}
    >
      <circle cx="20" cy="20" r="19" fill="#EAF4EE" stroke="#176B68" strokeWidth="1.6" />
      <path
        d="M25.6 12.2A10.2 10.2 0 1 0 28.4 22.4v-2.4h-8.8v3.4h5.1a6.4 6.4 0 1 1-1.2-8.4Z"
        fill="#66B39B"
        stroke="#182C35"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12.2 16.8c.9-2 2.3-3.5 4.2-4.4"
        stroke="#B5DDBE"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M18.3 17v1.1M21.8 16.9v1.1"
        stroke="#182C35"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M19.3 19.8q1 .8 2-.2"
        stroke="#182C35"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <circle cx="31.5" cy="8.8" r="5.4" fill="#176B68" stroke="#FFFFFF" strokeWidth="1.4" />
      <path
        d="M31.5 5.6l.85 2.35 2.35.85-2.35.85-.85 2.35-.85-2.35-2.35-.85 2.35-.85.85-2.35Z"
        fill="#FFF7DC"
      />
    </svg>
  );
}

export function PaymentMethodLogo({
  method,
  size = 24,
  className,
}: {
  method: PaymentMethodId | string;
  size?: number;
  className?: string;
}) {
  switch (method) {
    case 'qris':
      return <QrisLogo size={size} className={className} />;
    case 'va_bca':
      return <BcaLogo size={size} className={className} />;
    case 'va_mandiri':
      return <MandiriLogo size={size} className={className} />;
    case 'va_bni':
      return <BniLogo size={size} className={className} />;
    case 'va_bri':
      return <BriLogo size={size} className={className} />;
    case 'va_permata':
      return <PermataLogo size={size} className={className} />;
    case 'va_bjb':
      return <BjbLogo size={size} className={className} />;
    case 'ewallet_gopay':
      return <GopayLogo size={size} className={className} />;
    case 'ewallet_ovo':
      return <OvoLogo size={size} className={className} />;
    case 'ewallet_dana':
      return <DanaLogo size={size} className={className} />;
    case 'ewallet_shopeepay':
      return <ShopeePayLogo size={size} className={className} />;
    case 'card':
      return <CardBrandLogos size={size} className={className} />;
    default:
      return (
        <span
          className={className}
          aria-hidden="true"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            height: size,
            padding: '3px 8px',
            borderRadius: 7,
            backgroundColor: '#F1F5F9',
            border: '1px solid #CBD5E1',
            color: '#334155',
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontSize: Math.max(10, Math.round(size * 0.44)),
            fontWeight: 700,
            boxSizing: 'border-box',
          }}
        >
          <svg
            width={Math.max(12, Math.round(size * 0.6))}
            height={Math.max(10, Math.round(size * 0.48))}
            viewBox="0 0 18 14"
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            <rect x="1" y="1" width="16" height="12" rx="2.2" stroke="#334155" strokeWidth="1.6" />
            <path d="M1 5h16" stroke="#334155" strokeWidth="1.6" />
          </svg>
          BAYAR
        </span>
      );
  }
}
