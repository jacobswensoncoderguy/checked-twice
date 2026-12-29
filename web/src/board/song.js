/* Vestaboard takes one message every 15 seconds, so a flip goes out every few bars and a quarter of the tiles changes each time.
   That leaves every tile at least a minute of rest, which is what the warranty covers. */
export const BEAT = 0.5, DROPS = 12, LENGTH = 32 * BEAT * (DROPS + 1) /* the track: 120 beats a minute, a drop every 32 beats */
export const MIN_GAP = 15.2, MAX_LEAD = 5
export const BASE = 66 /* green, then blue, violet, white: neighbours in Vestaboard's list, so each flip should be a short one */
export const base = () => Array.from({ length: 6 }, () => Array(22).fill(BASE))
export const hit = (grid, i) => grid.map((row, r) => row.map((x, c) => ((r + c) % 4 === i % 4 ? BASE + 1 + Math.floor(i / 4) : x)))
/* beats between drops: whole four-bar phrases, at least 15.5 seconds */
export const every = beat => 16 * Math.ceil(15.5 / (16 * beat) - 1e-9)
/* due: send now. late: the moment is well past, skip it. All in seconds from the drop. */
export const state = (toDrop, lead, sinceLast) => (toDrop < -0.3 ? 'late' : toDrop <= lead && sinceLast >= MIN_GAP ? 'due' : 'wait')
/* A tap says when the flips were heard. People tap about a fifth of a second after a sound; that is an allowance, not a measurement. */
export const fix = (lead, after) => { const late = after - 0.2; return { late, lead: Math.min(MAX_LEAD, Math.max(0, lead + late)) } }

/* Tapping along: the first tap is a downbeat. Returns the beat in seconds and the moment of beat 0, or null until it is steady. */
export function tempo(taps) {
  const n = taps.length
  if (n < 8) return null
  const mid = (n - 1) / 2, avg = taps.reduce((a, b) => a + b, 0) / n
  const beat = taps.reduce((s, t, i) => s + (i - mid) * (t - avg), 0) / (n * (n * n - 1) / 12), zero = avg - mid * beat
  return beat >= 0.3 && beat <= 1.2 && taps.every((t, i) => Math.abs(t - zero - i * beat) < beat * 0.3) ? { beat, zero } : null
}
/* The sweep moves at its own pace, so the track changes speed until a column lands on every beat (or half, or second beat). */
export function rateFor(pace) {
  if (!(pace > 0.02 && pace < 5)) return 1
  let r = BEAT / pace
  while (r > 1.03) r /= 2
  while (r <= 0.515) r *= 2
  return r
}

/* The track is made here, note by note, so it belongs to nobody else. The drums stop on each drop to leave room for the flaps. */
export function track(rate = 22050) {
  const n = Math.round(LENGTH * rate), out = new Float32Array(n), T = 2 * Math.PI
  const add = (at, secs, f) => { const s = Math.round(at * rate), e = Math.min(n, s + Math.round(secs * rate)); for (let i = s; i < e; i++) out[i] += f((i - s) / rate) }
  let seed = 7
  const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1 }
  const hz = m => 440 * 2 ** ((m - 69) / 12), saw = p => 2 * (p - Math.floor(p + 0.5))
  const CHORDS = [[45, 57, 60, 64], [41, 57, 60, 65], [48, 55, 60, 64], [43, 55, 59, 62]] /* Am F C G, two bars each */
  for (let b = 0; b < LENGTH / BEAT; b++) {
    const at = b * BEAT, sec = Math.floor(b / 32), inSec = b % 32, last = sec === DROPS, drop = sec > 0 && inSec < 2, gap = !last && inSec === 31
    const [bass, ...notes] = CHORDS[Math.floor(inSec / 8)]
    if (!drop && !gap && !(last && inSec >= 16)) add(at, 0.3, t => 0.75 * Math.exp(-t * 11) * Math.sin(T * (48 * t + 9 * (1 - Math.exp(-t * 28)))))
    if (sec > 0 && !last && !drop && !gap && b % 2) add(at, 0.18, t => 0.22 * Math.exp(-t * 24) * noise())
    if (sec > 1 && !last && !drop && !gap) add(at + BEAT / 2, 0.05, t => 0.12 * Math.exp(-t * 70) * noise())
    if (sec > 0 && !drop && !gap && !(last && inSec >= 24)) for (const h of [0, 0.5]) add(at + h * BEAT, 0.22, t => 0.2 * Math.exp(-t * 7) * (Math.sin(T * hz(bass) * t) + 0.4 * saw(hz(bass) * t)))
    if (!gap) for (let k = 0; k < 2; k++) { const f = hz(notes[(b * 2 + k) % 3] + (sec % 4 > 1 ? 24 : 12)); add(at + (k * BEAT) / 2, 0.4, t => 0.1 * Math.min(1, t * 200) * Math.exp(-t * 8) * (Math.sin(T * f * t) + 0.3 * Math.sin(T * 2 * f * t))) }
    if (inSec % 8 === 0) for (const m of notes) add(at, 4 - (inSec === 24 && !last ? BEAT : 0), t => 0.045 * Math.min(1, t * 3) * Math.min(1, (4 - t) * 3) * Math.sin(T * hz(m) * t + 0.8 * Math.sin(T * 0.4 * t)))
    if (!last && inSec === 24) add(at, 3.5, t => 0.13 * (t / 3.5) ** 2 * noise())
  }
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i])
  return out
}
export function wav(pcm, rate = 22050) {
  const b = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(b), s = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)) }
  s(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, pcm.length * 2, true)
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, pcm[i] * 32000, true)
  return b
}
