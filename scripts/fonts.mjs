import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
let css = '';
mkdirSync('public/licenses', { recursive: true });
for (const [font, subset] of [
  ['inter', 'latin'],
  ['vazirmatn', 'arabic'],
]) {
  const source = `node_modules/@fontsource-variable/${font}`;
  const file = readFileSync(`${source}/files/${font}-${subset}-wght-normal.woff2`);
  css += `@font-face{font-family:${font};src:url(data:font/woff2;base64,${file.toString('base64')}) format('woff2');font-weight:100 900;font-style:normal;font-display:swap;}\n`;
  copyFileSync(`${source}/LICENSE`, `public/licenses/${font}.txt`);
}
writeFileSync('src/theme/fonts.css', css);
for (const [file, name] of [
  ['lucide-react/LICENSE', 'lucide'],
  ['pdf-lib/LICENSE.md', 'pdf-lib'],
  ['fflate/LICENSE', 'fflate'],
]) {
  copyFileSync(`node_modules/${file}`, `public/licenses/${name}.txt`);
}
