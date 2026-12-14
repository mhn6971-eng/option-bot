import {
  ArrowUpLeft,
  ChartNoAxesCombined,
  Eye,
  EyeOff,
  Layers,
  Radio,
  Wallet,
} from '@/shared/components/icons';
import { IconButton, NavLink } from '@/shared/components/ui';
import { useApp } from '@/shared/domain/store';
import { isToday } from '@/shared/domain/calc';
import { displayNumber, fa, tone, unitNames } from '@/shared/utils/format';

function Waves() {
  return (
    <svg
      viewBox="0 0 260 130"
      className="balance-wave"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {Array.from({ length: 24 }, (_, i) => (
        <path
          key={i}
          d={`M -6 ${20 + i * 3.4} C 40 ${i * 2.4 - 14}, 42 ${120 + i * 1.3}, 110 ${103 + i * 2} S 214 ${74 + i * 4}, 269 ${132 + i * 1.5}`}
          stroke="currentColor"
          strokeWidth="0.8"
          opacity={0.11 + 0.004 * i}
        />
      ))}
    </svg>
  );
}
export function Stats() {
  const { data, hidden, setHidden, display, account, market } = useApp();
  const signalCount = data.signals.filter(s => isToday(s.at, market.now)).length;
  return (
    <div className="stats-grid">
      <section className="stat-card account-card" aria-label="موجودی آزاد حساب آزمایشی">
        <Waves />
        <div className="stat-head">
          <span className="stat-icon">
            <Wallet size={20} />
          </span>
          موجودی حساب
          <IconButton
            icon={hidden ? EyeOff : Eye}
            size={18}
            label={hidden ? 'نمایش موجودی' : 'پنهان کردن موجودی'}
            onClick={() => setHidden(!hidden)}
          />
        </div>
        <div className="stat-number">
          <bdi dir="ltr">{hidden ? '••••••' : displayNumber(account.available, display)}</bdi>
          <small>{unitNames[display.unit]}</small>
        </div>
      </section>
      <NavLink className="stat-card" to="/reports" title="گزارش سود و زیان">
        <div className="stat-head">
          <span className="stat-icon mint">
            <ChartNoAxesCombined size={20} />
          </span>
          سود و زیان کل
          <ArrowUpLeft size={17} />
        </div>
        <div className="stat-number">
          <bdi dir="ltr" className={tone(account.net)}>
            {hidden ? '••••' : displayNumber(account.net, display, true)}
          </bdi>
          <small>{unitNames[display.unit]}</small>
        </div>
      </NavLink>
      <NavLink className="stat-card" to="/positions" title="موقعیت‌های باز">
        <div className="stat-head">
          <span className="stat-icon blue">
            <Layers size={20} />
          </span>
          موقعیت‌های باز
          <ArrowUpLeft size={17} />
        </div>
        <div className="stat-number">
          <b>{fa(data.positions.length)}</b>
          <small>از {fa(data.risk.maxOpen)} موقعیت</small>
        </div>
      </NavLink>
      <NavLink className="stat-card" to="/signals" title="سیگنال‌های امروز">
        <div className="stat-head">
          <span className="stat-icon lilac">
            <Radio size={21} />
          </span>
          سیگنال‌های امروز
          <ArrowUpLeft size={17} />
        </div>
        <div className="stat-number">
          <b>{fa(signalCount)}</b>
          <small>سیگنال</small>
        </div>
      </NavLink>
    </div>
  );
}
