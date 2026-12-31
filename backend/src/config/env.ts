import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { loadDotEnv } from './dotenv.ts';

/**
 * The file is authoritative for configuration — see dotenv.ts for why — with one
 * deliberate exception: `NODE_ENV` set by the *process* outranks the file. Without
 * this, a test run (NODE_ENV=test) would silently reload `.env`, become
 * `development`, and disable the test-only settings it depends on.
 */
const presetNodeEnv = process.env.NODE_ENV;
loadDotEnv(fileURLToPath(new URL('../../../.env', import.meta.url)));
if (presetNodeEnv) process.env.NODE_ENV = presetNodeEnv;

/**
 * Environment contract. Parsed once at boot; the process refuses to start on a
 * bad configuration rather than failing later at an unpredictable moment.
 */
const booleanFromString = z
  .enum(['true', 'false', '1', '0'])
  .default('false')
  .transform((value) => value === 'true' || value === '1');

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_NAME: z.string().min(1).default('RO-Wise'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_PREFIX: z.string().startsWith('/').default('/api/v1'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),

  // Either provide a full connection string, or the parts below and let the
  // application assemble it. Assembling from parts keeps the password in one place.
  DATABASE_URL: z.string().min(1).optional(),
  /**
   * Explicit override for tooling — the test suite points this at ro_wise_test.
   * It outranks everything else because a deliberate, named override that loses to
   * a config file is how a test run ends up truncating the development database.
   */
  RO_WISE_DATABASE_URL: z.string().min(1).optional(),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),

  PG_HOST: z.string().min(1).default('127.0.0.1'),
  PG_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
  PG_APP_USER: z.string().min(1).default('ro_wise_app'),
  PG_APP_PASSWORD: z.string().min(1).optional(),
  PG_DATABASE: z.string().min(1).default('ro_wise'),
  PG_TEST_DATABASE: z.string().min(1).default('ro_wise_test'),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().min(1).max(120).default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  COOKIE_SECURE: booleanFromString,
  COOKIE_DOMAIN: z.string().min(1).optional(),

  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),

  CLIENT_URL: z.string().min(1).default('http://localhost:5173'),

  // Outgoing e-mail (account credentials). Leave SMTP_HOST empty to disable sending:
  // the administrator is then shown the temporary password once instead.
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
  SMTP_SECURE: z
    .enum(['true', 'false', '1', '0'])
    .default('true')
    .transform((value) => value === 'true' || value === '1'),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  TEMP_PASSWORD_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(72),

  // Account recovery (forgot password).
  RESET_CODE_TTL_MINUTES: z.coerce.number().int().min(2).max(60).default(10),
  RESET_CODE_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
  RESET_CODE_RESEND_SECONDS: z.coerce.number().int().min(10).max(600).default(60),
  RESET_REQUESTS_PER_HOUR: z.coerce.number().int().min(1).max(20).default(5),

  // Session lifetime enforced by the server (the browser's 10-minute idle timer is the
  // user-facing layer; these stop a stolen refresh token from living forever).
  SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
  SESSION_ABSOLUTE_HOURS: z.coerce.number().int().min(1).max(720).default(12),
  PASSWORD_HISTORY_DEPTH: z.coerce.number().int().min(0).max(24).default(5),
  CORS_ORIGINS: z.string().min(1).default('http://localhost:5173'),
}).refine((value) => value.NODE_ENV !== 'production' || value.COOKIE_SECURE, {
  path: ['COOKIE_SECURE'],
  message: 'COOKIE_SECURE must be true in production, so the session cookie only travels over HTTPS',
});

export function buildDatabaseUrl(parts: {
  user: string;
  password: string;
  host: string;
  port: number | string;
  database: string;
}): string {
  const encodedUser = encodeURIComponent(parts.user);
  const encodedPassword = encodeURIComponent(parts.password);
  return `postgresql://${encodedUser}:${encodedPassword}@${parts.host}:${parts.port}/${parts.database}`;
}

const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('✖ Invalid environment configuration:\n' + z.prettifyError(parsed.error));
  process.exit(1);
}

const data = parsed.data;

// Precedence, most explicit first:
//   1. RO_WISE_DATABASE_URL — set by tooling (the test suite). Named, deliberate.
//   2. the PG_* parts       — one password, one source of truth for normal running.
//   3. DATABASE_URL         — for a hosted database where only a URL is supplied.
const databaseUrl =
  data.RO_WISE_DATABASE_URL ??
  (data.PG_APP_PASSWORD
    ? buildDatabaseUrl({
        user: data.PG_APP_USER,
        password: data.PG_APP_PASSWORD,
        host: data.PG_HOST,
        port: data.PG_PORT,
        database: data.PG_DATABASE,
      })
    : data.DATABASE_URL);

if (!databaseUrl) {
  console.error(
    '✖ No database configured: set DATABASE_URL, or PG_APP_PASSWORD (plus the other PG_* values).'
  );
  process.exit(1);
}

export const env = {
  ...data,
  DATABASE_URL: databaseUrl,
  isProduction: data.NODE_ENV === 'production',
  isTest: data.NODE_ENV === 'test',
  isDevelopment: data.NODE_ENV === 'development',
  corsOrigins: data.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
};

export type Env = typeof env;
