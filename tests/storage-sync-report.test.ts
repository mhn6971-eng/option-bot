import test from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';
import { initialEnvelope } from '../src/shared/domain/seed';
import { parseEnvelope } from '../src/shared/domain/storage';
import { addEvent, report } from '../src/shared/domain/ledger';
import { planSync, serverSchema } from '../src/shared/utils/cloud';
import { dayKey, displayNumber, parseNumber } from '../src/shared/utils/format';
import { buildExcel } from '../src/shared/utils/excel';
import { AUTO_UPDATE_ENABLED, isNewerBuild } from '../src/shared/utils/updater';
import { now, opened, trade } from './fixtures';

test('all sync plans: clean match, local delta, remote delta, backup/rebase, older server', () => {
  assert.equal(planSync({ revision: 2 }, 2, false), 'up-to-date');
  assert.equal(planSync(2, 2, true), 'push');
  assert.equal(planSync(4, 2, false), 'pull');
  assert.equal(planSync(4, 2, true), 'force-push');
  assert.equal(planSync(1, 2, false), 'push');
  assert.equal(planSync(1, 2, true), 'push');
});
test('unknown modes and secrets cannot enter the local ledger; broken data fails closed', () => {
  const env = initialEnvelope();
  assert.deepEqual(parseEnvelope(null), env);
  assert.equal(parseEnvelope('{'), null);
  assert.equal(parseEnvelope(JSON.stringify({ ...env, data: { ...env.data, capital: -1 } })), null);
  const safe = parseEnvelope(
    JSON.stringify({ ...env, token: 'x', data: { ...env.data, mode: 'live', apiKey: 'x' } }),
  );
  assert.deepEqual(safe, env);
  assert.equal(
    parseEnvelope(
      JSON.stringify({ ...env, data: { ...opened, positions: [...opened.positions, ...opened.positions] } }),
    ),
    null,
  );
  assert.ok(
    !serverSchema.safeParse({ data: null, role: 'manager', revision: 5, accounts: ['a'], account: 'b' })
      .success,
  );
});
test('unit display converts IRR to Toman; Persian digits and Tehran day boundary', () => {
  assert.equal(displayNumber(25000, { unit: 'IRT' }), '۲,۵۰۰');
  assert.equal(displayNumber(25000, { unit: 'IRR' }), '۲۵,۰۰۰');
  assert.equal(parseNumber('۱۲٬۳۴۵٫۶'), 12345.6);
  assert.equal(parseNumber('۲e۳'), Number.NaN);
  assert.equal(dayKey(Date.UTC(2026, 11, 12, 20, 29)), '2026-12-12');
  assert.equal(dayKey(Date.UTC(2026, 11, 12, 20, 30)), '2026-12-13');
});
test('report includes correct period, fee totals and safe string-only Excel text', () => {
  const d = addEvent({ ...opened, trades: [trade] }, 'config', '=SUM(1,2)<&', now - 86400000, 'a1');
  const day = report(d, now, 1),
    week = report(d, now, 7);
  assert.equal(day.lines.length, 1);
  assert.equal(week.lines.length, 2);
  assert.equal(day.fees, 2060);
  assert.equal(day.pnl, -403708);
  const files = unzipSync(buildExcel(week));
  const sheet = strFromU8(files['xl/worksheets/sheet2.xml']);
  assert.ok(sheet.includes('=SUM(1,2)&lt;&amp;'));
  assert.ok(!sheet.includes('<f>'));
  assert.ok(sheet.includes('rightToLeft="1"'));
});
test('app auto-updater is always enabled and detects newer build hashes and versions accurately', () => {
  assert.equal(AUTO_UPDATE_ENABLED, true);
  assert.equal(
    isNewerBuild({ version: '1.3.0', buildId: 'abc123' }, { version: '1.3.0', buildId: 'abc123' }),
    false,
  );
  assert.equal(
    isNewerBuild({ version: '1.3.0', buildId: 'abc123' }, { version: '1.3.0', buildId: 'def456' }),
    true,
  );
  assert.equal(
    isNewerBuild({ version: '1.3.0', buildId: 'abc123' }, { version: '1.4.0', buildId: 'abc123' }),
    true,
  );
  assert.equal(
    isNewerBuild({ version: '1.3.0', buildId: 'dev' }, { version: '1.3.0', buildId: 'abc123' }),
    false,
  );
  assert.equal(
    isNewerBuild({ version: '1.3.0', buildId: 'dev' }, { version: '1.3.1', buildId: 'abc123' }),
    true,
  );
});
