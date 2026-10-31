import pino from 'pino';
import { env } from '../config/env.ts';

/**
 * Structured logging with redaction. Secrets must never reach a log line —
 * log files get copied into reports, screenshots and issue tickets.
 */
export const logger = pino({
  level: env.LOG_LEVEL,
  base: { service: 'ro-wise-api', env: env.NODE_ENV },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      'password',
      'currentPassword',
      'newPassword',
      'passwordHash',
      'token',
      'accessToken',
      'refreshToken',
      '*.password',
      '*.token',
      '*.passwordHash',
    ],
    censor: '[redacted]',
  },
});

export type Logger = typeof logger;
