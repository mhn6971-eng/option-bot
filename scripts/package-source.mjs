import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { strToU8, unzipSync, zipSync } from 'fflate';
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const branch = 'work/option-bot';
const git = (...args) => execFileSync('git', args, { maxBuffer: 20 * 1024 * 1024 });
const commit = git('rev-parse', 'HEAD').toString().trim();
if (git('branch', '--show-current').toString().trim() !== branch) throw new Error('Package from ' + branch);
if (git('status', '--porcelain', '--untracked-files=no').toString().trim())
  throw new Error('Commit the exact sources first.');
mkdirSync('release', { recursive: true });
const output = `release/option-bot-v${version}.zip`;
const bundle = `release/option-bot-v${version}.bundle`;
git('bundle', 'create', bundle, 'HEAD', `refs/heads/${branch}`);
const files = unzipSync(git('archive', '--format=zip', '--prefix=source/', 'HEAD'));
files['option-bot.bundle'] = readFileSync(bundle);
files['publish.mjs'] = readFileSync('scripts/publish.mjs');
files['START-HERE.md'] = strToU8(`# ربات آپشن — ${version}

مقصد: https://github.com/mhn6971-eng/option-bot

کد کامل در پوشهٔ source است. فایل option-bot.bundle تاریخچهٔ گیت همین نسخه است.

## اولین ارسال به گیت‌هاب

۱. Git و Node.js 22 باید روی رایانه نصب باشند. فقط روی رایانهٔ شخصی خودتان وارد حساب گیت‌هاب شوید.
۲. فایل ZIP را از حالت فشرده خارج کنید. در همین پوشه، کنار فایل publish.mjs، ترمینال را باز کنید.
۳. دستور زیر را اجرا کنید و پس از بررسی مقصد، برای تأیید نام option-bot را بنویسید.

\x60\x60\x60sh
node publish.mjs
\x60\x60\x60

این دستور فقط در صورت خالی بودن مخزن، نسخهٔ بسته‌بندی‌شده (نه ویرایش‌های بعدی پوشهٔ source) را به دو شاخهٔ main و work/option-bot می‌فرستد. اگر اشتباه اجرا شد، رمز یا توکن را در چت نفرستید. کپی قابل توسعه در پوشهٔ option-bot-git ایجاد می‌شود.

## اجرای برنامه و راه‌اندازی Pages

راهنما: source/README.md

Commit: ${commit}\n`);
writeFileSync(output, zipSync(files, { level: 8 }));
console.log(output);
