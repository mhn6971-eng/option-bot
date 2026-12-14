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
      <img className="brand-mark" src="./icons/icon-192.png" alt="" aria-hidden="true" />
      <strong>محسن‌بات</strong>
    </div>
  );
}
