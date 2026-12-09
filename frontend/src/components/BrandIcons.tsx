import type { CSSProperties } from 'react';

export type BrandIconProps = {
  size?: number;
  className?: string;
};

const strokeDefaults = (size: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
  focusable: false as const,
});

const fillDefaults = (size: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'currentColor',
  'aria-hidden': true as const,
  focusable: false as const,
});

export function WebsiteIcon({ size = 16, className }: BrandIconProps) {
  return (
    <svg {...strokeDefaults(size)} className={className}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M2.8 12h18.4" />
      <path d="M12 2.5a13.5 13.5 0 0 1 0 19" />
      <path d="M12 2.5a13.5 13.5 0 0 0 0 19" />
    </svg>
  );
}

export function CareerPortalIcon({ size = 16, className }: BrandIconProps) {
  return (
    <svg {...strokeDefaults(size)} className={className}>
      <rect x="3" y="7" width="18" height="13" rx="2.2" />
      <path d="M8.5 7V5a1.5 1.5 0 0 1 1.5-1.5h4A1.5 1.5 0 0 1 15.5 5v2" />
      <path d="M3 12.5h18" />
      <path d="M10.5 12.5v1.5h3v-1.5" />
    </svg>
  );
}

export function LinkedInIcon({ size = 16, className }: BrandIconProps) {
  return (
    <svg {...fillDefaults(size)} className={className}>
      <path d="M19.5 3h-15A1.5 1.5 0 0 0 3 4.5v15A1.5 1.5 0 0 0 4.5 21h15a1.5 1.5 0 0 0 1.5-1.5v-15A1.5 1.5 0 0 0 19.5 3ZM8.3 18.2H5.8V9.8h2.5v8.4ZM7.05 8.7a1.45 1.45 0 1 1 0-2.9 1.45 1.45 0 0 1 0 2.9Zm11.15 9.5h-2.5v-4.1c0-.98-.02-2.24-1.36-2.24-1.37 0-1.58 1.07-1.58 2.17v4.17h-2.5V9.8h2.4v1.15h.03c.34-.63 1.15-1.3 2.37-1.3 2.53 0 3 1.67 3 3.84v4.71Z" />
    </svg>
  );
}

export function InstagramIcon({ size = 16, className }: BrandIconProps) {
  return (
    <svg {...strokeDefaults(size)} className={className}>
      <rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function TikTokIcon({ size = 16, className }: BrandIconProps) {
  return (
    <svg {...fillDefaults(size)} className={className}>
      <path d="M16.6 5.82A4.47 4.47 0 0 1 14.3 3h-2.6v11.38a2.68 2.68 0 1 1-2.68-2.68c.28 0 .55.04.8.12V9.14a5.36 5.36 0 1 0 4.48 5.28V8.42a7 7 0 0 0 4.1 1.32V7.16a4.48 4.48 0 0 1-1.8-1.34Z" />
    </svg>
  );
}

export function XIcon({ size = 16, className }: BrandIconProps) {
  return (
    <svg {...fillDefaults(size)} className={className}>
      <path d="M18.24 3.5h2.9l-6.34 7.25L22.25 20.5h-5.84l-4.57-5.98L6.6 20.5H3.7l6.78-7.75L3.35 3.5h5.98l4.13 5.46 4.78-5.46Zm-1.02 15.27h1.61L8.46 5.14H6.73l10.49 13.63Z" />
    </svg>
  );
}

export function YouTubeIcon({ size = 16, className }: BrandIconProps) {
  return (
    <svg {...fillDefaults(size)} className={className}>
      <path d="M21.58 7.19a2.75 2.75 0 0 0-1.94-1.95C17.93 4.78 12 4.78 12 4.78s-5.93 0-7.64.46A2.75 2.75 0 0 0 2.42 7.2 28.7 28.7 0 0 0 2 12a28.7 28.7 0 0 0 .42 4.81 2.75 2.75 0 0 0 1.94 1.95c1.71.46 7.64.46 7.64.46s5.93 0 7.64-.46a2.75 2.75 0 0 0 1.94-1.95A28.7 28.7 0 0 0 22 12a28.7 28.7 0 0 0-.42-4.81ZM10 15.02V8.98L15.23 12 10 15.02Z" />
    </svg>
  );
}

export function EmailIcon({ size = 16, className }: BrandIconProps) {
  return (
    <svg {...strokeDefaults(size)} className={className}>
      <rect x="3" y="5" width="18" height="14" rx="2.2" />
      <path d="m3.6 7.2 8.4 6 8.4-6" />
    </svg>
  );
}

export function PhoneIcon({ size = 16, className }: BrandIconProps) {
  return (
    <svg {...strokeDefaults(size)} className={className}>
      <path d="M5.5 4.5h3.2l1.5 4.1-2 1.5a13.2 13.2 0 0 0 5.7 5.7l1.5-2 4.1 1.5v3.2a1.8 1.8 0 0 1-1.9 1.8A15.6 15.6 0 0 1 3.7 6.4 1.8 1.8 0 0 1 5.5 4.5Z" />
    </svg>
  );
}

export function LocationIcon({ size = 16, className }: BrandIconProps) {
  return (
    <svg {...strokeDefaults(size)} className={className}>
      <path d="M12 21s6.5-5.7 6.5-10.7a6.5 6.5 0 1 0-13 0C5.5 15.3 12 21 12 21Z" />
      <circle cx="12" cy="10.3" r="2.3" />
    </svg>
  );
}

export function UsersCountIcon({ size = 16, className }: BrandIconProps) {
  return (
    <svg {...strokeDefaults(size)} className={className}>
      <circle cx="9.2" cy="8.2" r="3.2" />
      <path d="M3.5 19a5.7 5.7 0 0 1 11.4 0" />
      <path d="M15.8 5.4a2.9 2.9 0 0 1 0 5.6" />
      <path d="M17.2 13.7a4.8 4.8 0 0 1 3.5 4.6" />
    </svg>
  );
}

export function TrendChartIcon({ size = 16, className }: BrandIconProps) {
  return (
    <svg {...strokeDefaults(size)} className={className}>
      <path d="M3.5 19.5h17" />
      <path d="M4.5 15.2 9.5 10.5l3.7 3.2 6.3-7.2" />
      <path d="M15.5 6.5h4v4" />
    </svg>
  );
}

export function SparkleAiIcon({ size = 16, className }: BrandIconProps) {
  return (
    <svg {...strokeDefaults(size)} className={className}>
      <path d="M12 3.2 14.1 8.9 19.8 11l-5.7 2.1L12 18.8l-2.1-5.7L4.2 11l5.7-2.1L12 3.2Z" />
      <path d="M18.5 3.8v2.6" />
      <path d="M17.2 5.1h2.6" />
    </svg>
  );
}

export function UserProfileIcon({ size = 16, className }: BrandIconProps) {
  return (
    <svg {...strokeDefaults(size)} className={className}>
      <circle cx="12" cy="8.2" r="3.6" />
      <path d="M4.8 19.5a7.2 7.2 0 0 1 14.4 0" />
    </svg>
  );
}

export function SettingsGearIcon({ size = 16, className }: BrandIconProps) {
  return (
    <svg {...strokeDefaults(size)} className={className}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  );
}

export function LogoutIcon({ size = 16, className }: BrandIconProps) {
  return (
    <svg {...strokeDefaults(size)} className={className}>
      <path d="M9 21H5.5A2 2 0 0 1 3.5 19V5a2 2 0 0 1 2-2H9" />
      <path d="M15.5 16.5 20 12l-4.5-4.5" />
      <path d="M20 12H9" />
    </svg>
  );
}

type SourceBadgeMeta = {
  label: string;
  dotColor: string;
  bgColor: string;
  textColor: string;
  icon: 'portal' | 'globe' | 'linkedin' | 'briefcase';
};

const SOURCE_META_MAP: Record<string, SourceBadgeMeta> = {
  'portal-jabar': {
    label: 'Portal Jabar',
    dotColor: '#1d4ed8',
    bgColor: '#eff6ff',
    textColor: '#1e3a8a',
    icon: 'portal',
  },
  remotive: {
    label: 'Remotive',
    dotColor: '#047857',
    bgColor: '#ecfdf5',
    textColor: '#065f46',
    icon: 'globe',
  },
  arbeitnow: {
    label: 'Arbeitnow',
    dotColor: '#6d28d9',
    bgColor: '#f5f3ff',
    textColor: '#4c1d95',
    icon: 'globe',
  },
  jobicy: {
    label: 'Jobicy',
    dotColor: '#0e7490',
    bgColor: '#ecfeff',
    textColor: '#155e75',
    icon: 'globe',
  },
  greenhouse: {
    label: 'Greenhouse',
    dotColor: '#15803d',
    bgColor: '#f0fdf4',
    textColor: '#166534',
    icon: 'briefcase',
  },
  lever: {
    label: 'Lever',
    dotColor: '#b45309',
    bgColor: '#fffbeb',
    textColor: '#78350f',
    icon: 'briefcase',
  },
  workday: {
    label: 'Workday',
    dotColor: '#0369a1',
    bgColor: '#f0f9ff',
    textColor: '#0c4a6e',
    icon: 'briefcase',
  },
  smartrecruiters: {
    label: 'SmartRecruiters',
    dotColor: '#0f766e',
    bgColor: '#f0fdfa',
    textColor: '#115e59',
    icon: 'briefcase',
  },
  ashby: {
    label: 'Ashby',
    dotColor: '#4338ca',
    bgColor: '#eef2ff',
    textColor: '#312e81',
    icon: 'briefcase',
  },
  workable: {
    label: 'Workable',
    dotColor: '#047857',
    bgColor: '#ecfdf5',
    textColor: '#065f46',
    icon: 'briefcase',
  },
  jsearch: {
    label: 'JSearch',
    dotColor: '#1d4ed8',
    bgColor: '#eff6ff',
    textColor: '#1e3a8a',
    icon: 'portal',
  },
  'jobstreet-jsearch': {
    label: 'JobStreet',
    dotColor: '#1d4ed8',
    bgColor: '#eff6ff',
    textColor: '#1e3a8a',
    icon: 'portal',
  },
  'glints-jsearch': {
    label: 'Glints',
    dotColor: '#b45309',
    bgColor: '#fffbeb',
    textColor: '#78350f',
    icon: 'portal',
  },
  'linkedin-jsearch': {
    label: 'LinkedIn',
    dotColor: '#0a66c2',
    bgColor: '#eff6ff',
    textColor: '#0a488f',
    icon: 'linkedin',
  },
  'indeed-jsearch': {
    label: 'Indeed',
    dotColor: '#2557a7',
    bgColor: '#eff6ff',
    textColor: '#1e3a8a',
    icon: 'portal',
  },
  jooble: {
    label: 'Jooble',
    dotColor: '#be123c',
    bgColor: '#fff1f2',
    textColor: '#881337',
    icon: 'portal',
  },
  adzuna: {
    label: 'Adzuna',
    dotColor: '#15803d',
    bgColor: '#f0fdf4',
    textColor: '#166534',
    icon: 'portal',
  },
  jsonld: {
    label: 'Situs Perusahaan',
    dotColor: '#475569',
    bgColor: '#f8fafc',
    textColor: '#334155',
    icon: 'globe',
  },
};

function resolveSourceMeta(source: string): SourceBadgeMeta {
  const key = source.trim().toLowerCase();
  if (key && Object.hasOwn(SOURCE_META_MAP, key)) {
    return SOURCE_META_MAP[key];
  }
  return {
    label: key ? key.replace(/[-_]+/g, ' ') : 'Portal Karier',
    dotColor: '#475569',
    bgColor: '#f1f5f9',
    textColor: '#334155',
    icon: 'portal',
  };
}

export function SourcePortalBadge({
  source,
  className,
}: {
  source: string;
  className?: string;
}) {
  const key = source.trim().toLowerCase() || 'portal-jabar';
  const meta = resolveSourceMeta(key);
  const pillStyle: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.35rem',
    padding: '0.2rem 0.55rem',
    borderRadius: '999px',
    fontSize: '0.75rem',
    fontWeight: 600,
    lineHeight: 1.2,
    backgroundColor: meta.bgColor,
    color: meta.textColor,
    border: '1px solid rgba(15, 23, 42, 0.08)',
    whiteSpace: 'nowrap',
  };

  return (
    <span
      className={className ? `tg-source-badge ${className}` : 'tg-source-badge'}
      data-source={key}
      style={pillStyle}
    >
      {meta.icon === 'linkedin' ? (
        <LinkedInIcon size={12} />
      ) : meta.icon === 'globe' ? (
        <WebsiteIcon size={12} />
      ) : meta.icon === 'briefcase' ? (
        <CareerPortalIcon size={12} />
      ) : (
        <span
          aria-hidden="true"
          style={{
            width: 7,
            height: 7,
            borderRadius: '999px',
            backgroundColor: meta.dotColor,
            flexShrink: 0,
          }}
        />
      )}
      <span>{meta.label}</span>
    </span>
  );
}
