import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';
import { env } from '../config/env.ts';
import { logger } from '../utils/logger.ts';

const { Pool, types } = pg;

/**
 * PostgreSQL returns NUMERIC and BIGINT as strings to protect precision.
 * Every value we store is a physical measurement or a row count, all of which
 * fit in a double without loss, and JSON consumers expect numbers.
 */
types.setTypeParser(types.builtins.NUMERIC, (value) => (value === null ? null : Number(value)));
types.setTypeParser(types.builtins.INT8, (value) => (value === null ? null : Number(value)));

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: env.DB_POOL_MAX,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  application_name: 'ro-wise-api',
});

pool.on('error', (error) => {
  logger.error({ err: error }, 'postgres: idle client error');
});

/** Statements run by the current request, logged as `queries` when it completes. */
export const requestQueries = new AsyncLocalStorage<{ count: number }>();

function counted<T extends pg.Pool | pg.PoolClient>(target: T): T {
  return new Proxy(target, {
    get(object, property) {
      const value: unknown = Reflect.get(object, property, object);
      if (typeof value !== 'function') return value;
      return (...args: unknown[]) => {
        const current = property === 'query' ? requestQueries.getStore() : undefined;
        if (current) current.count += 1;
        return value.apply(object, args);
      };
    },
  });
}

const countedPool = counted(pool);
const transactions = new AsyncLocalStorage<pg.PoolClient>();
export const currentClient = () => transactions.getStore();
export const executor = () => currentClient() ?? countedPool;

export async function query<Row extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: readonly unknown[] = []
): Promise<pg.QueryResult<Row>> {
  return executor().query<Row>(text, params as unknown[]);
}

/**
 * Runs `fn` inside a transaction. Any throw rolls back — a partially written
 * reading (header without items) must never reach the database.
 */
export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const existing = currentClient();
  if (existing) return fn(existing);
  const client = counted(await pool.connect());
  try {
    await client.query('BEGIN');
    const result = await transactions.run(client, () => fn(client));
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export interface DatabaseHealth {
  ok: boolean;
  latencyMs: number;
  version?: string;
  error?: string;
}

export async function checkDatabase(): Promise<DatabaseHealth> {
  const startedAt = performance.now();
  try {
    const result = await pool.query<{ version: string }>('SELECT version() AS version');
    const version = result.rows[0]?.version ?? '';
    return {
      ok: true,
      latencyMs: Math.round(performance.now() - startedAt),
      version: version.split(' ').slice(0, 2).join(' '),
    };
  } catch (error) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - startedAt),
      error: error instanceof Error ? error.message : 'unknown error',
    };
  }
}

export async function closePool(): Promise<void> {
  await pool.end();
}
