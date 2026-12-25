import { readdir, readFile } from 'node:fs/promises';

// Shared SQL fixtures for PostgreSQL suites. Every suite runs inside its own schema.
const root = new URL('../../../database/', import.meta.url);
const files = async dir => (await readdir(new URL(dir + '/', root))).filter(f => f.endsWith('.sql')).sort();
const read = path => readFile(new URL(path, root), 'utf8');

/** All migrations, in order, as one script (each migration is plain SQL). */
export async function migrationsSql() {
  const parts = [];
  for (const name of await files('migrations')) parts.push(await read('migrations/' + name));
  return parts.join('\n');
}

/** The compact 2-room fixture the original module suites were written against. */
export const legacyFixtureSql = () => read('fixtures/legacy-test-resources.sql');

/** The official 6-room, 128-seat sample data. */
export async function officialSeedSql() {
  const parts = [];
  for (const name of await files('seeds')) parts.push(await read('seeds/' + name));
  return parts.join('\n');
}
