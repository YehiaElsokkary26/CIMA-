import { needsAccount } from '../src/lib/access'
import { mainNav } from '../src/components/layout/navLinks'
import { LEGAL_VERSION } from '../src/lib/legal'
import { LEGAL_VERSION as SERVER_VERSION } from '../server/lib/consentVersion'

describe('what a visitor can open', () => {
  it.each(['/home', '/explore', '/events', '/film/4b1c', '/profile/4b1c', '/rules'])('opens %s signed out', (path) => {
    expect(needsAccount(path)).toBe(false)
  })

  it.each(['/upload', '/profile/me', '/profile/me/edit', '/notifications', '/settings', '/admin', '/reveal', '/nowhere'])(
    'asks for an account at %s',
    (path) => {
      expect(needsAccount(path)).toBe(true)
    },
  )
})

describe('the wording people agree to', () => {
  it('has the same version in the app and on the server', () => {
    expect(LEGAL_VERSION).toBe(SERVER_VERSION)
  })
})

describe('navigation for a visitor', () => {
  it('offers Sign in where Profile would be', () => {
    const items = mainNav(false, false)
    expect(items.map((item) => item.to)).toEqual(['/home', '/explore', '/events', '/welcome'])
    expect(items.at(-1)?.label).toBe('Sign in')
  })
})
