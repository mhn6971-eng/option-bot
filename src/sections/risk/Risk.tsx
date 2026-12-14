import { useState } from 'react';
import { Save, ShieldAlert, ShieldCheck } from '@/shared/components/icons';
import { Hint, NumberField, SectionHead } from '@/shared/components/ui';
import { useApp } from '@/shared/domain/store';
import type { RiskLimits } from '@/shared/domain/types';
import { riskSchema } from '@/shared/domain/types';
import { fa, num, parseNumber } from '@/shared/utils/format';
const fieldLabels: Record<keyof RiskLimits, [string, string]> = {
  maxDailyLoss: ['سقف زیان روزانه', 'USDC'],
  maxTrade: ['سقف هر معامله', 'USDC'],
  stop: ['حد ضرر', '٪'],
  take: ['حد سود', '٪'],
  maxOpen: ['حداکثر موقعیت باز', 'موقعیت'],
  maxStreak: ['حداکثر زیان پیاپی', 'معامله'],
};
const fieldKeys = Object.keys(fieldLabels) as (keyof RiskLimits)[];
const asDraft = (limits: RiskLimits) => Object.fromEntries(fieldKeys.map(k => [k, String(limits[k])]));
function Meter({
  label,
  v,
  max,
  amount = false,
}: {
  label: string;
  v: number | null;
  max: number;
  amount?: boolean;
}) {
  const percent = v == null ? 0 : Math.min(100, (v / max) * 100);
  return (
    <div className="meter">
      <div className="spread">
        <span>{label}</span>
        <bdi dir="ltr">
          {v === null ? '—' : amount ? num(v) : fa(v)} / {amount ? num(max) : fa(max)}
          {amount ? ' USDC' : ''}
        </bdi>
      </div>
      <div>
        <i
          className={percent >= 90 ? 'high' : percent >= 70 ? 'medium' : ''}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
function RiskForm() {
  const { data, configure, canEdit, running, busy } = useApp();
  const [draft, set] = useState(() => asDraft(data.risk));
  const [invalid, flag] = useState(false);
  const disabled = running || busy || !canEdit;
  const apply = () => {
    const parsed = riskSchema.safeParse(Object.fromEntries(fieldKeys.map(k => [k, parseNumber(draft[k])])));
    if (!parsed.success || parsed.data.maxTrade > data.capital || parsed.data.maxDailyLoss > data.capital) {
      flag(true);
      return;
    }
    const { maxTrade, maxDailyLoss, stop, take, maxOpen, maxStreak } = parsed.data;
    configure(
      { risk: parsed.data },
      `به‌روزرسانی ریسک: سقف سفارش ${maxTrade}، زیان روز ${maxDailyLoss}، ضرر ${stop}٪، سود ${take}٪، موقعیت ${maxOpen}، توالی ${maxStreak}`,
    );
  };
  return (
    <section className="panel">
      <SectionHead
        title="محدودیت‌های معامله"
        caption="سقف‌ها پیش از هر خرید، با احتساب کارمزد بررسی می‌شوند."
      />
      <div className="panel-body stack">
        <div className="form-grid">
          {fieldKeys.map(k => (
            <NumberField
              key={k}
              label={fieldLabels[k][0]}
              value={draft[k]}
              unit={fieldLabels[k][1]}
              disabled={disabled}
              onChange={value => {
                set({ ...draft, [k]: value });
                flag(false);
              }}
            />
          ))}
        </div>
        {invalid && (
          <Hint warning>
            سقف‌ها باید مثبت و حداکثر برابر با سرمایه باشند. حد ضرر بین ۰٫۱ تا ۹۹٫۹۹، حد سود تا ۱۰۰۰ درصد و
            شمارنده‌ها از ۱ تا ۵۰ هستند.
          </Hint>
        )}
        {running && <Hint warning>برای تغییر محدودیت‌ها ابتدا ربات را متوقف کنید.</Hint>}
        <p className="caption">
          حد ضرر و سود جدید برای معاملات بعدی است. حدهای ثبت‌شده هنگام ورود هر موقعیت ثابت می‌مانند.
        </p>
        <div className="actions">
          <button className="button primary" disabled={disabled} onClick={apply}>
            <Save size={17} />
            ذخیرهٔ محدودیت‌ها
          </button>
          <button
            className="button outline"
            onClick={() => {
              set(asDraft(data.risk));
              flag(false);
            }}
          >
            لغو تغییرات
          </button>
        </div>
      </div>
    </section>
  );
}
export function Risk() {
  const { account, halt, data, notebook } = useApp();
  const { risk } = data;
  return (
    <div className="stack">
      <div className="risk-grid">
        <RiskForm key={notebook.book.scope + JSON.stringify(risk)} />
        <section className="panel risk-status">
          <SectionHead title="وضعیت کنترل ریسک" />
          <div className="panel-body stack">
            <div className={`shield-line ${halt ? 'blocked' : ''}`}>
              {halt ? <ShieldAlert size={24} /> : <ShieldCheck size={24} />}
              <div>
                <h3>{halt ? 'ورود جدید متوقف است' : 'محدودیت‌ها برقرارند'}</h3>
                <p>{halt ?? 'هر سفارش جداگانه ارزیابی می‌شود.'}</p>
              </div>
            </div>
            <Meter
              label="زیان مصرف‌شدهٔ امروز"
              v={account.known ? account.losses : null}
              max={risk.maxDailyLoss}
              amount
            />
            <Meter label="موقعیت‌های باز" v={data.positions.length} max={risk.maxOpen} />
            <Meter label="زیان‌های پیاپی امروز" v={account.streak} max={risk.maxStreak} />
            <p className="caption">
              زیان‌های بستهٔ امروز و زیان باز جمع می‌شوند؛ سودهای قبلی از این جمع کم نمی‌شوند. روز معاملاتی بر
              اساس زمان تهران است.
            </p>
          </div>
        </section>
      </div>
      <Hint>
        توقف ورود جدید مانع بستن موقعیت نمی‌شود. خروج خودکار به فعال بودن صفحه، قیمت تازه و حجم کافی بستگی
        دارد. در بازار پرنوسان ممکن است زیان واقعیِ شبیه‌سازی از حد تعیین‌شده بیشتر شود.
      </Hint>
    </div>
  );
}
