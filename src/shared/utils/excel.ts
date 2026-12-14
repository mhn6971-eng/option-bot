import { strToU8, zipSync } from 'fflate';
import type { Report } from '../domain/ledger';
import { eventNames } from '../domain/ledger';
import { strategyNames } from '../domain/types';
import { stamp } from './format';

const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rels = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pack = 'http://schemas.openxmlformats.org/package/2006/relationships';
const content = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
const xml = (s: string) => strToU8(declaration + s);
const escape = (s: string) =>
  s
    .replace(/[^\u0020-\ud7ff\ue000-\ufffd\n\r\t]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
type Cell = number | string | undefined | null;
function sheet(rows: Cell[][], widths: number[]) {
  const cols = widths
    .map((n, i) => `<col min="${i + 1}" max="${i + 1}" width="${n}" customWidth="1"/>`)
    .join('');
  const body = rows
    .map((values, i) => {
      const cells = values
        .map((v, j) => {
          const ref = String.fromCharCode(65 + j) + (i + 1);
          if (v == null) return `<c r="${ref}"/>`;
          if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
          // Inline strings only: text from the ledger never becomes a spreadsheet formula.
          return `<c r="${ref}" s="${i ? 0 : 1}" t="inlineStr"><is><t xml:space="preserve">${escape(v)}</t></is></c>`;
        })
        .join('');
      return `<row r="${i + 1}" ht="22" customHeight="1">${cells}</row>`;
    })
    .join('');
  return xml(
    `<worksheet xmlns="${main}"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${body}</sheetData><autoFilter ref="A1:${String.fromCharCode(64 + widths.length)}${rows.length}"/></worksheet>`,
  );
}
export function buildExcel(r: Report) {
  const rows: Cell[][] = [
    [
      'زمان تهران',
      'نوع',
      'رویداد',
      'نماد',
      'استراتژی',
      'حجم',
      'قیمت',
      'کارمزد',
      'سود و زیان',
      'وضعیت',
      'دلیل',
      'شناسه',
      'شناسهٔ موقعیت',
      'شناسهٔ سیگنال',
    ],
  ];
  for (const l of r.lines)
    rows.push([
      stamp(l.at),
      eventNames[l.kind],
      l.title,
      l.symbol,
      l.strategy ? strategyNames[l.strategy] : '',
      l.quantity,
      l.price,
      l.fee,
      l.pnl,
      l.status,
      l.reason,
      l.id,
      l.positionId,
      l.signalId,
    ]);
  const summary: Cell[][] = [
    ['ربات آپشن • گزارش آزمایشی', 'مقدار'],
    ['تاریخ گزارش', stamp(r.now)],
    ['بازه (روز)', r.days],
    ['واحد', 'ریال (IRR)'],
    ['سفارش اجراشده', r.filled],
    ['سفارش ردشده', r.rejected],
    ['سیگنال', r.signalCount],
    ['موقعیت بسته‌شده', r.closed],
    ['کارمزدهای بازه', r.fees],
    ['سود و زیان خالص بسته‌شده', r.pnl],
  ];
  return zipSync({
    '[Content_Types].xml': xml(
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${content}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${content}styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${content}worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="${content}worksheet+xml"/></Types>`,
    ),
    '_rels/.rels': xml(
      `<Relationships xmlns="${pack}"><Relationship Id="rId1" Type="${rels}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    'xl/workbook.xml': xml(
      `<workbook xmlns="${main}" xmlns:r="${rels}"><sheets><sheet name="خلاصه" sheetId="1" r:id="rId1"/><sheet name="دفتر معاملات" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': xml(
      `<Relationships xmlns="${pack}"><Relationship Id="rId1" Type="${rels}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rels}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${rels}/styles" Target="styles.xml"/></Relationships>`,
    ),
    'xl/styles.xml': xml(
      `<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F766E"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ),
    'xl/worksheets/sheet1.xml': sheet(summary, [36, 32]),
    'xl/worksheets/sheet2.xml': sheet(rows, [30, 16, 23, 36, 25, 14, 17, 17, 17, 16, 65, 45, 45, 40]),
  });
}
