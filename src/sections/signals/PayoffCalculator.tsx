import { useEffect, useMemo, useState } from 'react';
import { Calculator, Plus, X } from '@/shared/components/icons';
import { Field, Hint, Money, NumberField } from '@/shared/components/ui';
import { payoffScenarios } from '@/shared/domain/option-payoff';
import type { PayoffInstrument, PayoffLeg, PayoffSide } from '@/shared/domain/option-payoff';
import { fa, parseNumber } from '@/shared/utils/format';

interface DraftLeg {
  instrument: PayoffInstrument;
  side: PayoffSide;
  quantity: string;
  strike: string;
  entryPrice: string;
  multiplier: string;
}

const newLeg = (): DraftLeg => ({
  instrument: 'call',
  side: 'long',
  quantity: '1',
  strike: '',
  entryPrice: '',
  multiplier: '1000',
});

function parseLeg(draft: DraftLeg): PayoffLeg | null {
  const quantity = parseNumber(draft.quantity);
  const strike = draft.instrument === 'underlying' ? 0 : parseNumber(draft.strike);
  const entryPrice = parseNumber(draft.entryPrice);
  const multiplier = parseNumber(draft.multiplier);
  if (
    !Number.isInteger(quantity) || quantity <= 0 ||
    !Number.isFinite(strike) || (draft.instrument !== 'underlying' && strike <= 0) ||
    !Number.isFinite(entryPrice) || entryPrice < 0 ||
    !Number.isFinite(multiplier) || multiplier <= 0
  ) return null;
  return { instrument: draft.instrument, side: draft.side, quantity, strike, entryPrice, multiplier };
}

export function PayoffCalculator({ referenceSpot }: { referenceSpot: number | null }) {
  const [legs, setLegs] = useState<DraftLeg[]>([newLeg()]);
  const [maximum, setMaximum] = useState('');
  useEffect(() => {
    if (!maximum && referenceSpot && Number.isFinite(referenceSpot) && referenceSpot > 0)
      setMaximum(String(Math.round(referenceSpot * 2)));
  }, [maximum, referenceSpot]);

  const parsedLegs = useMemo(() => legs.map(parseLeg), [legs]);
  const validLegs = parsedLegs.every((leg): leg is PayoffLeg => leg !== null) ? parsedLegs : null;
  const maxPrice = parseNumber(maximum);
  const scenarios = useMemo(() => {
    if (!validLegs || !Number.isFinite(maxPrice) || maxPrice <= 0) return [];
    try {
      return payoffScenarios(validLegs, maxPrice, 8);
    } catch {
      return [];
    }
  }, [validLegs, maxPrice]);

  const updateLeg = (index: number, patch: Partial<DraftLeg>) =>
    setLegs(current => current.map((leg, i) => i === index ? { ...leg, ...patch } : leg));
  const removeLeg = (index: number) => setLegs(current => current.filter((_, i) => i !== index));

  return (
    <section className="payoff-tool" aria-labelledby="payoff-tool-title">
      <div className="payoff-heading">
        <div>
          <h3 id="payoff-tool-title"><Calculator size={19} /> محاسبه‌گر ترکیب دلخواه</h3>
          <p>برای هر پایه نوع، جهت، تعداد، قیمت اعمال، قیمت ورود و اندازهٔ قرارداد را وارد کنید.</p>
        </div>
        <button
          className="button soft compact"
          type="button"
          disabled={legs.length >= 6}
          onClick={() => setLegs(current => [...current, newLeg()])}
        >
          <Plus size={16} /> افزودن پایه
        </button>
      </div>

      <div className="payoff-legs">
        {legs.map((leg, index) => (
          <div className="payoff-leg-row" key={index}>
            <Field label={`پایهٔ ${fa(index + 1)} · ابزار`}>
              <select
                value={leg.instrument}
                onChange={event => {
                  const instrument = event.target.value as PayoffInstrument;
                  updateLeg(index, {
                    instrument,
                    strike: instrument === 'underlying' ? '0' : '',
                    multiplier: instrument === 'underlying' ? '1' : '1000',
                  });
                }}
              >
                <option value="call">اختیار خرید Call</option>
                <option value="put">اختیار فروش Put</option>
                <option value="underlying">دارایی پایه</option>
              </select>
            </Field>
            <Field label="سمت">
              <select value={leg.side} onChange={event => updateLeg(index, { side: event.target.value as PayoffSide })}>
                <option value="long">خرید (Long)</option>
                <option value="short">فروش (Short)</option>
              </select>
            </Field>
            <NumberField label="تعداد" value={leg.quantity} onChange={value => updateLeg(index, { quantity: value })} />
            <NumberField
              label={leg.instrument === 'underlying' ? 'قیمت اعمال' : 'قیمت اعمال'}
              value={leg.strike}
              disabled={leg.instrument === 'underlying'}
              onChange={value => updateLeg(index, { strike: value })}
            />
            <NumberField
              label={leg.instrument === 'underlying' ? 'بهای ورود هر سهم' : 'حق‌بیمهٔ ورود'}
              value={leg.entryPrice}
              onChange={value => updateLeg(index, { entryPrice: value })}
            />
            <NumberField
              label="اندازهٔ هر واحد"
              value={leg.multiplier}
              helper={leg.instrument === 'underlying' ? 'برای سهم معمولاً ۱' : 'اندازهٔ قرارداد را از مشخصات نماد بگیرید'}
              onChange={value => updateLeg(index, { multiplier: value })}
            />
            <button
              type="button"
              className="icon-button payoff-remove"
              aria-label={`حذف پایهٔ ${fa(index + 1)}`}
              title="حذف پایه"
              disabled={legs.length === 1}
              onClick={() => removeLeg(index)}
            >
              <X size={17} />
            </button>
          </div>
        ))}
      </div>

      <div className="payoff-range">
        <NumberField
          label="حد بالای قیمت دارایی در سناریو (ریال)"
          value={maximum}
          onChange={setMaximum}
          helper={referenceSpot ? `قیمت پایهٔ زندهٔ مرجع: ${fa(referenceSpot)} ریال` : 'قیمت را از زنجیرهٔ واقعی وارد کنید؛ عدد نمونه ساخته نمی‌شود.'}
        />
      </div>

      {scenarios.length ? (
        <div className="table-wrap payoff-table-wrap">
          <table className="data-table">
            <thead><tr><th>قیمت پایه در سررسید (ریال)</th><th>سود/زیان ناخالص کل (ریال)</th></tr></thead>
            <tbody>
              {scenarios.map(row => (
                <tr key={row.underlyingPrice}>
                  <td dir="ltr">{fa(Math.round(row.underlyingPrice))}</td>
                  <td><Money value={row.grossPnl} signed suffix /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted small">برای دیدن جدول سناریو، قیمت اعمال/ورود و بازهٔ قیمت را کامل کنید.</p>
      )}

      <Hint warning>
        خروجی فقط سود/زیان ناخالص در سررسید و پیش از کارمزد، وجه تضمین، لغزش قیمت، اعمال و تسویه است؛
        مبنای سفارش یا توصیهٔ سرمایه‌گذاری نیست. فروش اختیار و معاملهٔ چندپایه هنوز در موتور اجرا پشتیبانی نمی‌شود.
      </Hint>
    </section>
  );
}
