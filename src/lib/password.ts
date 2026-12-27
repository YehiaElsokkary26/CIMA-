// What a new password must be. Only checked when one is chosen, so accounts made
// under the old 6-character rule can still sign in.
export const PASSWORD_HINT = 'At least 8 characters, with an English letter and a number'

const TOO_EASY = /^(password|passw0rd|qwerty|abc|iloveyou|welcome|klaket|cima|admin|letmein)[\d!@#$%._-]*$|^\d*(12345678|123456789)[a-z]*$/i

/** Why this password can't be used, or null when it can. */
export function passwordProblem(password: string, email = ''): string | null {
  if (password.length < 8) return 'Use at least 8 characters for your password.'
  // Supabase only counts these, so anything looser would be refused there.
  if (!/[a-z]/i.test(password) || !/[0-9]/.test(password)) return 'Use at least one English letter and a number (0-9) in your password.'
  if (TOO_EASY.test(password)) return 'That password is too easy to guess. Pick another.'
  const name = email.split('@')[0].toLowerCase()
  if (name.length >= 4 && password.toLowerCase().includes(name)) return 'Don’t use your email name in your password.'
  return null
}
