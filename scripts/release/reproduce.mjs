import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const git = (...args) => execFileSync('git', args, {encoding: 'utf8'}).trim();
const revision = git('rev-parse', '--verify', 'HEAD');
const npm = process.env.npm_execpath;
assert.ok(npm, 'Use npm run release:reproduce');
const npmVersion = execFileSync(process.execPath, [npm, '--version'], {encoding: 'utf8'}).trim();
const manifest = JSON.parse(git('show', revision + ':package.json'));
assert.equal(process.versions.node, git('show', revision + ':.nvmrc'), 'Use the recorded Node version');
assert.equal('npm@' + npmVersion, manifest.packageManager, 'Use the recorded npm version');
if (git('status', '--porcelain')) console.warn('Local changes excluded. Testing committed HEAD only.');
console.log('Checking SolarCAD revision ' + revision);

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function outputs(root) {
  const files = {};
  function add(path) {
    for (const entry of readdirSync(join(root, path), {withFileTypes: true})) {
      const name = path + '/' + entry.name;
      if (entry.isDirectory()) add(name);
      else files[name] = hash(readFileSync(join(root, name)));
    }
  }
  add('apps/web/dist');
  add('apps/api/dist');
  assert.ok(files['apps/web/dist/index.html'] && files['apps/web/dist/admin/index.html'] &&
    files['apps/api/dist/main.js'], 'Incomplete build');
  return Object.fromEntries(Object.keys(files).sort().map(key => [key, files[key]]));
}

const scratch = mkdtempSync(join(tmpdir(), 'solarcad-reproduce-'));
const archive = join(scratch, 'source.tar');
function build(name, check) {
  const cwd = join(scratch, name);
  mkdirSync(cwd);
  execFileSync('tar', ['-xf', archive, '-C', cwd]);
  const run = (...args) => execFileSync(process.execPath, [npm, ...args], {
    cwd, stdio: 'inherit', env: {...process.env, SOLARCAD_BUILD_ID: revision}
  });
  run('ci', '--prefer-offline', '--no-audit', '--no-fund', '--include=dev');
  run('run', 'setup');
  run('run', 'build');
  const result = outputs(cwd);
  if (check) {
    run('test');
    run('run', 'test:release');
    const contracts = ['apps/api/openapi.json', 'apps/web/src/api.generated.ts'];
    const digest = file => hash(readFileSync(join(cwd, file)));
    const before = contracts.map(digest);
    run('run', 'api:generate');
    contracts.forEach((path, i) => assert.equal(digest(path), before[i],
      path + ' is stale. Run npm run api:generate and commit the generated files.'));
  }
  return result;
}

try {
  // Use the same immutable tree twice. Each copy gets its own dependencies and .env.
  git('-c', 'core.autocrlf=false', 'archive', '--format=tar', '--output=' + archive, revision);
  const first = build('first', true);
  const second = build('second', false);
  const changed = [...new Set([...Object.keys(first), ...Object.keys(second)])]
    .filter(path => first[path] !== second[path]);
  assert.deepEqual(changed, [], 'Output mismatch across clean builds');
  const sha256 = hash(JSON.stringify(first));
  const evidence = {revision, node: process.version, npm: npmVersion, platform: process.platform,
    arch: process.arch, sha256, files: first};
  mkdirSync('.local', {recursive: true});
  const path = '.local/reproduce-' + revision + '.json';
  writeFileSync(path, JSON.stringify(evidence, null, 2) + '\n');
  console.log('Matched ' + Object.keys(first).length + ' files. SHA-256 ' + sha256 + '\n' + path);
} finally {
  rmSync(scratch, {recursive: true, force: true, maxRetries: 4, retryDelay: 300});
}
