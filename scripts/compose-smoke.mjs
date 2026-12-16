import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const project = 'solarcad-test-' + randomUUID().slice(0, 12);
const env = { ...process.env, PLATFORM_PASSWORD:randomBytes(32).toString('hex'),BILLING_WEBHOOK_SECRET:randomBytes(32).toString('hex'),EXPORT_PASSWORD:randomBytes(32).toString('hex'),POSTGRES_PASSWORD: randomBytes(32).toString('hex'), RUNTIME_PASSWORD: randomBytes(32).toString('hex'), READINESS_TOKEN: randomBytes(32).toString('hex'), MAIL_PORT:'0', IDENTITY_PASSWORD:randomBytes(32).toString('hex'), AUTH_SECRET:randomBytes(32).toString('hex'), WEB_PORT: '0', API_PORT: '0' };
function compose(...args) {
  const command = ['compose', '-f', 'compose.yaml', '-p', project, '--profile', 'test', ...args];
  const result = spawnSync('docker', command, { cwd: root, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Compose ' + args[0] + ' failed');
}
try {
  compose('build', 'web', 'api', 'migrate', 'worker', 'exporter', 'smoke');
  compose('up', '-d', '--wait', '--wait-timeout', '120', 'postgres', 'api', 'web', 'worker','exporter');
  compose('run', '--rm', '--no-deps', 'smoke');
  compose('exec', '-T', 'worker', 'node', 'apps/worker/src/check.mjs');
  compose('stop', 'api');
  compose('run', '--rm', '--no-deps', 'smoke', 'offline');
  compose('up', '-d', '--wait', '--wait-timeout', '60', 'api');
  compose('run', '--rm', '--no-deps', 'smoke');
} catch (error) {
  compose('logs', '--tail', '40', 'api', 'web', 'worker', 'redis');
  throw error;
} finally {
  compose('down', '--volumes', '--rmi', 'local');
}
