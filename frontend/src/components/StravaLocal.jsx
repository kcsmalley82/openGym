// Strava from this phone (lib/strava-local.js): the Integrations sheet to connect and manage it,
// and the app-shell hook that sends finished workouts and catches the way back from Strava's
// sign-in. Personal build: the new sentences are English only.
import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { fmtAgo, exerciseNameText } from '../lib/format.js'
import { EXIDX } from '../lib/exercises.js'
import { nativeFetch } from '../lib/capacitor-fetch.js'
import { load, save, connected, onChange, authorizeUrl, readCallback, exchange, sendDue, KEY } from '../lib/strava-local.js'
import { Section, Row, Switch, Button, TextField } from './ui.jsx'
import Icon from './Icon.jsx'

const nameOf = id => (EXIDX[id] ? exerciseNameText(EXIDX[id]) : String(id))
const toast = msg => useUI.getState().toast?.(msg)
const API_PAGE = 'https://www.strava.com/settings/api'

export function useStravaLocalState() {
  const [c, setC] = useState(load)
  useEffect(() => onChange(() => setC(load())), [])
  return c
}

let busy = false
async function sendNow() {
  if (busy) return 0
  busy = true
  try { return await sendDue(useStore.getState().S, { fetchFn: nativeFetch, nameOf }) } finally { busy = false }
}

/** App shell: send after each finished workout (and when the app comes back), and finish the sign-in. */
export function useStravaLocal(enabled) {
  const count = useStore(s => s.S?.workouts?.length || 0)
  useEffect(() => { if (enabled && connected()) sendNow().catch(() => {}) }, [enabled, count])
  useEffect(() => {
    if (!enabled) return
    let handle = null
    const got = async url => {
      const cb = readCallback(url)
      if (!cb) return
      if (cb.error) return toast(cb.error === 'scope' ? 'Strava has to be allowed to upload activities. Connect again and leave that box ticked.' : 'Strava was not connected.')
      try { await exchange(cb.code, nativeFetch); toast(t('Strava connected. Your next workout goes up by itself.')) } catch (e) { toast(String(e.message || e)) }
    }
    import('@capacitor/app').then(({ App }) => {
      Promise.resolve(App.addListener('appUrlOpen', e => { if (e?.url) got(String(e.url)) })).then(h => { handle = h })
    }).catch(() => {})
    const vis = () => { if (!document.hidden && connected()) sendNow().catch(() => {}) }
    document.addEventListener('visibilitychange', vis)
    return () => { handle?.remove?.(); document.removeEventListener('visibilitychange', vis) }
  }, [enabled])
}

export function stravaLocalSheet() {
  useUI.getState().openSheet(close => <StravaLocal close={close} />)
}

function StravaLocal({ close }) {
  const c = useStravaLocalState()
  return connected(c) ? <Manage c={c} close={close} /> : <Setup c={c} close={close} />
}

function Setup({ c, close }) {
  const [id, setId] = useState(c.clientId || '')
  const [secret, setSecret] = useState(c.clientSecret || '')
  const ok = /^\d+$/.test(id.trim()) && secret.trim().length >= 20
  const go = () => {
    save({ clientId: id.trim(), clientSecret: secret.trim() })
    try { window.open(authorizeUrl(id.trim()), '_blank', 'noopener,noreferrer') } catch { /* nothing to open with */ }
  }
  return <>
    <div className="intg-head"><h3 className="intg-h"><Icon name="figureRun" /><span>Strava</span></h3></div>
    <p className="intg-lead">Your workouts go up to Strava straight from this phone: rides as indoor rides, strength as Weight Training.</p>
    <ol className="sect-f" style={{ paddingInlineStart: 20, lineHeight: 1.5 }}>
      <li>Open strava.com/settings/api and create an app. Any name and website will do.</li>
      <li>Set <b>Authorization Callback Domain</b> to <b translate="no">localhost</b>.</li>
      <li>Copy its Client ID and Client Secret here, then tap Connect.</li>
    </ol>
    <Button variant="tinted" onClick={() => window.open(API_PAGE, '_blank', 'noopener')}>strava.com/settings/api</Button>
    <label className="intg-label" htmlFor="st-id">Client ID</label>
    <TextField id="st-id" inputMode="numeric" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={id} onChange={e => setId(e.target.value)} />
    <label className="intg-label" htmlFor="st-secret">Client Secret</label>
    <TextField id="st-secret" type="password" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={secret} onChange={e => setSecret(e.target.value)} />
    <p className="sect-f" style={{ marginTop: 6 }}>Kept on this phone only, never synced or put in a backup.</p>
    <Button variant="primary" disabled={!ok} onClick={go}>{t('Connect')}</Button>
    <div style={{ height: 8 }} />
    <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
  </>
}

function Manage({ c, close }) {
  const [sending, setSending] = useState(false)
  const send = async () => {
    setSending(true)
    try { const n = await sendNow(); const l = load().last; toast(l && !l.ok ? l.msg : n ? `Sent ${n} to Strava` : 'Nothing new to send') } finally { setSending(false) }
  }
  const disconnect = () => {
    try { localStorage.removeItem(KEY) } catch { /* nothing kept */ }
    save({ clientId: c.clientId, clientSecret: c.clientSecret })
    toast(t('Strava disconnected'))
    close()
  }
  const last = c.last
  return <>
    <div className="intg-head"><h3 className="intg-h"><Icon name="figureRun" /><span>Strava</span></h3></div>
    <p className="intg-lead" translate="no">{c.athlete}</p>
    <Section footer={t('Cardio goes up as what it was: a run, a ride, a row. Strength as Weight Training, with every set in the description.')}>
      <Row icon="dumbbell" iconTint="var(--orange)" title={t('Strength workouts too')}>
        <Switch aria-label={t('Strength workouts too')} checked={c.strength !== false} onChange={v => save({ strength: v })} />
      </Row>
      <Row icon="play" iconTint="var(--green)" title={t('Uploading')} subtitle={c.paused ? t('Paused. Nothing is sent until you switch it back on.') : null}>
        <Switch aria-label={t('Uploading')} checked={!c.paused} onChange={v => save({ paused: !v })} />
      </Row>
      <Row icon="clock" iconTint="var(--blue)" title={t('Last upload')} value={last?.ok ? fmtAgo(last.at) : t('Not yet')} />
      {last && !last.ok && <Row icon="warning" iconTint="var(--orange)" title={<span className="intg-line">{last.msg}</span>} subtitle={fmtAgo(last.at)} />}
    </Section>
    <Button variant="tinted" disabled={sending || c.paused} onClick={send}>{sending ? t('Checking…') : 'Send now'}</Button>
    <div style={{ height: 8 }} />
    <Button variant="ghost" className="dim" onClick={disconnect}>{t('Disconnect')}</Button>
  </>
}
