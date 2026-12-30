import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { zipSync } from 'fflate';
import path from 'node:path';

/**
 * Build MohsenBot-Portable-v<version>.zip:
 * built web app (dist) + Windows launchers + full source, in one MohsenBot/ folder.
 * The ZIP runs with start-web.bat -- no installer exe, no Node.js required on the user PC
 * (PowerShell fallback serves dist). Run `npm run build` first (make-portable.bat does it).
 */
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
if (!existsSync('dist/index.html')) throw new Error('Build the web app first: npm run build (or run make-portable.bat)');

const TOP = 'MohsenBot';
const files = {};
const addFile = (rel) => {
  const full = path.join(TOP, rel).replaceAll('\\', '/');
  files[full] = readFileSync(rel);
};
const addDir = (dir) => {
  for (const item of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!item.isFile() || item.name.endsWith('.map')) continue;
    const file = path.join(item.parentPath || item.path, item.name);
    if (statSync(file).isFile()) addFile(file);
  }
};

addDir('dist');
for (const dir of ['src', 'scripts', 'tests', 'public']) if (existsSync(dir)) addDir(dir);
for (const f of [
  'start-web.bat', 'serve.ps1', 'START-HERE-fa.txt', 'install-bot.bat', 'start-bot.bat',
  'BOT-README-fa.md', 'README.md', 'package.json', 'package-lock.json',
  'app.json', 'tsconfig.json', 'babel.config.js', 'metro.config.js', 'eas.json', 'expo-env.d.ts',
]) if (existsSync(f) && statSync(f).isFile()) addFile(f);

for (const must of ['dist/index.html', 'start-web.bat', 'serve.ps1', 'START-HERE-fa.txt']) {
  if (!files[`${TOP}/${must}`]) throw new Error(`Missing in portable bundle: ${must}`);
}

const out = `release/MohsenBot-Portable-v${pkg.version}.zip`;
mkdirSync('release', { recursive: true });
const bytes = zipSync(files, { level: 8 });
writeFileSync(out, bytes);
console.log(`${out} (${(bytes.length / 1024 / 1024).toFixed(2)} MB, ${Object.keys(files).length} files)`);
