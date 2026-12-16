import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {test} from 'node:test';
import {sourceIssue} from '../scripts/release/source.mjs';

test('local data, credentials, dumps and generated files stay outside source', () => {
  for (const path of ['.env', 'apps/api/.env.local', 'uploads/plan.pdf', 'db.dump', 'private.key',
    'backup.sql', 'backups/a.json', 'apps/web/dist/index.html', '.local/backup.bundle', 'lib/.npmrc']) {
    assert.ok(sourceIssue(path, ''), path);
  }
  assert.equal(sourceIssue('.env.example', 'AUTH_SECRET=\r\nWEB_PORT=4180\n'), undefined);
  assert.equal(sourceIssue('apps/api/drizzle/0001_sld_revisions.sql', 'SELECT 1'), undefined);
});

test('secret checks catch populated templates, known local values and key markers', () => {
  const secret = randomBytes(32).toString('hex');
  assert.ok(sourceIssue('.env.example', 'AUTH_SECRET=' + secret));
  assert.ok(sourceIssue('config.ts', JSON.stringify({value: secret}), [secret]));
  assert.ok(sourceIssue('key.txt', ['-----BEGIN', 'PRIVATE KEY-----'].join(' ')));
});

test('require dependency integrity while allowing local workspaces', () => {
  const packages = {'': {}, 'apps/web': {}, 'node_modules/@solarcad/web': {link:true, resolved:'apps/web'}};
  const check = () => sourceIssue('package-lock.json', JSON.stringify({lockfileVersion:3, packages}));
  assert.equal(check(), undefined);
  packages['node_modules/dep'] = {resolved:'https://registry.npmjs.org/dep/-/dep-1.0.0.tgz'};
  assert.ok(check());
});

test('staged data is checked even when the working copy is clean and values stay redacted', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'solarcad-index-'));
  t.after(() => rmSync(cwd, {recursive:true, force:true, maxRetries:3}));
  const git = (...args) => execFileSync('git', args, {cwd});
  const write = (path, value) => writeFileSync(join(cwd, path), value);
  git('init', '--quiet');
  write('package-lock.json', JSON.stringify({lockfileVersion:3, packages:{'':{}}}));
  const secret = randomBytes(32).toString('hex');
  write('.env', 'AUTH_SECRET=' + secret);
  write('example file.txt', secret);
  git('add', '-f', 'package-lock.json', 'example file.txt');
  write('example file.txt', 'safe\n');
  const check = () => spawnSync(process.execPath, [resolve('scripts/release/source.mjs')], {cwd, encoding:'utf8'});
  const blocked = check();
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /example file\.txt/);
  assert.equal((blocked.stdout + blocked.stderr).includes(secret), false);
  git('add', '-f', 'example file.txt');
  assert.equal(check().status, 0);
});
