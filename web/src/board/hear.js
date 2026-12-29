/* What the microphone hears, worked out on the phone. Only loudness is kept, never the sound itself; the app sends on nothing but the timings. */
export const HOP = 256
/* loudness in short steps: v[0] the crisp part, where flaps are, and v[1] all of it */
export function meter() {
  let last = 0, n = 0, hi = 0, all = 0
  return (pcm, out) => { for (const x of pcm) { hi += (x - last) ** 2; all += x * x; last = x; if (++n === HOP) { out.push([Math.log(hi / HOP + 1e-10), Math.log(all / HOP + 1e-10)]); n = hi = all = 0 } } }
}
/* how sharply it gets louder at each step, capped so one bang cannot outvote the rest */
function rises(env, k) {
  const o = new Float32Array(env.length)
  for (let i = 4; i < env.length; i++) o[i] = Math.min(2.5, Math.max(0, (env[i][k] + (env[i + 1] || env[i])[k] - env[i - 3][k] - env[i - 4][k]) / 2))
  return o
}
const spread = (o, w) => o.map((_, i) => { let m = 0; for (let j = Math.max(0, i - w); j <= i + w && j < o.length; j++) if (o[j] > m) m = o[j]; return m })

/* The sweep is 22 columns, so 22 evenly spaced clicks. env starts a little before the send at step `sent`; step is in seconds.
   Returns { delay, pace } in seconds. pace is null when the columns do not come out even, and the whole answer is null when nothing was heard. */
export function sweepOf(env, sent, step) {
  const quiet = env.slice(0, sent).map(x => x[0]).sort((a, b) => a - b), floor = quiet[Math.floor(quiet.length * 0.8)] ?? 0
  const loud = env.map(x => x[0] > floor + 1.2), o = spread(rises(env.map(x => [Math.max(x[0], floor + 0.4)]), 0), 2)
  const avg = o.slice(sent).reduce((a, b) => a + b, 0) / Math.max(1, o.length - sent)
  let best = { score: 0 }
  for (let p = 0.07; p <= 0.7; p += 0.001) {
    const d = p / step, end = Math.min(sent + 12 / step, env.length - 21 * d - 1)
    for (let s = sent; s < end; s++) {
      let sum = 0, hits = 0
      for (let k = 0; k < 22; k++) { const v = o[Math.round(s + k * d)]; sum += v; if (v > 0.6) hits++ }
      const score = sum / 22 - avg
      if (score > best.score) best = { score, s, p, hits }
    }
  }
  if (best.hits >= 18 && best.score > 0.5) {
    /* the middle of equally good answers, not the first one */
    let a = best.s; while (a + 1 < o.length && a - best.s < 4 && o[a + 1] >= o[best.s] - 1e-6) a++
    return { delay: ((best.s + a) / 2 - sent) * step, pace: best.p }
  }
  /* no even pace: the first sound that goes on, either as one long rattle or as at least three more clicks within three seconds */
  for (let i = sent; i < env.length - 12; i++) {
    if (!loud[i]) continue
    let clicks = 0
    for (let j = i, end = i + 3 / step, gap = Math.round(0.06 / step); j < end && j < o.length; j++) if (loud[j] && o[j] > 0.6) { clicks++; j += gap }
    if (clicks >= 4 || loud.slice(i, i + 40).filter(Boolean).length >= 25) return { delay: (i - sent) * step, pace: null }
  }
  return null
}

/* The beat of whatever is playing: { beat, at } in seconds, at being one beat counted from the start of env. near narrows the search to a beat already known. */
export function beatOf(env, step, near) {
  const a = rises(env, 0), b = rises(env, 1), o = spread(a.map((x, i) => x + b[i]), 1), avg = o.reduce((x, y) => x + y, 0) / o.length
  const lo = near ? near * 0.98 : 60 / 180, hi = near ? near * 1.02 : 60 / 70, found = []
  if (env.length * step < 8 || avg < 0.02) return null
  for (let p = lo; p <= hi; p *= 1.0008) {
    const d = p / step, n = Math.floor((o.length - 2) / d) - 1
    for (let s = 0; s < d; s++) {
      let sum = 0, half = 0
      for (let k = 0; k <= n; k++) { sum += o[Math.round(s + k * d)]; half += o[Math.round(s + (k + 0.5) * d)] || 0 }
      /* most music also moves on the half beat, which tells a beat from one and a half */
      found.push([((sum + half * 0.5) / (n + 1) / avg) * (near ? 1 : Math.exp(-0.5 * (Math.log2((p * 120) / 60) / 0.9) ** 2)), p, s, sum / (n + 1) / avg])
    }
  }
  const top = found.reduce((x, y) => (y[0] > x[0] ? y : x))
  return top[3] > 1.8 ? { beat: top[1], at: top[2] * step } : null
}

/* Opens the microphone. Must be called from a tap. Resolves to null when it is refused or missing. */
export async function listen() {
  let ctx, stream
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)(); ctx.resume().catch(() => {})
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    await ctx.resume()
    const src = ctx.createMediaStreamSource(stream), node = ctx.createScriptProcessor(1024, 1, 1), feed = meter(), env = [], gaps = [], step = HOP / ctx.sampleRate
    let gone = 0
    node.onaudioprocess = e => {
      feed(e.inputBuffer.getChannelData(0), env)
      gaps.push(performance.now() / 1000 - (gone + env.length) * step); if (gaps.length > 60) gaps.shift()
      if (env.length > 60 / step) { const cut = Math.floor(30 / step); env.splice(0, cut); gone += cut }
    }
    src.connect(node); node.connect(ctx.destination) /* it plays silence; without this it never runs */
    return {
      step,
      /* the steps from one moment to another, with the moment the first of them began */
      take(from, to) { const zero = Math.min(...gaps) + gone * step, i = Math.max(0, Math.round((from - zero) / step)); return { env: env.slice(i, Math.max(i, Math.round((to - zero) / step))), from: zero + i * step } },
      close() { node.onaudioprocess = null; stream.getTracks().forEach(t => t.stop()); ctx.close().catch(() => {}) }
    }
  } catch { stream?.getTracks().forEach(t => t.stop()); ctx?.close().catch(() => {}); return null }
}
