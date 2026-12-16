export const queueName = 'solarcad-health';
export const connection = {
  host: process.env.REDIS_HOST ?? '127.0.0.1',
  port: Number(process.env.REDIS_PORT ?? 6379),
};
if (!Number.isInteger(connection.port) || connection.port < 1 || connection.port > 65535) {
  throw new Error('Invalid REDIS_PORT');
}
