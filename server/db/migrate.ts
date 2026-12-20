/**
 * Brings the database in server/.env up to date. Safe to run any time.
 *
 *   npm run migrate      (from inside /server)
 */
import { pool } from './index'
import { runMigrations } from './migrator'

async function migrate() {
  console.log('🔄  Checking the Klaket database…')
  try {
    const client = await pool.connect()
    try {
      const ran = await runMigrations(client)
      ran.forEach((name) => console.log(`  ✓ ${name}`))
      console.log(ran.length ? '✅  Database updated.' : '✅  Already up to date.')
    } finally {
      client.release()
    }
  } catch (err: any) {
    console.error('❌  Migration failed, and the failed step was undone:', err?.message || err?.code || err)
    console.error('    Tip: check DATABASE_URL in server/.env')
    process.exitCode = 1
  } finally {
    await pool.end()
  }
}

migrate()
