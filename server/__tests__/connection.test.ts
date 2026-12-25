import { describe, it, expect } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { dbConnection } from '../db/connection'

/** Whether the API checks it is really talking to the database it thinks it is. */
const URL = 'postgres://u:p@db.example.com:6543/postgres'
const CERT = '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----'

describe('dbConnection', () => {
  it('checks the server’s certificate once one is given', () => {
    expect(dbConnection({ DATABASE_URL: URL, DATABASE_CA_CERT: CERT }).ssl).toEqual({ ca: CERT, rejectUnauthorized: true })
  })

  it('takes the certificate as a file, or as one line with \\n as hosts store it', () => {
    const file = path.join(os.tmpdir(), `klaket-ca-${process.pid}.crt`)
    fs.writeFileSync(file, CERT)
    try {
      expect(dbConnection({ DATABASE_URL: URL, DATABASE_CA_CERT: file }).ssl).toMatchObject({ ca: CERT })
    } finally {
      fs.rmSync(file)
    }
    expect(dbConnection({ DATABASE_URL: URL, DATABASE_CA_CERT: CERT.replace(/\n/g, '\\n') }).ssl).toMatchObject({ ca: CERT })
  })

  it('drops sslmode from the address, which would otherwise replace the certificate', () => {
    const c = dbConnection({ DATABASE_URL: `${URL}?sslmode=require&application_name=klaket`, DATABASE_CA_CERT: CERT })
    expect(c.connectionString).toBe(`${URL}?application_name=klaket`)
  })

  it('stays encrypted but unchecked without a certificate, as before', () => {
    expect(dbConnection({ DATABASE_URL: URL })).toEqual({ connectionString: URL, ssl: { rejectUnauthorized: false } })
  })

  it('uses no encryption for a local database that asks for none', () => {
    expect(dbConnection({ DATABASE_URL: URL, DATABASE_SSL: 'false' }).ssl).toBe(false)
  })
})
