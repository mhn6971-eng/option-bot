import { PDFDocument, PageSizes } from 'pdf-lib/dist/pdf-lib.esm.min.js';
import type { Report } from '../domain/ledger';
import { fa, jDate, num, price, shortSymbol, time } from './format';
import { strategyNames } from '../domain/types';

// Text is shaped by the browser with the packaged Persian font, not a Latin-only PDF font.
export async function buildPDF(r: Report) {
  await document.fonts.ready;
  const pdf = await PDFDocument.create();
  const perPage = 23,
    pages = Math.max(1, Math.ceil(r.lines.length / perPage));
  const [width, height] = PageSizes.A4;
  const canvas = document.createElement('canvas');
  canvas.width = 1488;
  canvas.height = 2105;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تصویر گزارش ساخته نشد.');
  const ink = '#192c40',
    teal = '#0f766e',
    muted = '#62778a';
  const block = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  function label(
    value: string,
    x: number,
    y: number,
    max: number,
    color = ink,
    size = 24,
    bold = false,
    latin = false,
  ) {
    if (!ctx) return;
    ctx.font = `${bold ? 720 : 500} ${size}px inter, vazirmatn, Tahoma, sans-serif`;
    ctx.direction = latin ? 'ltr' : 'rtl';
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    ctx.fillText(value, x, y, max);
  }
  for (let p = 0; p < pages; p++) {
    block(0, 0, 1488, 2105, '#ffffff');
    block(65, 68, 1358, 8, teal);
    label('ربات آپشن', 1280, 150, 300, teal, 47, true);
    label(`گزارش ${r.days === 1 ? 'روزانه' : 'هفتگی'} • حساب آزمایشی`, 675, 142, 650, ink, 35, true);
    label(jDate(r.now), 213, 141, 260, muted, 28);
    block(65, 194, 1358, 118, '#ecf8f6');
    const stats = [
      ['سود و زیان خالص', price(r.pnl)],
      ['کارمزد', price(r.fees)],
      ['تعداد اجرا', fa(r.filled)],
      ['سیگنال', fa(r.signalCount)],
    ];
    stats.forEach(([title, n], i) => {
      label(title, 1252 - i * 340, 238, 320, muted);
      label(n, 1252 - i * 340, 282, 310, ink, 30, true, i < 2);
    });
    const headings = ['زمان تهران', 'قرارداد', 'رویداد', 'استراتژی', 'حجم', 'قیمت', 'کارمزد', 'سود / زیان'];
    const widths = [176, 264, 172, 174, 117, 148, 142, 165];
    let x = 1423;
    const centers = widths.map(w => {
      x -= w;
      return x + w / 2;
    });
    block(65, 350, 1358, 66, teal);
    headings.forEach((name, i) => label(name, centers[i], 393, widths[i] - 8, 'white', 23, true));
    const lines = r.lines.slice(p * perPage, (p + 1) * perPage);
    if (!lines.length) label('رویدادی در این بازه ثبت نشده است.', 744, 550, 1100, muted, 27);
    for (const [idx, l] of lines.entries()) {
      const top = 416 + idx * 66;
      if (idx % 2) block(65, top, 1358, 66, '#f4f7f9');
      label(jDate(l.at), centers[0], top + 26, widths[0] - 8, muted, 21);
      label(time(l.at, true), centers[0], top + 51, widths[0] - 8, muted, 19);
      const cells = [
        '',
        l.symbol ? shortSymbol(l.symbol) : '—',
        l.title,
        l.strategy ? strategyNames[l.strategy] : '—',
        num(l.quantity, 6),
        price(l.price),
        price(l.fee),
        price(l.pnl),
      ];
      cells.forEach((v, i) => {
        if (i)
          label(
            v,
            centers[i],
            top + 41,
            widths[i] - 15,
            i === 7 && l.pnl ? (l.pnl > 0 ? teal : '#c34a5b') : ink,
            22,
            false,
            i === 1 || i > 3,
          );
      });
    }
    block(65, 1962, 1358, 2, '#dbe8e7');
    label('واحد مبالغ: ریال    •    سود و زیان مربوط به موقعیت‌های بسته‌شده است.', 974, 2016, 890, muted, 22);
    label(`صفحهٔ ${fa(p + 1)} از ${fa(pages)}`, 198, 2016, 265, muted, 22);
    const image = await pdf.embedJpg(canvas.toDataURL('image/jpeg', 0.94));
    const page = pdf.addPage([width, height]);
    page.drawImage(image, { x: 0, y: 0, width, height });
  }
  canvas.width = 0;
  canvas.height = 0;
  return pdf.save();
}
