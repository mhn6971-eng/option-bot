// Zero-Git One-Click GitHub Auto-Publisher for Windows / macOS / Linux (Node.js 20+ only, no Git needed!)
// Pushes local source changes directly to mhn6971-eng/option-bot (main) via GitHub REST API,
// triggering GitHub Actions -> GitHub Pages -> automatic PWA update across all browsers/phones!
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';

const OWNER = process.env.GITHUB_OWNER || 'mhn6971-eng';
const REPO = process.env.GITHUB_REPO || 'option-bot';
const BRANCH = process.env.GITHUB_BRANCH || 'main';
const TOKEN_FILE = path.resolve(process.cwd(), '.github-token.local');

const EXCLUDED_DIRS = new Set([
  '.git',
  '.cache',
  '.expo',
  'node_modules',
  'dist',
  'docs',
  'coverage',
  'release',
  'supabase/.temp',
]);

const EXCLUDED_EXT = /\.(zip|bundle|log|pem|key|p12|mp4|webm|tsbuildinfo)$/i;
const EXCLUDED_FILES = new Set([
  '.env',
  '.github-token.local',
  '.tse-cloud.local.json',
  '.DS_Store',
  'src/theme/fonts.css',
]);

function gitBlobSha(buf) {
  return createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

function walk(dir, rel = '') {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const relPath = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name) || EXCLUDED_DIRS.has(relPath)) continue;
      out.push(...walk(path.join(dir, entry.name), relPath));
    } else if (entry.isFile()) {
      if (
        EXCLUDED_FILES.has(entry.name) ||
        EXCLUDED_FILES.has(relPath) ||
        EXCLUDED_EXT.test(entry.name) ||
        entry.name.endsWith('.local') ||
        entry.name.startsWith('.env.')
      ) {
        continue;
      }
      if (relPath.startsWith('public/licenses/')) continue;
      out.push(relPath);
    }
  }
  return out.sort();
}

async function gh(token, endpoint, method = 'GET', body) {
  const res = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`GitHub API ${method} ${endpoint} failed (${res.status}): ${txt.slice(0, 300)}`);
  }
  return res.json();
}

async function resolveToken() {
  if (process.env.GITHUB_TOKEN?.trim()) return process.env.GITHUB_TOKEN.trim();
  if (existsSync(TOKEN_FILE)) {
    const saved = readFileSync(TOKEN_FILE, 'utf8').trim();
    if (saved) return saved;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log('\n=== Option Bot · Zero-Git GitHub Auto-Sync ===');
  console.log(`Target repository: https://github.com/${OWNER}/${REPO} (branch: ${BRANCH})`);
  console.log('Create a GitHub Personal Access Token (Fine-grained -> Contents: Read & Write) at:');
  console.log('  https://github.com/settings/personal-access-tokens/new\n');
  const token = (await rl.question('Paste your GitHub token (stored only locally on this PC): ')).trim();
  if (!token) {
    rl.close();
    throw new Error('No token provided.');
  }
  const save = (await rl.question('Save token locally in .github-token.local for 1-click updates? (y/N): '))
    .trim()
    .toLowerCase();
  rl.close();
  if (save === 'y' || save === 'yes') {
    writeFileSync(TOKEN_FILE, token + '\n', { mode: 0o600 });
    console.log('Saved to .github-token.local (gitignored).');
  }
  return token;
}

async function main() {
  const token = await resolveToken();
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  console.log(`\nChecking ${OWNER}/${REPO}@${BRANCH} ...`);

  const ref = await gh(token, `/git/ref/heads/${BRANCH}`);
  const headSha = ref.object.sha;
  const headCommit = await gh(token, `/git/commits/${headSha}`);
  const remoteTree = await gh(token, `/git/trees/${headCommit.tree.sha}?recursive=1`);

  const remoteMap = new Map();
  for (const item of remoteTree.tree) {
    if (item.type === 'blob') remoteMap.set(item.path, item.sha);
  }

  const localFiles = walk(process.cwd());
  const localSet = new Set(localFiles);
  const toUpload = [];
  for (const relPath of localFiles) {
    const buf = readFileSync(relPath);
    const sha = gitBlobSha(buf);
    if (remoteMap.get(relPath) !== sha) {
      toUpload.push({ path: relPath, buf });
    }
  }

  // Also remove obsolete files under managed source directories (never touch docs/ or .github/)
  const managedPrefixes = ['src/', 'scripts/', 'tests/', 'public/', 'supabase/'];
  const toDelete = [];
  for (const remotePath of remoteMap.keys()) {
    if (
      managedPrefixes.some(p => remotePath.startsWith(p)) &&
      !remotePath.startsWith('public/licenses/') &&
      !localSet.has(remotePath)
    ) {
      toDelete.push(remotePath);
    }
  }

  if (toUpload.length === 0 && toDelete.length === 0) {
    console.log('Everything is already up to date on GitHub!');
    return;
  }

  console.log(`Uploading ${toUpload.length} file(s), removing ${toDelete.length} obsolete file(s)...`);
  const treeEntries = [];
  for (const item of toUpload) {
    const blob = await gh(token, '/git/blobs', 'POST', {
      content: item.buf.toString('base64'),
      encoding: 'base64',
    });
    treeEntries.push({ path: item.path, mode: '100644', type: 'blob', sha: blob.sha });
    process.stdout.write(`  + ${item.path}\n`);
  }
  for (const delPath of toDelete) {
    treeEntries.push({ path: delPath, mode: '100644', type: 'blob', sha: null });
    process.stdout.write(`  - ${delPath}\n`);
  }

  const newTree = await gh(token, '/git/trees', 'POST', {
    base_tree: headCommit.tree.sha,
    tree: treeEntries,
  });

  const message = process.argv[2] || `chore(sync): update Option Bot to v${pkg.version}`;
  const commit = await gh(token, '/git/commits', 'POST', {
    message,
    tree: newTree.sha,
    parents: [headSha],
  });

  await gh(token, `/git/refs/heads/${BRANCH}`, 'PATCH', { sha: commit.sha, force: false });

  console.log(`\nSUCCESS! Published commit ${commit.sha.slice(0, 7)} to ${OWNER}/${REPO}@${BRANCH}.`);
  console.log(
    'GitHub Actions will now build & deploy https://mhn6971-eng.github.io/option-bot/ automatically.',
  );
  console.log('Installed phones & browsers will detect the new version.json and update themselves!\n');
}

main().catch(err => {
  console.error('\nSync failed:', err.message);
  process.exit(1);
});
