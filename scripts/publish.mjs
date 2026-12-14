// Optional, owner-run first import only. Never reads or accepts access tokens.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import path from 'node:path';
const root = path.dirname(fileURLToPath(import.meta.url));
const bundle = path.join(root, 'option-bot.bundle');
const dest = path.join(root, 'option-bot-git');
const remote = 'https://github.com/mhn6971-eng/option-bot.git';
const branch = 'work/option-bot';
if (!existsSync(bundle) || existsSync(dest))
  throw new Error(
    'Extract a fresh copy of the release archive, then run node publish.mjs next to option-bot.bundle.',
  );
const prompt = createInterface({ input: process.stdin, output: process.stdout });
console.log(
  `Target: ${remote}\nThis imports the bundled, reviewed snapshot (not your edits) into an EMPTY repository on main and ${branch}. No force-push.`,
);
const confirm = await prompt.question('Type option-bot to continue: ');
prompt.close();
if (confirm !== 'option-bot') process.exit(0);
const refs = execFileSync('git', ['ls-remote', remote], {
  encoding: 'utf8',
  stdio: ['inherit', 'pipe', 'inherit'],
});
if (refs.trim())
  throw new Error('Remote is not empty. Nothing was changed. Review its branches before proceeding.');
const git = (...args) => execFileSync('git', args, { stdio: 'inherit' });
git('clone', '--branch', branch, bundle, dest);
git('-C', dest, 'remote', 'set-url', 'origin', remote);
git('-C', dest, 'push', '--atomic', 'origin', 'HEAD:refs/heads/main', `HEAD:refs/heads/${branch}`);
console.log('Published. Your working copy is in option-bot-git.');
