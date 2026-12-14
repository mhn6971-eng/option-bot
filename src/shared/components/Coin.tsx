import type { Asset } from '../domain/types';

const badges: Record<Asset, { bg: string; label: string }> = {
  AHROM: { bg: '#0f766e', label: 'اهرم' },
  FOLD: { bg: '#2563eb', label: 'فولاد' },
  FMLI: { bg: '#d97706', label: 'فملی' },
  KHODRO: { bg: '#4f46e5', label: 'خودرو' },
  SHASTA: { bg: '#059669', label: 'شستا' },
  AYAR: { bg: '#ca8a04', label: 'عیار' },
};

export function Coin({ asset, size = 36 }: { asset: Asset; size?: number }) {
  const b = badges[asset] ?? { bg: '#0f766e', label: 'بورس' };
  return (
    <svg className="coin" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="20" fill={b.bg} />
      <text
        x="20"
        y="24"
        textAnchor="middle"
        fill="#ffffff"
        fontSize="11"
        fontWeight="700"
        fontFamily="vazirmatn, Tahoma, sans-serif"
      >
        {b.label}
      </text>
    </svg>
  );
}

export function Brand() {
  return (
    <div className="brand">
      <svg width="41" height="41" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="brand-gradient" x1="0" y1="0" x2=".9" y2="1">
            <stop stopColor="#10ad92" />
            <stop offset="1" stopColor="#067565" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="18" fill="url(#brand-gradient)" />
        <rect x="12" y="20" width="40" height="31" rx="11" stroke="white" strokeWidth="4.5" />
        <path
          d="M32 20v-7M24 32v6M40 32v6M7 33v6M57 33v6"
          stroke="white"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <circle cx="32" cy="11" r="4" fill="white" />
      </svg>
      <strong>ربات آپشن</strong>
    </div>
  );
}
