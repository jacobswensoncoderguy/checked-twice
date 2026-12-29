// node scripts/song-test.mjs : the timing, the tile wear and the sound of the song. Nothing here can reach the board.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import * as S from '../web/src/board/song.js';
import * as H from '../web/src/board/hear.js';
import { badGrid, tooSoon } from '../supabase/functions/song/rules.js';
// plays a run in 50 ms steps
function sim(beat, lead) {
  let g = S.hit(S.base(), 0), before = -19, at = 0, goal = null, i = 1; const last = {}, off = []; let far = 0;
  g.forEach((r, y) => r.forEach((c, x) => { if (c !== S.BASE) last[y + ',' + x] = before; }));
  for (let t = 0; i < S.FLIPS && t < 1500; t += 0.05) {
    at += 0.05 / beat; const drop = S.every(beat); goal ??= (Math.floor((at + lead / beat) / drop) + 1) * drop;
    const s = S.state((goal - at) * beat, lead, t - before); if (s === 'wait') continue;
    const mine = goal; goal += drop; if (s === 'late') continue;
    const next = S.hit(g, i++); assert(!badGrid(next) && !tooSoon(t - before));
    next.forEach((r, y) => r.forEach((c, x) => { if (c !== g[y][x]) { assert.equal(c, g[y][x] + 1); const k = y + ',' + x; assert(!(t - last[k] < 60), 'a tile changed twice in a minute'); last[k] = t; } }));
    g = next; before = t; far = Math.max(far, Math.abs(lead - (mine - at) * beat));
  }
  assert.equal(i, S.FLIPS); assert(g.flat().every(c => c === 69)); return far;
}
for (let n = 0; n < 200; n++) { const far = sim(0.3 + Math.random() * 0.9, Math.random() * 10); assert(far < 0.11, 'off the beat by ' + far); }
for (let bpm = 60; bpm <= 200; bpm++) { const s = S.every(60 / bpm) * 60 / bpm; assert(s >= 15.49 && s < 32); }
for (let p = 0.05; p < 2; p += 0.01) { const r = S.rateFor(p), per = p * r / S.BEAT; assert(r > 0.5 && r <= 1.03 && Math.abs(Math.log2(per) - Math.round(Math.log2(per))) < 1e-6 && S.every(S.BEAT / r) * S.BEAT / r >= 15.49); }
const t0 = Date.now(), pcm = S.track(), rms = (a, b) => Math.sqrt(pcm.slice(a * 22050, b * 22050).reduce((s, x) => s + x * x, 0) / ((b - a) * 22050));
console.log('track', S.LENGTH, 's, made in', Date.now() - t0, 'ms');
assert(pcm.every(Number.isFinite) && rms(48, 49) < rms(50, 51) * 0.6);

// the ear: made-up flaps and music, at the loudness a phone across the room might hear
const R = 48000, step = H.HOP / R, noise = () => Math.random() * 2 - 1, envOf = pcm => { const e = []; H.meter()(pcm, e); return e; };
const room = (secs, hum) => Float32Array.from({ length: secs * R }, (_, i) => hum * noise() + hum * 2 * Math.sin(i * 0.0157));
const clack = (pcm, at, loud) => { const s = Math.round(at * R); for (let i = 0; i < 0.03 * R && s + i < pcm.length; i++) pcm[s + i] += loud * noise() * Math.exp(-i / R / 0.008); };
for (const [pace, delay, hum, wobble] of [[0.1, 1.3, .001, .003], [0.25, 3.4, .002, .008], [0.5, 2.2, .004, .01], [0.62, 5.1, .001, .01], [0.08, 0.7, .002, .002]]) {
  const pcm = room(21, hum); for (let k = 0; k < 22; k++) for (let j = 0; j < 2; j++) clack(pcm, 2 + delay + k * pace + Math.random() * wobble, 0.03 + Math.random() * 0.03);
  const t = Date.now(), g = H.sweepOf(envOf(pcm), Math.round(2 / step), step); console.log('flaps', pace, delay, '-> heard', g?.pace?.toFixed(3), g?.delay.toFixed(2), Date.now() - t, 'ms');
  assert(g && Math.abs(g.pace - pace) < 0.003 && Math.abs(g.delay - delay) < 0.04);
}
{ const pcm = room(21, .002); let t = 4; for (let k = 0; k < 22; k++) { clack(pcm, t, .05); t += 0.1 + Math.random() * 0.6; } const g = H.sweepOf(envOf(pcm), Math.round(2 / step), step); assert(g && g.pace === null && Math.abs(g.delay - 2) < 0.05, 'uneven columns ' + JSON.stringify(g)); }
{ const pcm = room(21, .002); for (let i = 0; i < 0.6 * R; i++) pcm[Math.round(3.5 * R) + i] += .04 * noise(); const g = H.sweepOf(envOf(pcm), Math.round(2 / step), step); assert(g && g.pace === null && Math.abs(g.delay - 1.5) < 0.05, 'all at once'); }
{ const pcm = room(21, .002); clack(pcm, 5, .2); assert.equal(H.sweepOf(envOf(pcm), Math.round(2 / step), step), null, 'one bang is not the board'); }
assert.equal(H.sweepOf(envOf(room(21, .002)), Math.round(2 / step), step), null); assert.equal(H.beatOf(envOf(room(12, .002)), step), null);
for (const rate of [0.7, 0.85, 1, 1.02, 1.3]) { // our own track heard from across the room, at other speeds, starting mid-beat
  const from = 50.13 * 22050, heard = Float32Array.from({ length: 12 * R }, (_, i) => 0.1 * pcm[Math.floor(from + (i / R) * rate * 22050)] + .002 * noise());
  const t = Date.now(), b = H.beatOf(envOf(heard), step), want = 0.5 / rate, ratio = b && b.beat / want, first = (50.5 - 50.13) / rate, off = b && Math.abs(((b.at - first) / want) % 1);
  console.log('music at', (120 * rate).toFixed(0), '-> heard', b && (60 / b.beat).toFixed(1), Date.now() - t, 'ms');
  assert(b && [0.5, 1, 2].some(x => Math.abs(ratio / x - 1) < 0.01), 'tempo'); assert([0, .5, 1].some(x => Math.abs(off - x) < 0.12), 'phase ' + off);
}
if (process.env.WAV) writeFileSync(process.env.WAV, Buffer.from(S.wav(pcm)));
assert(badGrid([[1]]) && badGrid(null) && tooSoon(3) && !tooSoon(null)); console.log('PASS');
