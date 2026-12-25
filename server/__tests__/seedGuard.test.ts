import { describe, it, expect } from 'vitest'
import { spawnSync } from 'child_process'
import path from 'path'
import { remoteSeedTarget } from '../db/seedGuard'

/**
 * The demo seed creates accounts whose password is public, so it may only ever
 * write to a database and a Supabase on this computer.
 */
const local = {
  DATABASE_URL: 'postgres://postgres:postgres@127.0.0.1:54330/klaket',
  SUPABASE_URL: 'http://127.0.0.1:54321',
}

describe('remoteSeedTarget', () => {
  it('allows a database and Supabase on this computer', () => {
    expect(remoteSeedTarget(local)).toBeNull()
    expect(remoteSeedTarget({ DATABASE_URL: 'postgresql://u:p@localhost:5432/x', SUPABASE_URL: 'http://[::1]:54321' })).toBeNull()
  })

  it.each([
    ['a hosted database', { DATABASE_URL: 'postgres://u:p@aws-0-eu-west-1.pooler.supabase.com:5432/postgres' }, 'DATABASE_URL'],
    ['a hosted Supabase', { SUPABASE_URL: 'https://abcd.supabase.co' }, 'SUPABASE_URL'],
    ['a lookalike host', { SUPABASE_URL: 'https://localhost.example.com' }, 'SUPABASE_URL'],
    ['a host hidden in the query', { DATABASE_URL: 'postgres://u:p@localhost/x?host=db.example.com' }, 'DATABASE_URL'],
    ['an address that can’t be read', { DATABASE_URL: 'not a url' }, 'DATABASE_URL'],
    ['nothing set', { DATABASE_URL: undefined }, 'DATABASE_URL'],
  ])('refuses %s', (_label, change, name) => {
    expect(remoteSeedTarget({ ...local, ...change })).toBe(name)
  })
})

describe('npm run seed', () => {
  it('stops before writing anything when pointed at a hosted project', () => {
    const server = path.join(__dirname, '..')
    const run = spawnSync(process.execPath, [path.join(server, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'db/seed.ts'], {
      cwd: server,
      encoding: 'utf8',
      // All three are set, so nothing is taken from server/.env. ".invalid" never resolves.
      env: {
        ...process.env,
        DATABASE_URL: 'postgres://u:p@db.klaket.invalid:5432/postgres',
        SUPABASE_URL: 'https://klaket.invalid',
        SUPABASE_SERVICE_ROLE_KEY: 'not-a-real-key',
      },
    })
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('only runs against a database on this computer')
    expect(run.stdout).not.toContain('Seeding')
  })
})
