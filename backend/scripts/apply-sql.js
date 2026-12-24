import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { getPool, closePool } from '../src/config/database.js';
const task = process.argv[2];
const files = { nv01:'../../database/migrations/002_nv01.sql', init:'../../database/migrations/001_initial.sql', seed:'../../database/seeds/001_resources.sql' };
if (!files[task]) throw new Error('Usage: init, nv01 or seed');
let client;
try {
  client = await getPool().connect();
  await client.query('BEGIN');
  await client.query(await readFile(new URL(files[task], import.meta.url), 'utf8'));
  if (task === 'init') await client.query(await readFile(new URL(files.nv01, import.meta.url), 'utf8'));
  await client.query('COMMIT');
  console.log('Completed: '+task);
} catch (err) {
  if (client) await client.query('ROLLBACK');
  console.error('SQL failed:',err.message); process.exitCode = 1;
} finally { client?.release(); await closePool(); }
