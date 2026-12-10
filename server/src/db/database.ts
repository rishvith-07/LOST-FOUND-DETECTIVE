import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { env } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface QueryResult<T extends QueryResultRow = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbClient {
  query<T extends QueryResultRow = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}

class DatabaseManager implements DbClient {
  private pool: Pool | null = null;
  private pglite: PGlite | null = null;
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private driver: 'postgres' | 'pglite' = 'pglite';

  async init(options?: { memoryOnly?: boolean }): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      if (env.databaseUrl && !options?.memoryOnly) {
        this.driver = 'postgres';
        this.pool = new Pool({
          connectionString: env.databaseUrl,
          ssl: env.dbSsl ? { rejectUnauthorized: false } : false,
          max: 10,
        });
        await this.pool.query('SELECT 1');
      } else {
        this.driver = 'pglite';
        if (options?.memoryOnly || env.nodeEnv === 'test') {
          this.pglite = new PGlite();
        } else {
          fs.mkdirSync(env.pgliteDataDir, { recursive: true });
          this.pglite = new PGlite(env.pgliteDataDir);
        }
        await this.pglite.waitReady;
      }

      await this.runMigrations();
      this.initialized = true;
    })();

    return this.initPromise;
  }

  getDriver(): 'postgres' | 'pglite' {
    return this.driver;
  }

  async query<T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<QueryResult<T>> {
    if (!this.initialized && !this.initPromise) {
      await this.init();
    }
    if (this.driver === 'postgres' && this.pool) {
      const res = await this.pool.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
    }
    if (this.pglite) {
      const res = await this.pglite.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    }
    throw new Error('Database is not initialized');
  }

  async transaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T> {
    await this.init();
    if (this.driver === 'postgres' && this.pool) {
      const client: PoolClient = await this.pool.connect();
      try {
        await client.query('BEGIN');
        const wrapped: DbClient = {
          query: async <R extends QueryResultRow = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
            const res = await client.query<R>(sql, params);
            return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
          },
        };
        const result = await fn(wrapped);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }
    if (this.pglite) {
      return this.pglite.transaction(async (tx) => {
        const wrapped: DbClient = {
          query: async <R extends QueryResultRow = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
            const res = await tx.query<R>(sql, params);
            return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
          },
        };
        return fn(wrapped);
      });
    }
    throw new Error('Database is not initialized');
  }

  private async execRaw(sql: string): Promise<void> {
    if (this.driver === 'postgres' && this.pool) {
      await this.pool.query(sql);
      return;
    }
    if (this.pglite) {
      await this.pglite.exec(sql);
      return;
    }
    throw new Error('Database not ready');
  }

  async runMigrations(): Promise<void> {
    const migrationsDir = path.resolve(__dirname, '../../../supabase/migrations');
    const schemaSql = fs.readFileSync(path.join(migrationsDir, '001_initial_schema.sql'), 'utf-8');
    const seedSql = fs.readFileSync(path.join(migrationsDir, '003_seed_data.sql'), 'utf-8');

    await this.execRaw(schemaSql);
    await this.execRaw(seedSql);

    // Apply Supabase RLS only if auth.uid() exists (i.e. inside Supabase PostgreSQL)
    if (this.driver === 'postgres' && this.pool) {
      const checkAuth = await this.pool.query<{ exists: boolean }>(
        `SELECT EXISTS (
          SELECT 1 FROM pg_proc p
          JOIN pg_namespace n ON p.pronamespace = n.oid
          WHERE n.nspname = 'auth' AND p.proname = 'uid'
        ) AS exists`
      );
      if (checkAuth.rows[0]?.exists) {
        const rlsSql = fs.readFileSync(path.join(migrationsDir, '002_rls_policies.sql'), 'utf-8');
        await this.execRaw(rlsSql);
      }
    }
  }

  async resetForTests(): Promise<void> {
    if (this.pglite) {
      await this.pglite.close();
      this.pglite = null;
    }
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
    this.initialized = false;
    this.initPromise = null;
    await this.init({ memoryOnly: true });
  }

  async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
    if (this.pglite) {
      await this.pglite.close();
      this.pglite = null;
    }
    this.initialized = false;
    this.initPromise = null;
  }
}

export const db = new DatabaseManager();
