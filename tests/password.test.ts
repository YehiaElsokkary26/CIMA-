import { describe, expect, it } from 'vitest'
import { passwordProblem } from '../src/lib/password'

describe('passwordProblem', () => {
  it('accepts 8 or more characters with a letter and a number', () => {
    expect(passwordProblem('reel2reel')).toBeNull()
  })

  it('refuses a short password', () => {
    expect(passwordProblem('ab12cd3')).toMatch(/8 characters/)
  })

  it('refuses one with no number, or no letter', () => {
    expect(passwordProblem('clapperboard')).toMatch(/English letter and a number/)
    expect(passwordProblem('4815162342')).toMatch(/English letter and a number/)
  })

  it('needs an English letter and a 0-9 digit, as Supabase does', () => {
    expect(passwordProblem('كلاكيت٢٠٢٦سينما')).toMatch(/English letter/)
    expect(passwordProblem('كلاكيت-reel-7')).toBeNull()
  })

  it('refuses the passwords everyone guesses first', () => {
    expect(passwordProblem('Password1')).toMatch(/too easy/)
    expect(passwordProblem('qwerty123')).toMatch(/too easy/)
  })

  it('refuses a password built from the email name', () => {
    expect(passwordProblem('nadia2026', 'Nadia@example.com')).toMatch(/email/)
    expect(passwordProblem('nadia2026', 'omar@example.com')).toBeNull()
  })
})
