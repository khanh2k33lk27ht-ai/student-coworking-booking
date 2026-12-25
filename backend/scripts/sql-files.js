import { readdir, readFile } from 'node:fs/promises';

const root = new URL('../../database/', import.meta.url);
const sqlFiles = async dir => (await readdir(new URL(dir + '/', root))).filter(f => f.endsWith('.sql')).sort();
const read = (dir, name) => readFile(new URL(dir + '/' + name, root), 'utf8');

async function inTransaction(db, work) {
  await db.query('BEGIN');
  try { const value = await work(); await db.query('COMMIT'); return value; }
  catch (error) { await db.query('ROLLBACK').catch(() => {}); throw error; }
}

/**
 * Apply each pending migration in its own transaction and record it in schema_migrations.
 * A database created before this runner existed already has the 001 tables: 001 is then
 * recorded as the baseline instead of being executed again.
 */
export async function applyMigrations(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const applied = [];
  for (const name of await sqlFiles('migrations')) {
    await inTransaction(db, async () => {
      // Serialize concurrent runners on the same database.
      await db.query('LOCK TABLE schema_migrations IN EXCLUSIVE MODE');
      const { rowCount } = await db.query('SELECT 1 FROM schema_migrations WHERE name=$1', [name]);
      if (rowCount) return;
      const legacy = name.startsWith('001_')
        && (await db.query("SELECT to_regclass('users') IS NOT NULL AS present")).rows[0].present;
      if (!legacy) await db.query(await read('migrations', name));
      await db.query('INSERT INTO schema_migrations(name) VALUES ($1)', [name]);
      applied.push(legacy ? name + ' (baseline)' : name);
    });
  }
  return applied;
}

export async function applySeeds(db) {
  const applied = [];
  for (const name of await sqlFiles('seeds')) {
    const sql = await read('seeds', name);
    await inTransaction(db, () => db.query(sql));
    applied.push(name);
  }
  return applied;
}
