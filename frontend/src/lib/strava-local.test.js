import { describe, it, expect, beforeEach } from 'vitest'
import { load, save, authorizeUrl, readCallback, exchange, due, sendDue, payloadOf, connected, KEY } from './strava-local.js'

const mem = new Map()
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) }
const names = { b: 'Bike – Hard · Yellow', e: 'Bike – Easy · Blue', p: 'push-up' }
const nameOf = id => names[id] || id
const res = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })

const ride = (id, end) => ({ id, name: 'VASA Zone #1', d: '2026-11-30', start: end - 45 * 60e3, end,
  entries: [{ id: 'e', sets: [{ sec: 300, done: true }] }, { id: 'b', sets: [{ sec: 180, done: true }, { sec: 60, done: false }] }] })

beforeEach(() => mem.clear())

describe('strava-local', () => {
  it('builds the mobile sign-in and reads the way back', () => {
    const u = new URL(authorizeUrl(' 123 '))
    expect(u.origin + u.pathname).toBe('https://www.strava.com/oauth/mobile/authorize')
    expect(u.searchParams.get('client_id')).toBe('123')
    expect(u.searchParams.get('redirect_uri')).toBe('opengymkc://localhost/strava')
    expect(readCallback('opengymkc://localhost/strava?code=abc&scope=read,activity:write')).toEqual({ code: 'abc' })
    expect(readCallback('opengymkc://localhost/strava?code=abc&scope=read')).toEqual({ error: 'scope' })
    expect(readCallback('opengymkc://localhost/strava?error=access_denied')).toEqual({ error: 'denied' })
    expect(readCallback('https://opengym.ch/r')).toBe(null)
  })

  it('a class goes up as an indoor ride with its length', () => {
    const p = payloadOf(ride('w1', Date.parse('2026-11-30T12:00:00Z')), nameOf)
    expect(p.exercises[1].sets).toEqual([{ minutes: 3 }])
  })

  it('connects, then sends each new workout once', async () => {
    save({ clientId: '1', clientSecret: 's' })
    const now = Date.parse('2026-11-30T12:00:00Z')
    const calls = []
    const fetchFn = async (url, init) => {
      calls.push({ url, body: init.body })
      if (url.includes('oauth/token')) return res(200, { access_token: 'A', refresh_token: 'R', expires_at: now / 1000 + 21600, athlete: { firstname: 'K' } })
      return res(201, { id: 9 })
    }
    await exchange('abc', fetchFn, now - 1000)
    expect(connected()).toBe(true)
    expect(load().athlete).toBe('K')
    const S = { unit: 'lb', workouts: [ride('old', now - 5000), ride('w1', now)] }
    // the workout from before connecting stays put
    expect(due(S.workouts, load(), now).map(w => w.id)).toEqual(['w1'])
    expect(await sendDue(S, { fetchFn, nameOf, now })).toBe(1)
    const up = new URLSearchParams(calls.at(-1).body)
    expect(up.get('sport_type')).toBe('Ride')
    expect(up.get('trainer')).toBe('1')
    expect(up.get('elapsed_time')).toBe(String(8 * 60))
    expect(up.get('name')).toBe('VASA Zone #1')
    expect(await sendDue(S, { fetchFn, nameOf, now })).toBe(0)
    expect(load().last).toMatchObject({ ok: true })
  })

  it('keeps a refused upload for next time and says why', async () => {
    const now = Date.parse('2026-11-30T12:00:00Z')
    save({ clientId: '1', clientSecret: 's', access: 'A', refresh: 'R', expiresAt: now + 3600e3, since: 0 })
    const S = { workouts: [ride('w1', now)] }
    expect(await sendDue(S, { fetchFn: async () => res(500, {}), nameOf, now })).toBe(0)
    expect(load().last).toMatchObject({ ok: false })
    expect(due(S.workouts, load(), now)).toHaveLength(1)
    expect(JSON.parse(mem.get(KEY)).sent || []).toEqual([])
  })
})
