/**
 * How to reach the database. With DATABASE_CA_CERT set (Supabase dashboard →
 * Database settings → SSL configuration → download the certificate), the
 * server's identity is checked, not only the connection encrypted.
 */
import fs from 'fs'

export function dbConnection(env: Record<string, string | undefined>) {
  const connectionString = env.DATABASE_URL
  // DATABASE_SSL=false for a local Postgres (tests); Supabase needs SSL.
  if (env.DATABASE_SSL === 'false') return { connectionString, ssl: false as const }

  const cert = env.DATABASE_CA_CERT?.trim()
  if (!cert) return { connectionString, ssl: { rejectUnauthorized: false } }

  // A file path, or the certificate itself (hosts often store it on one line).
  const ca = cert.startsWith('-----BEGIN') ? cert.replace(/\\n/g, '\n') : fs.readFileSync(cert, 'utf8')
  // pg lets "sslmode" in the address replace the settings below, certificate and all.
  const url = new URL(connectionString!)
  for (const name of ['ssl', 'sslmode', 'sslrootcert', 'sslcert', 'sslkey']) url.searchParams.delete(name)
  return { connectionString: url.toString(), ssl: { ca, rejectUnauthorized: true } }
}
