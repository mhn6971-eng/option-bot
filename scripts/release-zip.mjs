import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { zipSync } from 'fflate';
import path from 'node:path';
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const stamp = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'Asia/Tehran',
})
  .format(new Date())
  .replace(/\//g, '-');
const files = {};
for (const item of readdirSync('dist', { recursive: true, withFileTypes: true })) {
  if (!item.isFile() || item.name.endsWith('.map')) continue;
  const file = path.join(item.parentPath || item.path, item.name);
  const key = path.relative('dist', file).replaceAll('\\', '/');
  files[key] = readFileSync(file);
}
if (!files['index.html'] || !files['sw.js'] || !files['manifest.json'])
  throw new Error('Build the web app first');
const out = `release/option-bot-web-${stamp}-v${pkg.version}.zip`;
mkdirSync('release', { recursive: true });
writeFileSync(out, zipSync(files, { level: 8 }));
console.log(out);
