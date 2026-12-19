import { createApp } from './app.ts';
import { env } from './config/env.ts';
import { closePool } from './config/database.ts';
import { logger } from './utils/logger.ts';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, environment: env.NODE_ENV },
    `${env.APP_NAME} API listening on http://localhost:${env.PORT}${env.API_PREFIX}`
  );
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');

  const forceExit = setTimeout(() => {
    logger.error('shutdown timed out — forcing exit');
    process.exit(1);
  }, 10_000);
  forceExit.unref();

  server.close(() => {
    void (async () => {
      try {
        await closePool();
      } catch (error) {
        logger.error({ err: error }, 'error closing database pool');
      } finally {
        clearTimeout(forceExit);
        process.exit(0);
      }
    })();
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logger.error({ reason }, 'unhandled promise rejection');
});

process.on('uncaughtException', (error) => {
  logger.fatal({ err: error }, 'uncaught exception');
  process.exit(1);
});
