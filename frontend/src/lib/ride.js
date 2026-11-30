// Ride mode for a cycling class on the circuit clock (lib/circuit.js). A class is a routine whose
// stations are all "Bike – <Level> · <Colour>" steps (the VASA Zone plan file): the player then
// shows the whole screen in the step's colour, the segment and song, and the time left in the ride.
import { stepAt, stepCount, leftOf } from './circuit.js'

const LEVEL_OF = { blue: 'easy', green: 'moderate', yellow: 'hard', red: 'max' }

/** 'blue' | 'green' | 'yellow' | 'red' for a ride step's exercise name, else null. */
export function rideColour(name) {
  const m = /·\s*(blue|green|yellow|red)\s*$/i.exec(String(name || ''))
  return m ? m[1].toLowerCase() : null
}
export const rideLevel = colour => LEVEL_OF[colour] || null

/** A run is a ride when every station is a ride step. */
export const isRide = names => names.length > 0 && names.every(n => rideColour(n))

/** Each station's note, or the last note before it: a note opens a segment and lasts until the next. */
export function carryNotes(notes) {
  let last = ''
  return notes.map(n => (last = (typeof n === 'string' && n.trim()) ? n.trim() : last))
}

const PLAYLIST = /\s*https:\/\/open\.spotify\.com\/playlist\/[A-Za-z0-9]+/

/** The class's Spotify playlist: the first playlist link in any of its notes, or ''. */
export const playlistUrl = notes => (notes.map(n => PLAYLIST.exec(String(n || ''))).find(Boolean)?.[0] || '').trim()

/** "Segment 2 · Hill Climb — Song" → { title: 'Segment 2 · Hill Climb', song: 'Song' }. A playlist link is left out. */
export function splitNote(note) {
  const s = String(note || '').replace(PLAYLIST, '')
  const i = s.lastIndexOf(' — ')
  return i < 0 ? { title: s, song: '' } : { title: s.slice(0, i), song: s.slice(i + 3) }
}

/** Spotify's search for a song: opens the Spotify app on a phone that has it, the web player otherwise. */
export function spotifySearchUrl(song) {
  const q = String(song || '').split(' / ')[0].trim()
  return q ? 'https://open.spotify.com/search/' + encodeURIComponent(q) : ''
}

/** Seconds left in the whole ride: what is left of this step plus every fixed step after it. */
export function rideLeft(run, now = Date.now()) {
  if (!run) return 0
  let sec = Math.max(0, leftOf(run, now) || 0)
  const n = stepCount(run.cfg, run.stations.length)
  for (let i = run.i + 1; i < n; i++) sec += stepAt(run.cfg, run.stations, i)?.sec || 0
  return sec
}
