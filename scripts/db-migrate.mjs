import { createPgPool } from '../packages/db/dist/index.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = path.join(rootDir, 'db', 'migrations');
const seedPath = path.join(rootDir, 'db', 'seed.sql');

const command = process.argv[2] || 'migrate';

function getDatabaseUrl() {
  const dsn = process.env.DATABASE_URL?.trim();
  if (!dsn) {
    console.error('Missing DATABASE_URL environment variable.');
    process.exit(1);
  }
  return dsn;
}

async function applyMigrations(pool) {
  await pool.query(`
    create table if not exists public.schema_migrations (
      version    text primary key,
      applied_at timestamptz not null default now()
    )
  `);

  const appliedRes = await pool.query('select version from public.schema_migrations');
  const applied = new Set(appliedRes.rows.map((r) => r.version));

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    if (applied.has(file)) {
      continue;
    }
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    console.log(`Applying migration: ${file}`);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('insert into public.schema_migrations (version) values ($1)', [file]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw new Error(`Migration ${file} failed: ${err instanceof Error ? err.message : err}`);
    } finally {
      client.release();
    }
  }
  console.log('All migrations up to date.');
}

async function runSeed(pool) {
  const sql = fs.readFileSync(seedPath, 'utf8');
  console.log('Applying db/seed.sql...');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw new Error(`Seed failed: ${err instanceof Error ? err.message : err}`);
  } finally {
    client.release();
  }
  console.log('Seed applied.');
}

async function resetDb(pool) {
  console.log('Resetting public schema...');
  await pool.query(
    'drop schema if exists public cascade; create schema public; grant all on schema public to public;',
  );
  await applyMigrations(pool);
  await runSeed(pool);
}

async function main() {
  const pool = createPgPool(getDatabaseUrl());
  try {
    if (command === 'migrate') {
      await applyMigrations(pool);
    } else if (command === 'seed') {
      await runSeed(pool);
    } else if (command === 'reset') {
      await resetDb(pool);
    } else {
      console.error(`Unknown command "${command}". Use: migrate | seed | reset`);
      process.exit(1);
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
