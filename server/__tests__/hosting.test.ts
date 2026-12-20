import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { createApp, parseTrustProxy } from '../app'

let webDir: string
beforeAll(() => {
  webDir = fs.mkdtempSync(path.join(os.tmpdir(), 'klaket-web-'))
  fs.mkdirSync(path.join(webDir, 'assets'))
  fs.writeFileSync(path.join(webDir, 'index.html'), '<title>Klaket</title>')
  fs.writeFileSync(path.join(webDir, 'assets', 'index-abc.js'), 'console.log(1)')
})
afterAll(() => fs.rmSync(webDir, { recursive: true, force: true }))
afterEach(() => { vi.unstubAllEnvs() })

describe('TRUST_PROXY', () => {
  it('reads numbers, booleans and addresses', () => {
    expect(['1', '2', 'true', 'false', '', undefined, 'loopback'].map(parseTrustProxy))
      .toEqual([1, 2, true, undefined, undefined, undefined, 'loopback'])
  })

  it('gives each visitor behind the proxy their own rate limit', async () => {
    vi.stubEnv('TRUST_PROXY', '1')
    vi.stubEnv('RATE_LIMIT_PER_MINUTE', '2')
    const app = createApp()
    const hit = async (ip: string) => (await request(app).get('/api/nope').set('X-Forwarded-For', ip)).status
    expect([await hit('1.1.1.1'), await hit('1.1.1.1'), await hit('1.1.1.1')]).toEqual([404, 404, 429])
    expect(await hit('2.2.2.2')).toBe(404)
    // The host's health check is never limited.
    await request(app).get('/api/live').set('X-Forwarded-For', '1.1.1.1').expect(200)
  })
})

describe('serving the website', () => {
  it('serves the app for any screen address, with security headers', async () => {
    const app = createApp({ webDir })
    for (const url of ['/', '/home', '/film/33333333-3333-4333-8333-333333333333']) {
      const res = await request(app).get(url).expect(200)
      expect(res.text).toContain('Klaket')
      expect(res.headers['cache-control']).toBe('no-cache')
      expect(res.headers['content-security-policy']).toContain(`frame-ancestors 'none'`)
      expect(res.headers['x-content-type-options']).toBe('nosniff')
    }
  })

  it('caches built files, and answers 404 for missing ones and unknown API routes', async () => {
    const app = createApp({ webDir })
    expect((await request(app).get('/assets/index-abc.js').expect(200)).headers['cache-control']).toContain('immutable')
    await request(app).get('/assets/old.js').expect(404)
    expect((await request(app).get('/api/nope').expect(404)).body.code).toBe('NOT_FOUND')
  })

  it('in production accepts its own address and refuses other sites', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const app = createApp({ webDir })
    const from = (origin: string, url = '/api/live') => request(app).get(url).set('Host', 'klaket.example').set('Origin', origin)
    await from('https://klaket.example').expect(200)
    await from('https://evil.example').expect(403)
    await from('https://klaket.example', '/assets/index-abc.js').expect(200)
  })
})
