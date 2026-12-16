import { Worker } from 'bullmq';
import { connection, queueName } from './queue.mjs';

const worker = new Worker(queueName, async job => {
  if (job.name !== 'ping' || typeof job.data?.nonce !== 'string') throw new Error('Invalid health job');
  return { worker: 'solarcad-worker', nonce: job.data.nonce };
}, { connection });
worker.on('error', error => console.error('Queue connection error', error.message));
await worker.waitUntilReady();
console.log('SolarCAD health queue is ready.');
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => worker.close().catch(error => { console.error(error); process.exitCode = 1; }));
}
