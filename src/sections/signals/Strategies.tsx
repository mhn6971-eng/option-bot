import { useState } from 'react';
import { Activity, ArrowLeft, ChartLine, Radar, Save, SlidersHorizontal } from '@/shared/components/icons';
import { Field, Hint, Modal, NavLink, NumberField, Pairs, Toggle } from '@/shared/components/ui';
import { assetNames, assets, assetSymbols, strategyNames, strategySchema } from '@/shared/domain/types';
import type { StrategyId, StrategyParams } from '@/shared/domain/types';
import { useApp } from '@/shared/domain/store';
import { fa, parseNumber } from '@/shared/utils/format';
import { StrategyLibrary } from './StrategyLibrary';

const info = {
  ma: {
    Icon: ChartLine,
    color: 'mint',
    text: 'تقاطع صعودی میانگین کوتاه و بلند برای ورود به Call و تقاطع نزولی برای ورود به Put بررسی می‌شود.',
  },
  breakout: {
    Icon: Radar,
    color: 'blue',
    text: 'بسته شدن بالاتر از سقف دورهٔ قبلی برای Call و پایین‌تر از کف همان دوره برای Put بررسی می‌شود.',
  },
  iv: {
    Icon: Activity,
    color: 'lilac',
    text: 'در IV پایین، ورود به Call نزدیک قیمت پایه و در IV بالا، خروج از همان موقعیت بررسی می‌شود.',
  },
};
const fields = {
  fast: 'دورهٔ کوتاه',
  slow: 'دورهٔ بلند',
  lookback: 'تعداد کندل‌های گذشته',
  minIV: 'آستانهٔ ورود (٪)',
  maxIV: 'آستانهٔ خروج (٪)',
  minDays: 'کمترین روز تا سررسید',
  maxDays: 'بیشترین روز تا سررسید',
  lots: 'تعداد بسته در هر ورود',
};
const groups: Record<StrategyId, (keyof typeof fields)[]> = {
  ma: ['fast', 'slow'],
  breakout: ['lookback'],
  iv: ['minIV', 'maxIV'],
};
function EditStrategy({
  rule,
  save,
  close,
}: {
  rule: StrategyParams;
  save: (s: StrategyParams) => boolean;
  close: () => void;
}) {
  const [draft, setDraft] = useState(() =>
    Object.fromEntries(Object.keys(fields).map(k => [k, String(rule[k as keyof StrategyParams])])),
  );
  const [asset, setAsset] = useState(rule.asset);
  const [invalid, setInvalid] = useState(false);
  const apply = () => {
    const values = Object.fromEntries(Object.entries(draft).map(([key, v]) => [key, parseNumber(v)]));
    const valid = strategySchema.safeParse({ ...rule, ...values, asset });
    if (!valid.success) {
      setInvalid(true);
      return;
    }
    if (save(valid.data)) close();
  };
  const field = (key: keyof typeof fields) => (
    <NumberField
      key={key}
      label={fields[key]}
      value={draft[key]}
      onChange={v => {
        setDraft({ ...draft, [key]: v });
        setInvalid(false);
      }}
    />
  );
  return (
    <Modal title={strategyNames[rule.id]} subtitle="بازهٔ تحلیل: کندل پنج‌دقیقه‌ای بسته‌شده" onClose={close}>
      <div className="stack">
        <p className="caption">{info[rule.id].text}</p>
        <div className="form-grid">
          <Field label="دارایی پایه">
            <select value={asset} onChange={e => setAsset(e.target.value as typeof asset)}>
              {assets.map(a => (
                <option value={a} key={a}>
                  {assetNames[a]} ({a})
                </option>
              ))}
            </select>
          </Field>
          {field('lots')}
          {groups[rule.id].map(field)}
          {field('minDays')}
          {field('maxDays')}
        </div>
        {invalid ? (
          <Hint warning>
            روزها باید بین ۰ و ۷۳۰ و به ترتیب صعودی باشند. دوره‌ها بین ۲ و ۱۵۰، آستانه‌ها صعودی و تعداد بسته
            عدد صحیح مثبت است.
          </Hint>
        ) : (
          <Hint>
            نزدیک‌ترین قیمت اعمال به دارایی پایه انتخاب می‌شود. در صورت سیگنال معکوس ابتدا موقعیت قبلی بسته
            می‌شود.
          </Hint>
        )}
        <div className="actions">
          <button className="button primary" onClick={apply}>
            <Save size={16} />
            ذخیره
          </button>
          <button className="button outline" onClick={close}>
            انصراف
          </button>
        </div>
      </div>
    </Modal>
  );
}
export function Strategies() {
  const { data, configure, running, busy, canEdit, market } = useApp();
  const [edit, setEdit] = useState<StrategyParams | null>(null);
  const save = (rule: StrategyParams) =>
    configure(
      { strategies: data.strategies.map(s => (s.id === rule.id ? rule : s)) },
      `استراتژی ${strategyNames[rule.id]} (${rule.asset}) ${rule.enabled ? 'فعال و ذخیره' : 'غیرفعال'} شد.`,
    ).ok;
  return (
    <div className="stack">
      <section className="panel section-head">
        <div>
          <h2>قواعد ورود و خروج</h2>
          <p>
            بررسی روی کندل‌های بسته‌شدهٔ ۵ دقیقه‌ای • {fa(data.strategies.filter(s => s.enabled).length)}{' '}
            استراتژی فعال
          </p>
        </div>
        <NavLink to="/signals" className="button soft compact">
          بررسی سیگنال‌ها
          <ArrowLeft size={16} />
        </NavLink>
      </section>
      <div className="strategy-grid">
        {data.strategies.map(s => {
          const { Icon, text, color } = info[s.id];
          return (
            <article className="panel strategy-card" key={s.id}>
              <div className="spread">
                <span className={`stat-icon ${color}`}>
                  <Icon size={22} />
                </span>
                <Toggle
                  label={`فعال‌سازی ${strategyNames[s.id]}`}
                  checked={s.enabled}
                  disabled={running || busy || !canEdit}
                  onChange={enabled => save({ ...s, enabled })}
                />
              </div>
              <div>
                <h2>{strategyNames[s.id]}</h2>
                <p>{text}</p>
              </div>
              <Pairs
                items={[
                  ['دارایی پایه', <bdi>{assetSymbols[s.asset]} / ریال</bdi>],
                  [
                    s.id === 'iv' ? 'ورود و خروج' : s.id === 'ma' ? 'دوره‌ها' : 'دورهٔ بررسی',
                    s.id === 'iv'
                      ? `${fa(s.minIV)} و ${fa(s.maxIV)} درصد`
                      : s.id === 'ma'
                        ? `${fa(s.fast)} و ${fa(s.slow)}`
                        : `${fa(s.lookback)} کندل`,
                  ],
                  ['بازهٔ سررسید', `${fa(s.minDays)} تا ${fa(s.maxDays)} روز`],
                  ['حجم سفارش', `${fa(s.lots)} بسته`],
                ]}
              />
              <button
                className="button outline"
                disabled={running || busy || !canEdit}
                onClick={() => setEdit(s)}
              >
                <SlidersHorizontal size={17} />
                تنظیم پارامترها
              </button>
            </article>
          );
        })}
      </div>
      <Hint>
        {running
          ? 'برای ویرایش پارامترها ابتدا ربات را متوقف کنید.'
          : 'فعال کردن یک استراتژی به‌تنهایی سفارشی ثبت نمی‌کند. برای ورود خودکار آزمایشی، «شروع ربات» را بزنید.'}{' '}
        با غیرفعال شدن استراتژی، حد ضرر و سود موقعیت‌های قبلی همچنان در صفحهٔ فعال بررسی می‌شوند.
      </Hint>
      {edit && <EditStrategy rule={edit} save={save} close={() => setEdit(null)} />}
      <StrategyLibrary board={market.board} asset={market.asset} live={market.live} />
    </div>
  );
}
