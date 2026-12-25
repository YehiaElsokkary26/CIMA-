import { mainNav } from '../src/components/layout/navLinks'

describe('main navigation', () => {
  it('gives a filmmaker Home, Explore, Upload, Events, Profile, in that order', () => {
    expect(mainNav(true).map((item) => item.to)).toEqual(['/home', '/explore', '/upload', '/events', '/profile/me'])
    expect(mainNav(true).find((item) => item.isUpload)?.to).toBe('/upload')
  })

  it('keeps Profile for a viewer, who has no upload button', () => {
    expect(mainNav(false).map((item) => item.to)).toEqual(['/home', '/explore', '/events', '/profile/me'])
  })
})
