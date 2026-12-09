import type { SVGProps } from 'react';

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

function badgeSvgProps(
  size: number,
  viewBoxWidth: number,
  viewBoxHeight: number,
  className?: string,
): SVGProps<SVGSVGElement> {
  return {
    width: Math.round((size * viewBoxWidth) / viewBoxHeight),
    height: size,
    viewBox: `0 0 ${viewBoxWidth} ${viewBoxHeight}`,
    fill: 'none',
    className,
    'aria-hidden': true,
    focusable: false,
  };
}

export function BcaLogo({ size = 24, className }: BankLogoProps) {
  return (
    <svg {...badgeSvgProps(size, 76, 28, className)}>
      <rect x="0.5" y="0.5" width="75" height="27" rx="6" fill="#005BAA" stroke="#00498A" />
      <g transform="translate(8, 6)">
        <path
          d="M8.5 1.2a6.8 6.8 0 0 0-6.6 5.3h3.2a3.7 3.7 0 0 1 3.4-2.4c1.4 0 2.6.8 3.2 1.9l2.6-1.4A6.8 6.8 0 0 0 8.5 1.2Z"
          fill="#FFFFFF"
        />
        <path
          d="M1.9 9.5a6.8 6.8 0 0 0 6.6 5.3 6.8 6.8 0 0 0 5.8-3.4l-2.6-1.4a3.7 3.7 0 0 1-3.2 1.9 3.7 3.7 0 0 1-3.4-2.4H1.9Z"
          fill="#7CC4FF"
        />
        <circle cx="8.5" cy="8" r="2.1" fill="#FFFFFF" />
      </g>
      <text
        x="28"
        y="19"
        fill="#FFFFFF"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontSize="13.5"
        fontWeight="800"
        letterSpacing="0.04em"
      >
        BCA
      </text>
    </svg>
  );
}

export function MandiriLogo({ size = 24, className }: BankLogoProps) {
  return (
    <svg {...badgeSvgProps(size, 84, 28, className)}>
      <rect x="0.5" y="0.5" width="83" height="27" rx="6" fill="#003D79" stroke="#002D59" />
      <path
        d="M8 7.6c12.5-3.2 28.5-3.4 45.2-1.2 7.5 1 14.3 2.5 21.8 4.4-8.2-1.1-15.4-1.8-23-2.1-15.8-.7-31-.1-44 2.1Z"
        fill="#F6A800"
      />
      <text
        x="11"
        y="20.5"
        fill="#FFFFFF"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontSize="12.5"
        fontWeight="700"
        letterSpacing="0.02em"
      >
        mandiri
      </text>
    </svg>
  );
}

export function BniLogo({ size = 24, className }: BankLogoProps) {
  return (
    <svg {...badgeSvgProps(size, 76, 28, className)}>
      <rect x="0.5" y="0.5" width="75" height="27" rx="6" fill="#FFFFFF" stroke="#D7E2E4" />
      <rect x="1" y="1" width="22" height="26" rx="5" fill="#F15A22" />
      <path
        d="M5.5 18.5c2.2-4.6 5.2-7.5 11.2-9.5-3.2 2.4-5.4 5.3-6.6 9.5H5.5Z"
        fill="#FFFFFF"
        opacity="0.92"
      />
      <text
        x="29"
        y="19"
        fill="#005E6A"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontSize="13.5"
        fontWeight="900"
        letterSpacing="0.05em"
      >
        BNI
      </text>
    </svg>
  );
}

export function BriLogo({ size = 24, className }: BankLogoProps) {
  return (
    <svg {...badgeSvgProps(size, 76, 28, className)}>
      <rect x="0.5" y="0.5" width="75" height="27" rx="6" fill="#00529C" stroke="#003E78" />
      <g transform="translate(8, 6)">
        <rect x="0" y="0" width="16" height="16" rx="3.5" fill="#FFFFFF" />
        <path
          d="M4 3.5h5.2c1.8 0 2.8.8 2.8 2.1 0 .9-.5 1.6-1.4 1.9 1.1.3 1.8 1.1 1.8 2.2 0 1.5-1.2 2.5-3.2 2.5H4V3.5Zm2.4 3.4h2.1c.7 0 1.1-.3 1.1-.8s-.4-.8-1.1-.8H6.4v1.6Zm0 3.5h2.3c.8 0 1.3-.3 1.3-.9 0-.6-.5-.9-1.3-.9H6.4v1.8Z"
          fill="#00529C"
        />
      </g>
      <text
        x="30"
        y="19"
        fill="#FFFFFF"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontSize="13.5"
        fontWeight="800"
        letterSpacing="0.06em"
      >
        BRI
      </text>
    </svg>
  );
}

export function PermataLogo({ size = 24, className }: BankLogoProps) {
  return (
    <svg {...badgeSvgProps(size, 92, 28, className)}>
      <rect x="0.5" y="0.5" width="91" height="27" rx="6" fill="#FFFFFF" stroke="#DCE5DA" />
      <g transform="translate(8, 6)">
        <path d="M8 1 14 7.5 8 14 2 7.5Z" fill="#65B32E" />
        <path d="M8 4 11.2 7.5 8 11 4.8 7.5Z" fill="#FFFFFF" />
        <path d="M8 5.6 9.8 7.5 8 9.4 6.2 7.5Z" fill="#1E293B" />
      </g>
      <text
        x="27"
        y="18.2"
        fill="#1E293B"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontSize="11.5"
        fontWeight="700"
        letterSpacing="0.01em"
      >
        Permata
      </text>
    </svg>
  );
}

export function BjbLogo({ size = 24, className }: BankLogoProps) {
  return (
    <svg {...badgeSvgProps(size, 76, 28, className)}>
      <rect x="0.5" y="0.5" width="75" height="27" rx="6" fill="#00589C" stroke="#00447A" />
      <path d="M7 18.5c3.2-5 7.4-8.2 13.5-9.8-3.8 2.6-6.2 5.4-7.4 9.8H7Z" fill="#F4B400" />
      <path d="M12.5 18.5c2.1-3.1 5-5.3 9-6.6-2.4 1.8-4.1 3.7-5 6.6h-4Z" fill="#46B3E6" />
      <text
        x="27"
        y="19"
        fill="#FFFFFF"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontSize="14"
        fontWeight="800"
        letterSpacing="0.03em"
      >
        bjb
      </text>
    </svg>
  );
}

export function QrisLogo({ size = 24, className }: BankLogoProps) {
  return (
    <svg {...badgeSvgProps(size, 76, 28, className)}>
      <rect x="0.5" y="0.5" width="75" height="27" rx="6" fill="#FFFFFF" stroke="#D1D5DB" />
      <g transform="translate(8, 6.5)">
        <path d="M0 4V1.5A1.5 1.5 0 0 1 1.5 0H4" stroke="#DC2626" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M11 0h2.5A1.5 1.5 0 0 1 15 1.5V4" stroke="#111827" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M15 11v2.5a1.5 1.5 0 0 1-1.5 1.5H11" stroke="#DC2626" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M4 15H1.5A1.5 1.5 0 0 1 0 13.5V11" stroke="#111827" strokeWidth="1.8" strokeLinecap="round" />
        <rect x="3.5" y="3.5" width="3.2" height="3.2" rx="0.5" fill="#111827" />
        <rect x="8.3" y="3.5" width="3.2" height="3.2" rx="0.5" fill="#DC2626" />
        <rect x="3.5" y="8.3" width="3.2" height="3.2" rx="0.5" fill="#111827" />
        <rect x="8.6" y="8.6" width="2.6" height="2.6" rx="0.4" fill="#111827" />
      </g>
      <text
        x="28"
        y="19"
        fill="#111827"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontSize="13.5"
        fontWeight="900"
        letterSpacing="0.06em"
      >
        QRIS
      </text>
    </svg>
  );
}

export function GopayLogo({ size = 24, className }: BankLogoProps) {
  return (
    <svg {...badgeSvgProps(size, 84, 28, className)}>
      <rect x="0.5" y="0.5" width="83" height="27" rx="6" fill="#FFFFFF" stroke="#D6EEF5" />
      <circle cx="15" cy="14" r="7.5" fill="#00AED6" />
      <circle cx="15" cy="14" r="3.2" fill="#FFFFFF" />
      <text
        x="27"
        y="18.2"
        fill="#0F172A"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontSize="12.5"
        fontWeight="800"
        letterSpacing="-0.01em"
      >
        gopay
      </text>
    </svg>
  );
}

export function OvoLogo({ size = 24, className }: BankLogoProps) {
  return (
    <svg {...badgeSvgProps(size, 74, 28, className)}>
      <rect x="0.5" y="0.5" width="73" height="27" rx="6" fill="#4C3494" stroke="#3B257A" />
      <circle cx="19" cy="14" r="5" stroke="#FFFFFF" strokeWidth="2.5" />
      <path d="M29.5 9.2 34 19l4.5-9.8" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="49" cy="14" r="5" stroke="#FFFFFF" strokeWidth="2.5" />
    </svg>
  );
}

export function DanaLogo({ size = 24, className }: BankLogoProps) {
  return (
    <svg {...badgeSvgProps(size, 82, 28, className)}>
      <rect x="0.5" y="0.5" width="81" height="27" rx="6" fill="#118EEA" stroke="#0C78CA" />
      <path
        d="M8.5 11.2c2.2-1.8 4.4-1.8 6.8-.2 2.2 1.5 4.2 1.4 6.2-.2v6.6c-2 1.6-4 1.7-6.2.2-2.4-1.6-4.6-1.6-6.8.2v-6.6Z"
        fill="#FFFFFF"
      />
      <text
        x="27"
        y="18.5"
        fill="#FFFFFF"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontSize="12.5"
        fontWeight="800"
        letterSpacing="0.04em"
      >
        DANA
      </text>
    </svg>
  );
}

export function ShopeePayLogo({ size = 24, className }: BankLogoProps) {
  return (
    <svg {...badgeSvgProps(size, 96, 28, className)}>
      <rect x="0.5" y="0.5" width="95" height="27" rx="6" fill="#EE4D2D" stroke="#D13C1F" />
      <g transform="translate(8, 6.5)">
        <rect x="1" y="3.5" width="13" height="11" rx="2.2" fill="#FFFFFF" />
        <path d="M4.5 3.5V2.6a3 3 0 0 1 6 0v.9" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
        <path
          d="M9.6 7.2c-.6-.4-1.3-.6-2.1-.6-1.1 0-1.8.5-1.8 1.2 0 .8.8 1.1 2 1.4 1.3.3 2.1.7 2.1 1.7 0 1-.9 1.7-2.2 1.7-.9 0-1.8-.3-2.4-.8"
          stroke="#EE4D2D"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </g>
      <text
        x="27"
        y="18.2"
        fill="#FFFFFF"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontSize="11.2"
        fontWeight="800"
        letterSpacing="-0.01em"
      >
        ShopeePay
      </text>
    </svg>
  );
}

export function CardBrandLogos({ size = 24, className }: BankLogoProps) {
  return (
    <svg {...badgeSvgProps(size, 96, 28, className)}>
      <rect x="0.5" y="0.5" width="95" height="27" rx="6" fill="#FFFFFF" stroke="#D5DCE4" />
      <rect x="4" y="4" width="42" height="20" rx="4" fill="#F8FAFC" stroke="#E2E8F0" />
      <text
        x="9.5"
        y="18"
        fill="#1A1F71"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontSize="11.5"
        fontWeight="900"
        fontStyle="italic"
        letterSpacing="0.03em"
      >
        VISA
      </text>
      <path d="M8.5 8.5h6l-2.2 2.4H8.5Z" fill="#F7B600" />
      <rect x="50" y="4" width="42" height="20" rx="4" fill="#1E293B" />
      <circle cx="65.5" cy="14" r="6" fill="#EB001B" />
      <circle cx="76.5" cy="14" r="6" fill="#F79E1B" />
      <path
        d="M71 9.4a6 6 0 0 1 0 9.2 6 6 0 0 1 0-9.2Z"
        fill="#FF5F00"
      />
    </svg>
  );
}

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
        <svg {...badgeSvgProps(size, 64, 28, className)}>
          <rect x="0.5" y="0.5" width="63" height="27" rx="6" fill="#F1F5F9" stroke="#CBD5E1" />
          <rect x="10" y="8" width="18" height="12" rx="2.2" stroke="#334155" strokeWidth="1.6" />
          <path d="M10 12h18" stroke="#334155" strokeWidth="1.6" />
          <text
            x="33"
            y="18"
            fill="#334155"
            fontFamily="system-ui, -apple-system, sans-serif"
            fontSize="10.5"
            fontWeight="700"
          >
            BAYAR
          </text>
        </svg>
      );
  }
}
