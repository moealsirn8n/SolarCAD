import { randomUUID } from 'node:crypto';
import { Queue, QueueEvents } from 'bullmq';
import { connection, queueName } from './queue.mjs';

const timeout = setTimeout(() => { console.error('Worker health check timed out'); process.exit(1); }, 12000);
const queue = new Queue(queueName, { connection });
const events = new QueueEvents(queueName, { connection });
try {
  await events.waitUntilReady();
  const nonce = randomUUID();
  const job = await queue.add('ping', { nonce }, { removeOnComplete: { count: 10 }, removeOnFail: { count: 10 } });
  const reply = await job.waitUntilFinished(events, 7000);
  if (reply?.nonce !== nonce || reply.worker !== 'solarcad-worker') throw new Error('Unexpected worker response');
  console.log('SolarCAD worker processed the health job.');
} finally {
  await Promise.all([queue.close(), events.close()]);
  clearTimeout(timeout);
}
