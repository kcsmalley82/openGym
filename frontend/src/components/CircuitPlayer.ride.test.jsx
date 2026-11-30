// @vitest-environment happy-dom
// Ride mode (lib/ride.js): a cycling class on the circuit clock shows the step's colour, its
// level, the segment and song, and what comes next.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { DEF, useStore } from '../store/useStore.js'
import { useCircuit } from '../store/useCircuit.js'
import { registerCustom } from '../lib/exercises.js'
import CircuitPlayer from './CircuitPlayer.jsx'
import { PREP_SEC } from '../lib/circuit.js'

const customs = [
  { id: 'c_e', n: 'Bike – Easy · Blue', bp: 'cardio', custom: true },
  { id: 'c_h', n: 'Bike – Hard · Yellow', bp: 'cardio', custom: true },
]
const cfg = { mode: 'circuit', rounds: 1, gap: 0 }
const step = (id, sec, note) => ({ id, rid: 'r', sg: 'ride', target: { mode: 'time', sets: 1, sec, sg: 'ride', sgCircuit: cfg, ...(note ? { note } : {}) }, sets: [{ w: 0, sec, done: false }] })

function install() {
  const st = JSON.parse(JSON.stringify(DEF))
  st.sound = false
  st.spokenCues = false
  st.customEx = customs
  registerCustom(customs)
  st.routines = [{ id: 'r', name: 'Ride', ex: [] }]
  st.workouts = []
  st.active = { id: 'w', d: '2026-11-30', start: Date.now(), routineIds: ['r'], routineId: 'r', name: 'Ride', bw: null, cur: 0,
    entries: [step('c_e', 60, 'Warm-Up — I\'m Coming Out - Diana Ross https://open.spotify.com/playlist/39m9E8txtdNfaHkhQyVEPn'), step('c_h', 120, 'Segment 1 · Hill Climb — Codec - Zedd'), step('c_e', 30)] }
  useStore.setState({ S: st, user: null })
}

let root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  useCircuit.getState().reset()
  install()
  const el = document.createElement('div'); document.body.appendChild(el)
  root = createRoot(el)
})
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; useCircuit.getState().reset(); vi.useRealTimers() })

describe('ride mode', () => {
  it('shows the colour, level, song and what is next', () => {
    act(() => { useCircuit.getState().openAt(0); useCircuit.getState().start() })
    act(() => root.render(<CircuitPlayer />))
    // get ready: neutral, the first step's level below
    expect(document.querySelector('.cp-ride.is-prep')).toBeTruthy()
    // get ready offers the class playlist, the song without its link
    expect([...document.querySelectorAll('.ride-song')].map(b => b.textContent)).toEqual(['I\'m Coming Out - Diana Ross', 'Spotify playlist'])
    act(() => { vi.setSystemTime(1_000_000 + PREP_SEC * 1000 + 61_000); useCircuit.getState().tick() })
    act(() => root.render(<CircuitPlayer />))
    act(() => vi.advanceTimersByTime(250))   // the player's own clock catches up
    const screen = document.querySelector('.cp-ride')
    expect(screen.className).toContain('ride-yellow')
    expect(screen.querySelector('.ride-level').textContent).toBe('Hard · Yellow')
    expect(screen.querySelector('.ride-seg').textContent).toBe('Segment 1 · Hill Climb')
    expect(screen.querySelector('.ride-song').textContent).toContain('Codec - Zedd')
    expect(screen.querySelector('.ride-next').textContent).toContain('Easy · Blue')
    // 119 s of this step + 30 s after it
    expect(screen.querySelector('.cp-top-t').textContent).toContain('2:29')
  })
  it('opens the song in Spotify', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    act(() => { useCircuit.getState().openAt(0); useCircuit.getState().start() })
    act(() => { vi.setSystemTime(1_000_000 + PREP_SEC * 1000 + 1000); useCircuit.getState().tick() })
    act(() => root.render(<CircuitPlayer />))
    act(() => document.querySelector('.ride-song').click())
    expect(open).toHaveBeenCalledWith('https://open.spotify.com/search/I\'m%20Coming%20Out%20-%20Diana%20Ross', '_blank', 'noopener,noreferrer')
  })
})
