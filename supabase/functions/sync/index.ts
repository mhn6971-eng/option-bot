// Optional isolated Edge gateway. Neither token hashes nor the service-role key are shipped to the browser.
import { z } from 'zod';
import { dataSchema } from '../../../src/shared/domain/types.ts';

const scope = z.string().regex(/^[A-Za-z0-9_-]{1,60}$/);
const access = z.object({
  digest: z.string().regex(/^[0-9a-f]{64}$/),
  role: z.enum(['member', 'manager', 'accountant']),
  account: scope,
  accounts: z.array(scope).optional(),
  baleChats: z.record(scope, z.string().regex(/^-?[0-9]{1,25}$/)).optional(),
});
const update = z.object({ baseRevision: z.int().nonnegative(), data: dataSchema }).strict();
const notify = z.object({ action: z.literal('notify'), text: z.string().trim().min(1).max(1600) }).strict();
const env = (k: string) => Deno.env.get(k) ?? '';
const origins = env('OPTION_ALLOWED_ORIGINS')
  .split(',')
  .map(x => x.trim())
  .filter(Boolean);
const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
const base = env('SUPABASE_URL');
const acl = z.array(access).parse(JSON.parse(env('OPTION_SYNC_ACL') || '[]'));
const baleToken = env('BALE_BOT_TOKEN');
const dbHeaders = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  'Content-Type': 'application/json',
};
async function digest(value: string) {
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(raw), b => b.toString(16).padStart(2, '0')).join('');
}
function eq(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < 64; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin') ?? '';
  if (!origin || !origins.includes(origin)) return new Response(null, { status: 403 });
  const headers = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'apikey,x-sync-token,content-type',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  try {
    const token = req.headers.get('x-sync-token') ?? '';
    if (token.length < 24 || token.length > 256 || !req.headers.get('apikey'))
      return reply({ error: 'unauthorized' }, 401);
    const sha = await digest(token);
    const user = acl.find(r => eq(r.digest, sha));
    if (!user) return reply({ error: 'unauthorized' }, 401);
    const accounts =
      user.role === 'member' ? [user.account] : [...new Set([user.account, ...(user.accounts ?? [])])];
    const account = new URL(req.url).searchParams.get('account') ?? user.account;
    if (!accounts.includes(account)) return reply({ error: 'forbidden' }, 403);
    const chat = user.baleChats?.[account];
    const canNotify = !!chat && !!baleToken && user.role !== 'accountant';
    if (req.method === 'GET') {
      const response = await fetch(
        `${base}/rest/v1/option_bot_ledgers?select=revision,data&account=eq.${encodeURIComponent(account)}`,
        { headers: dbHeaders, signal: AbortSignal.timeout(9000) },
      );
      if (!response.ok) return reply({ error: 'database' }, 502);
      const rows = await response.json();
      return reply({
        revision: rows[0]?.revision ?? 0,
        data: rows[0]?.data ?? null,
        account,
        accounts,
        role: user.role,
        canNotify,
      });
    }
    if (req.method !== 'POST') return reply({ error: 'method' }, 405);
    if (user.role === 'accountant') return reply({ error: 'readonly' }, 403);
    if (Number(req.headers.get('content-length')) > 5000000) return reply({ error: 'size' }, 413);
    const raw = await req.text();
    if (raw.length > 5000000) return reply({ error: 'size' }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return reply({ error: 'json' }, 400);
    }
    const message = notify.safeParse(body);
    if (message.success) {
      if (!canNotify) return reply({ error: 'disabled' }, 403);
      const sent = await fetch(`https://tapi.bale.ai/bot${baleToken}/sendMessage`, {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ chat_id: chat, text: `ربات آپشن | ${account}\n${message.data.text}` }),
      });
      if (!sent.ok || !(await sent.json()).ok) return reply({ error: 'relay' }, 502);
      return reply({ ok: true });
    }
    const parsed = update.safeParse(body);
    if (!parsed.success) return reply({ error: 'invalid' }, 400);
    const result = await fetch(`${base}/rest/v1/rpc/option_bot_apply`, {
      method: 'POST',
      headers: dbHeaders,
      signal: AbortSignal.timeout(9000),
      body: JSON.stringify({
        p_account: account,
        p_base: parsed.data.baseRevision,
        p_data: parsed.data.data,
      }),
    });
    if (!result.ok) return reply({ error: 'database' }, 502);
    const revision = await result.json();
    return revision === -1 ? reply({ error: 'conflict' }, 409) : reply({ revision });
  } catch {
    return reply({ error: 'unavailable' }, 503);
  }
});
