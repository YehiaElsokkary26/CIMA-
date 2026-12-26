import { query } from '../db'
import { LEGAL_VERSION } from './consentVersion'

export { LEGAL_VERSION }

/** What the three boxes at sign-up cover. */
export const SIGNUP_DOCUMENTS = ['age', 'terms', 'rules', 'privacy', 'transfer'] as const

/** Notes what someone agreed to, and when. Agreeing again changes nothing. */
export async function recordConsents(userId: string, documents: readonly string[]) {
  await query(
    `INSERT INTO legal_consents (user_id, document, version)
     SELECT $1, document, $3 FROM unnest($2::text[]) AS document
     ON CONFLICT (user_id, document, version) DO NOTHING`,
    [userId, documents, LEGAL_VERSION]
  )
}
