// Strava straight from this phone (a personal build): no openGym server in between. The phone
// signs in to the person's own Strava API app (client id + secret, entered once in Integrations →
// Strava), keeps the tokens in its own storage (never in the synced state or a backup), and
// uploads each finished workout once, the same activity the server would send
// (api/integrations/providers/strava.js activityFor). A cycling class's "Bike – … · Colour" steps
// go up as an indoor ride.
//
// Only workouts that end after connecting and in the last seven days are sent, so connecting
// never floods Strava with history.
import { activityFor, TOKEN_URL, ACTIVITY_URL, SCOPE } from '../../../api/integrations/providers/strava.js'
import { rideColour } from './ride.js'

export const MOBILE_AUTHORIZE_URL = 'https://www.strava.com/oauth/mobile/authorize'
// The app answers this address (AndroidManifest intent filter, scheme opengymkc). Strava checks
// its host against the API app's "Authorization Callback Domain", which is therefore localhost.
export const REDIRECT_URI = 'opengymkc://localhost/strava'
export const KEY = 'kc_strava_v1'
const WEEK = 7 * 864e5
const SENT_MAX = 200

const store = () => { try { return globalThis.localStorage || null } catch { return null } }
export function load() {
  try { const v = JSON.parse(store()?.getItem(KEY) || 'null'); return v && typeof v === 'object' ? v : {} } catch { return {} }
}
export function save(patch) {
  const next = { ...load(), ...patch }
  try { store()?.setItem(KEY, JSON.stringify(next)) } catch { /* private mode: nothing kept */ }
  emit()
  return next
}
export const connected = (c = load()) => !!(c.refresh && c.clientId)

const subs = new Set()
export const onChange = fn => { subs.add(fn); return () => subs.delete(fn) }
const emit = () => subs.forEach(fn => { try { fn() } catch { /* a listener's problem */ } })

export function authorizeUrl(clientId) {
  const u = new URL(MOBILE_AUTHORIZE_URL)
  u.search = new URLSearchParams({ client_id: String(clientId).trim(), redirect_uri: REDIRECT_URI, response_type: 'code', approval_prompt: 'auto', scope: SCOPE }).toString()
  return u.toString()
}

/** The callback address back from Strava → { code } | { error } | null when it is not ours. */
export function readCallback(url) {
  let u
  try { u = new URL(url) } catch { return null }
  if (u.protocol !== 'opengymkc:' || !/strava/.test(u.pathname + u.host)) return null
  const q = u.searchParams
  if (q.get('error')) return { error: 'denied' }
  if (!String(q.get('scope') || '').split(/[\s,]+/).includes(SCOPE)) return { error: 'scope' }
  return q.get('code') ? { code: q.get('code') } : { error: 'code' }
}

const form = o => Object.entries(o).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(String(v))).join('&')
const tokensOf = (data, keepRefresh) => data?.access_token
  ? { access: data.access_token, refresh: data.refresh_token || keepRefresh, expiresAt: Number(data.expires_at) * 1000 || Date.now() + 3600e3 }
  : null

/** Code → tokens. `fetchFn` is the network (lib/capacitor-fetch.js nativeFetch on the phone). */
export async function exchange(code, fetchFn, now = Date.now()) {
  const c = load()
  const r = await fetchFn(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: form({ client_id: c.clientId, client_secret: c.clientSecret, code, grant_type: 'authorization_code' }) })
  const data = await r.json().catch(() => null)
  const tok = tokensOf(data)
  if (!r.ok || !tok) throw new Error(`Strava did not hand over the sign-in (${r.status}).`)
  const a = data.athlete || {}
  return save({ ...tok, athlete: [a.firstname, a.lastname].filter(Boolean).join(' ') || 'Strava', since: now, sent: [], last: null })
}

async function token(fetchFn, now) {
  const c = load()
  if (c.access && c.expiresAt - now > 120e3) return c.access
  const r = await fetchFn(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: form({ client_id: c.clientId, client_secret: c.clientSecret, grant_type: 'refresh_token', refresh_token: c.refresh }) })
  const tok = tokensOf(await r.json().catch(() => null), c.refresh)
  if (!r.ok || !tok) throw Object.assign(new Error('Reconnect Strava: it no longer accepts this sign-in.'), { gone: r.status === 400 || r.status === 401 })
  save(tok)
  return tok.access
}

const done = s => (s?.sides ? s.sides.L?.done === true || s.sides.R?.done === true : s?.done === true)
const n = v => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/**
 * A saved workout (S.workouts[]) as the server's workout payload (api/integrations/events.js),
 * with a ride step's seconds as cardio minutes so the class goes up as a ride, not strength.
 */
export function payloadOf(w, nameOf, unit = 'kg') {
  const exercises = (w.entries || []).map(e => {
    const name = nameOf(e.id)
    const ride = !!rideColour(name)
    const sets = (e.sets || []).filter(done).map(s => {
      if (ride && n(s.sec)) return { minutes: s.sec / 60 }
      const o = {}
      if (n(s.w) != null) o.weight = s.w
      if (n(s.r) != null) o.reps = s.r
      if (n(s.sec) != null) o.seconds = s.sec
      if (n(s.min) != null) o.minutes = s.min
      if (n(s.speed) != null) o.speedKmh = s.speed
      if (n(s.km) != null && s.km > 0) o.distanceKm = s.km
      if (n(s.incline) != null) o.incline = s.incline
      if (s.warmup === true || s.phase === 'warmup') o.warmup = true
      return o
    })
    return { id: String(e.id), name, sets }
  })
  let sets = 0, volume = 0
  for (const e of exercises) for (const s of e.sets) { if (!s.warmup) { sets++; volume += (s.weight || 0) * (s.reps || 0) } }
  const start = n(w.start), end = n(w.end)
  return {
    name: w.name || null,
    date: typeof w.d === 'string' ? w.d.slice(0, 10) : null,
    startedAt: start ? new Date(start).toISOString() : null,
    durationMin: start && end && end > start ? Math.round((end - start) / 60000) : null,
    unit: unit === 'lb' ? 'lb' : 'kg',
    totals: { sets, volume: Math.round(volume * 10) / 10 },
    exercises,
    records: (w.prs || []).map(id => ({ name: nameOf(id) })),
    ...(w.note ? { note: String(w.note) } : {}),
  }
}

const endOf = w => n(w.end) || n(w.start) || 0

/** The workouts still to send: finished after connecting, in the last week, not sent yet. */
export function due(workouts, c = load(), now = Date.now()) {
  if (!connected(c) || c.paused) return []
  const sent = new Set(c.sent || [])
  return (workouts || []).filter(w => w && w.id && !sent.has(w.id) && endOf(w) >= (c.since || 0) && now - endOf(w) < WEEK)
}

/** Send what is due, one at a time. → number sent. Errors land in `last`, and the rest wait. */
export async function sendDue(S, { fetchFn, nameOf, now = Date.now() }) {
  let count = 0
  for (const w of due(S?.workouts, load(), now)) {
    const strength = load().strength !== false
    const act = activityFor(payloadOf(w, nameOf, S.unit), { strength })
    const mark = () => save({ sent: [...(load().sent || []), w.id].slice(-SENT_MAX) })
    if (!act) { mark(); continue }
    try {
      const access = await token(fetchFn, now)
      const r = await fetchFn(ACTIVITY_URL, { method: 'POST', headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: form(act) })
      if (r.status !== 201 && r.status !== 200) throw new Error(`Strava refused the activity (${r.status}).`)
      mark()
      save({ last: { ok: true, at: now, name: act.name } })
      count++
    } catch (e) {
      save({ last: { ok: false, at: now, msg: String(e?.message || e) } })
      break
    }
  }
  return count
}
