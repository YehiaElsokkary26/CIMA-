import { runtimeMinutes } from '../src/lib/runtime'

// The server only takes whole minutes from 1 up. A short film used to be sent
// as 0, which failed after the whole video had already been uploaded.
describe('the runtime sent with a film', () => {
  it.each([
    ['12', 12],
    ['12.6', 13],
    ['0.4', 1],
    ['1', 1],
  ])('turns "%s" into %d whole minutes', (typed, minutes) => {
    expect(runtimeMinutes(typed)).toBe(minutes)
  })

  it.each(['', '   ', '0', '-3', 'abc'])('sends nothing for "%s", so the file’s own length can fill it in', (typed) => {
    expect(runtimeMinutes(typed)).toBeUndefined()
  })
})
