import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
const base = (process.env.EXPO_BASE_URL || '').replace(/\/$/, '');
const dist = 'dist';
const list = () =>
  readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter(f => f.isFile())
    .map(f => path.relative(dist, path.join(f.parentPath || f.path, f.name)).replaceAll('\\', '/'))
    .sort();
const tags = [
  `<link rel="manifest" href="${base}/manifest.json">`,
  `<link rel="icon" type="image/png" sizes="32x32" href="${base}/icons/icon-32.png">`,
  `<link rel="apple-touch-icon" href="${base}/icons/icon-180.png">`,
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  `<script src="${base}/register.js" defer></script>`,
].join('');
for (const name of list()) {
  if (name.endsWith('.map')) {
    rmSync(`${dist}/${name}`);
    continue;
  }
  if (!name.endsWith('.html')) continue;
  const f = `${dist}/${name}`;
  let html = readFileSync(f, 'utf8').replace('</head>', `${tags}</head>`);
  if (base)
    html = html
      .replaceAll('src="/_expo/', `src="${base}/_expo/`)
      .replaceAll('href="/_expo/', `href="${base}/_expo/`);
  writeFileSync(f, html);
}
writeFileSync('dist/.nojekyll', '');
const entries = list().filter(
  n =>
    n !== 'sw.js' &&
    !n.startsWith('.') &&
    !n.startsWith('+') &&
    !n.startsWith('licenses/') &&
    !n.startsWith('assets/node_modules/') &&
    !n.includes('/.') &&
    !n.endsWith('.json.map'),
);
const hash = createHash('sha256');
for (const file of entries) hash.update(file).update(readFileSync(`${dist}/${file}`));
const sw = readFileSync('public/sw.js', 'utf8');
writeFileSync(
  'dist/sw.js',
  sw
    .replace('__VERSION__', hash.update(sw).digest('hex').slice(0, 16))
    .replace('/*__PRECACHE__*/[]', JSON.stringify(entries)),
);
console.log(`Static app ready at ${base || '/'} (${entries.length} offline assets)`);
