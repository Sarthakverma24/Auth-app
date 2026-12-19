import pg from 'pg';

const DEFAULT_ADMIN = 'postgres://creators:creators_dev_only@localhost:5433/creators';

/** Makes sure the throwaway test database exists. It is wiped by each test run. */
export default async function setup() {
  const testUrl = new URL(process.env.TEST_DATABASE_URL ?? DEFAULT_ADMIN.replace(/\/creators$/, '/creators_test'));
  const dbName = testUrl.pathname.slice(1);
  if (!/^[a-z0-9_]+$/.test(dbName) || !dbName.includes('test')) {
    throw new Error('TEST_DATABASE_URL must point at a database whose name contains "test"');
  }
  const adminUrl = new URL(testUrl);
  adminUrl.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    const exists = await admin.query('select 1 from pg_database where datname = $1', [dbName]);
    if (!exists.rowCount) await admin.query(`create database ${dbName}`);
  } finally {
    await admin.end();
  }
  process.env.TEST_DATABASE_URL = testUrl.toString();
}
