import { describe, it, expect } from 'vitest'
import { rideColour, rideLevel, isRide, carryNotes, splitNote, spotifySearchUrl, rideLeft, playlistUrl } from './ride.js'
import { startRun } from './circuit.js'

describe('ride', () => {
  it('reads the colour from a ride step name', () => {
    expect(rideColour('Bike – Hard · Yellow')).toBe('yellow')
    expect(rideLevel(rideColour('Bike – Max · Red'))).toBe('max')
    expect(rideColour('Push-up')).toBe(null)
    expect(isRide(['Bike – Easy · Blue', 'Bike – Moderate · Green'])).toBe(true)
    expect(isRide(['Bike – Easy · Blue', 'Push-up'])).toBe(false)
    expect(isRide([])).toBe(false)
  })
  it('carries a segment note forward and splits out the song', () => {
    expect(carryNotes(['A — x', undefined, '', 'B — y', null])).toEqual(['A — x', 'A — x', 'A — x', 'B — y', 'B — y'])
    expect(splitNote('Segment 1 · Hill — Codec - Zedd')).toEqual({ title: 'Segment 1 · Hill', song: 'Codec - Zedd' })
    expect(splitNote('Warm-up')).toEqual({ title: 'Warm-up', song: '' })
    expect(spotifySearchUrl('Get Lost / Feel It Still')).toBe('https://open.spotify.com/search/Get%20Lost')
    expect(spotifySearchUrl('')).toBe('')
    const pl = 'https://open.spotify.com/playlist/39m9E8txtdNfaHkhQyVEPn'
    expect(playlistUrl([undefined, 'Warm-Up — Song ' + pl, 'x'])).toBe(pl)
    expect(playlistUrl(['a', ''])).toBe('')
    expect(splitNote('Warm-Up — Song ' + pl)).toEqual({ title: 'Warm-Up', song: 'Song' })
  })
  it('counts the time left in the whole ride', () => {
    const stations = [{ mode: 'time', sec: 60 }, { mode: 'time', sec: 30 }, { mode: 'time', sec: 90 }]
    const run = startRun({ unit: [0, 1, 2], cfg: { mode: 'circuit', rounds: 1, gap: 0 }, stations }, 0)
    // get ready (10 s) then 60 + 30 + 90
    expect(rideLeft(run, 0)).toBe(190)
    expect(rideLeft({ ...run, i: 2, at: 0 }, 10_000)).toBe(20 + 90)
  })
})
