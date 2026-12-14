import { useId } from 'react';
import type { Asset } from '../domain/types';
export function Coin({ asset, size = 36 }: { asset: Asset; size?: number }) {
  const gradient = useId().replace(/:/g, '');
  return (
    <svg className="coin" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      {asset === 'BTC' && (
        <>
          <circle cx="20" cy="20" r="20" fill="#F79B25" />
          <g transform="rotate(14 20 20)" fill="white">
            <path
              fillRule="evenodd"
              d="M12 10.8h10.5c4.2 0 6.6 1.7 6.6 4.8 0 2.1-1.2 3.55-3 4.1 2.35.48 3.8 2.04 3.8 4.37 0 3.45-2.67 5.3-7.7 5.3H12v-2.75h1.65c.98 0 1.15-.44 1.15-1.3V14.94c0-1-.39-1.35-1.31-1.35H12zm7.2 2.95v4.8h2.08c2.3 0 3.43-.9 3.43-2.48 0-1.44-1.08-2.32-3.6-2.32zm0 7.47v5.23h2.5c2.39 0 3.72-.86 3.72-2.65 0-1.68-1.33-2.58-4.23-2.58z"
            />
            <path d="M17.1 7h2.4v5h-2.4zm4.2 0h2.4v5h-2.4zm-4.2 21h2.4v5h-2.4zm4.2 0h2.4v5h-2.4z" />
          </g>
        </>
      )}
      {asset === 'ETH' && (
        <>
          <circle cx="20" cy="20" r="20" fill="#627EEA" />
          <path d="M20 5.5 11 20.4l9 5.3zM20 27.5 11 22l9 12.5z" fill="#fff" />
          <path d="M20 5.5 29 20.4l-9 5.3zM20 27.5 29 22l-9 12.5z" fill="#b7c6ff" />
          <path d="m11 20.4 9-4v9.3z" fill="#d9e1ff" />
          <path d="m29 20.4-9-4v9.3z" fill="#95adfa" />
        </>
      )}
      {asset === 'SOL' && (
        <>
          <defs>
            <linearGradient id={gradient} x1=".8" y1="0" x2=".2" y2="1">
              <stop stopColor="#17ffc1" />
              <stop offset="1" stopColor="#ac4bff" />
            </linearGradient>
          </defs>
          <circle cx="20" cy="20" r="20" fill="#121420" />
          <path
            fill={`url(#${gradient})`}
            d="M12.5 10.5H32l-4.5 4.6H8zm-4.5 7H27.5l4.5 4.6H12.5zm4.5 7H32l-4.5 4.6H8z"
          />
        </>
      )}
      {asset === 'XRP' && (
        <>
          <circle cx="20" cy="20" r="20" fill="#262d36" />
          <path
            fill="#fff"
            d="M8 11h4.5l4.8 4.7a4 4 0 0 0 5.4 0l4.8-4.7H32l-7.1 6.9a7 7 0 0 1-9.8 0zm0 18h4.5l4.8-4.7a4 4 0 0 1 5.4 0l4.8 4.7H32l-7.1-6.9a7 7 0 0 0-9.8 0z"
          />
        </>
      )}
      {asset === 'AVAX' && (
        <>
          <circle cx="20" cy="20" r="20" fill="#E94A4A" />
          <path
            fill="white"
            d="M18.6 9a1.55 1.55 0 0 1 2.8 0l3.1 5.4c.55 1.05.56 1.8-.12 2.97l-6 10.28c-.61 1.05-1.39 1.55-2.76 1.55H9.4c-1.34 0-1.91-.99-1.22-2.2zm6.75 12.61c.63-1.12 1.67-1.12 2.3 0L30.95 27.32c.62 1.07.13 1.88-1.15 1.88h-6.6c-1.26 0-1.8-.81-1.15-1.88z"
          />
        </>
      )}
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
