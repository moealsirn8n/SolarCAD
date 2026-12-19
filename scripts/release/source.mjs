import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const localDirectory = /(^|\/)(?:\.local|node_modules|dist|playwright-report|test-results|coverage|__pycache__|backups?|uploads?)(\/|$)/i;
const privateFile = /(^|\/)(?:\.env(?:\..*)?|\.npmrc|\.pypirc|id_(?:rsa|ed25519)|credentials\.json)$|\.(?:key|pem|pfx|p12|dump|bak|backup|sqlite3?|bundle|tgz|tar(?:\.gz)?|zip|log|tsbuildinfo)$/i;
const secretName = /^(?:export\s+)?[A-Z0-9_]*(?:_PASSWORD|_SECRET|_TOKEN|_API_KEY)[ \t]*=[ \t]*(.*)$/gm;
const credential = /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|npm_)[A-Za-z0-9_]{32,}|(?:AKIA|ASIA)[A-Z0-9]{16}\b|(?:postgres(?:ql)?|redis):\/\/[^/\s:@]+:[^/\s@$]+@/;

function assignments(text) {
  return Array.from(text.matchAll(secretName), match => match[1].trim().replace(/^['"]|['"]$/g, ''));
}

export function sourceIssue(path, text, secrets = []) {
  if (localDirectory.test(path) || path.startsWith('apps/web/public/reference/') ||
      (privateFile.test(path) && path !== '.env.example')) return 'local, generated or private path';
  if (path.endsWith('.sql') && !path.startsWith('apps/api/drizzle/')) return 'SQL outside migrations';
  if (credential.test(text) || secrets.some(value => text.includes(value))) return 'possible embedded credential';
  if (assignments(text).some(value => value && !value.startsWith('$'))) return 'nonempty credential assignment';
  if (path === 'package-lock.json') {
    const lock = JSON.parse(text);
    if (lock.lockfileVersion !== 3 || !lock.packages?.['']) return 'expected npm lockfile v3';
    for (const [name, entry] of Object.entries(lock.packages)) {
      if (!name.includes('node_modules/')) continue;
      if (entry.link && /^(apps|packages)\/[\w-]+$/.test(entry.resolved) && lock.packages[entry.resolved]) continue;
      if (!entry.resolved?.startsWith('https://registry.npmjs.org/') || !/^sha(512|256|1)-.+/.test(entry.integrity)) {
        return 'dependency missing registry URL or integrity digest';
      }
    }
  }
}

// Inspect the index, including partially staged files. Never print matching content.
function checkIndex() {
  const git = (args, input) => execFileSync('git', args, {input, maxBuffer: 128 * 1024 * 1024});
  const paths = git(['ls-files', '--stage', '-z']).toString().split('\0').filter(Boolean).map(entry => {
    const match = /^(100644|100755) ([0-9a-f]+) 0\t(.+)$/s.exec(entry);
    if (!match) throw Error('Resolve conflicts and remove links or submodules before release.');
    return {hash: match[2], path: match[3]};
  });
  if (!paths.some(item => item.path === 'package-lock.json')) throw Error('Missing package-lock.json');
  const secrets = existsSync('.env') ? assignments(readFileSync('.env', 'utf8')).filter(v => v.length >= 16) : [];
  const blobs = git(['cat-file', '--batch'], paths.map(item => item.hash + '\n').join(''));
  let offset = 0;
  for (const {path, hash} of paths) {
    const start = blobs.indexOf(10, offset) + 1;
    const [id, type, size] = blobs.toString('ascii', offset, start - 1).split(' ');
    const end = start + Number(size);
    if (id !== hash || type !== 'blob' || blobs[end] !== 10) throw Error('Cannot verify staged file');
    const issue = sourceIssue(path, blobs.toString('utf8', start, end), secrets);
    if (issue) {
      console.error(JSON.stringify(path) + ' — ' + issue);
      process.exitCode = 1;
    }
    offset = end + 1;
  }
  if (!process.exitCode) console.log('Checked ' + paths.length + ' indexed SolarCAD files.');
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) checkIndex();
