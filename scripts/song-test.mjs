// node scripts/song-test.mjs : the timing, the tile wear and the sound of the song. Nothing here can reach the board.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import * as S from '../web/src/board/song.js';
import { badGrid, tooSoon } from '../supabase/functions/song/rules.js';
// plays a run in 50 ms steps; the beat may change on the way, as it does when the sweep is measured
function sim(beatOf, tapped) {
  let g = S.base(), before = -20, lead = Math.random() * 5, at = 0, goal = null, i = 0, skipped = 0; const last = {}, off = [];
  for (let t = 0; i < S.DROPS && t < 1500; t += 0.05) {
    const beat = beatOf(t); at += 0.05 / beat; const drop = S.every(beat); goal ??= (Math.floor((at + lead / beat) / drop) + 1) * drop;
    const s = S.state((goal - at) * beat, lead, t - before); if (s === 'wait') continue;
    const mine = goal; goal += drop; if (s === 'late') { skipped++; continue; }
    const next = S.hit(g, i++); assert(!badGrid(next) && !tooSoon(t - before));
    next.forEach((r, y) => r.forEach((c, x) => { if (c !== g[y][x]) { assert.equal(c, g[y][x] + 1); const k = y + ',' + x; assert(!(t - last[k] < 60), 'a tile changed twice in a minute'); last[k] = t; } }));
    g = next; before = t; const o = tapped(t, (mine - at) * beat); off.push(o); lead = S.fix(lead, o + 0.2).lead;
  }
  assert.equal(i, S.DROPS); assert(g.flat().every(c => c === 69)); return { off, skipped };
}
for (let n = 0; n < 150; n++) { const b = 0.3 + Math.random() * 0.9; sim(() => b, () => Math.random() * 12 - 6); sim(t => (t < 60 ? 0.5 : 0.5 + (n / 150) * 0.45), () => Math.random() * 4 - 2); }
const { off } = sim(() => 0.5, (t, toDrop) => 3.4 - toDrop); // a board that takes 3.4 s to flip
console.log('seconds off the beat, tapping each time:', off.map(x => x.toFixed(1)).join(', ')); assert(Math.abs(off.at(-1)) < 0.1);
for (let bpm = 60; bpm <= 200; bpm++) { const s = S.every(60 / bpm) * 60 / bpm; assert(s >= 15.49 && s < 32); }
for (const bpm of [74, 98, 120, 128, 171]) { const k = S.tempo(Array.from({ length: 16 }, (_, i) => 100 + i * 60 / bpm + (Math.random() - 0.5) * 0.06)); assert(Math.abs(60 / k.beat - bpm) < bpm * 0.012 && Math.abs(k.zero - 100) < 0.05); }
assert(S.tempo([1, 2, 3]) === null && S.tempo([0, .5, 1, 1.5, 3, 3.1, 3.2, 3.3]) === null);
for (let p = 0.05; p < 2; p += 0.01) { const r = S.rateFor(p), per = p * r / S.BEAT; assert(r > 0.5 && r <= 1.03 && Math.abs(Math.log2(per) - Math.round(Math.log2(per))) < 1e-6 && S.every(S.BEAT / r) * S.BEAT / r >= 15.49); }
const t0 = Date.now(), pcm = S.track(), rms = (a, b) => Math.sqrt(pcm.slice(a * 22050, b * 22050).reduce((s, x) => s + x * x, 0) / ((b - a) * 22050));
console.log('track', S.LENGTH, 's, made in', Date.now() - t0, 'ms');
assert(pcm.every(Number.isFinite) && rms(48, 49) < rms(50, 51) * 0.6);
if (process.env.WAV) writeFileSync(process.env.WAV, Buffer.from(S.wav(pcm)));
assert(badGrid([[1]]) && badGrid(null) && tooSoon(3) && !tooSoon(null)); console.log('PASS');
