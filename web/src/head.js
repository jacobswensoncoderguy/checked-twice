/* Sticker head (Jake, Dec 16): cut the person's face and hair out of the photo with MediaPipe's selfie segmenter (hair, face skin, body skin, clothes),
   keep face and hair joined to one face (the one picked when there are several), and give it a thick white die-cut edge on a clear background. null when no face is found. */
let BASE, SEG, FD, ON = () => {}
/* first use downloads about 37 MB once (the models come as base64 text, since Claude pages serve no .tflite files) (the browser keeps it); say how far along it is (reviewer, Dec 16) */
const get = async (u, n, tick) => { const r = await fetch(u); if (!r.ok || !r.body) throw new Error('fetch ' + r.status)
  const rd = r.body.getReader(), parts = []; let got = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; tick(got) } return new Blob(parts) }
const bytes = async b => Uint8Array.from(atob(await b.text()), c => c.charCodeAt(0))
/* reviewer, Dec 16: check first that this page can run it (a tiny WebAssembly module), so a Claude page that blocks WebAssembly downloads nothing;
   and a failure is remembered for the rest of the visit, so a second picture doesn't download it all again; a dropped connection (TypeError) is not, so the next picture tries again.
   MediaPipe needs WebGL even on its CPU setting (reviewer, Dec 16), so with no WebGL at all nothing downloads and the round sticker is used;
   the cut-out needs WebGL2, so with only WebGL1 the faces are still found but the cut-out's model is not downloaded */
let NO = false
const can = async () => { try { const c = document.createElement('canvas'); if (!c.getContext('webgl2') && !c.getContext('webgl')) return false; await WebAssembly.instantiate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])); return true } catch (e) { return false } }
const load = async () => { if (NO) throw new Error('no cut-out on this page'); return BASE || (BASE = (async () => { if (!(await can())) throw new Error('no cut-out on this page')
  const gl = !!document.createElement('canvas').getContext('webgl2'), b = new URL('mp/', location.href).href, V = await import(/* @vite-ignore */ b + 'vision.js')
  const fs = await V.FilesetResolver.forVisionTasks(b.replace(/\/$/, '')), SZ = [14754812, 306328, gl ? 21829116 : 0], got = [0, 0, 0], tick = k => n => { got[k] = n; ON(Math.min(.99, (got[0] + got[1] + got[2]) / (SZ[0] + SZ[1] + SZ[2]))) }
  const [wasm, face, head] = await Promise.all([get(fs.wasmBinaryPath, SZ[0], tick(0)), get(b + 'face.txt', SZ[1], tick(1)), gl ? get(b + 'head.txt', SZ[2], tick(2)) : null]); ON(1)
  /* the downloaded copy, or the file itself (from the browser cache) where a page may not read blob: addresses */
  const blob = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' })), mk = async (C, o) => { try { return await C.createFromOptions({ ...fs, wasmBinaryPath: blob }, o) } catch (e) { return C.createFromOptions({ ...fs, wasmBinaryPath: fs.wasmBinaryPath }, o) } }
  return { V, mk, face: await bytes(face), head: head && await bytes(head) } })().catch(e => { BASE = null; NO = !(e instanceof TypeError); throw e })) }
/* Google's face finder (BlazeFace), on the CPU setting: it needs only WebGL1, where the cut-out needs WebGL2 */
const finder = async () => FD || (FD = load().then(B => B.mk(B.V.FaceDetector, { baseOptions: { modelAssetBuffer: B.face, delegate: 'CPU' }, runningMode: 'IMAGE', minDetectionConfidence: .5 })).catch(e => { FD = null; throw e }))
const segmenter = async () => SEG || (SEG = load().then(B => { if (!B.head) throw new Error('no WebGL2'); return B.mk(B.V.ImageSegmenter, { baseOptions: { modelAssetBuffer: B.head }, runningMode: 'IMAGE', outputCategoryMask: true, outputConfidenceMasks: false }) }).catch(e => { SEG = null; throw e }))
export const ready = () => !!BASE
export const onLoad = f => { ON = f || (() => {}) }
/* every face in the photo (Jake, Dec 16: a photo with more than one face asks which one): the face finder looks at the whole photo and at overlapping parts of it,
   in smaller and smaller parts (the finder sees faces best at about a quarter of what it looks at), so small faces in a wide shot of people standing are found too (Jake's store photo of three people found none); faces only a third the width of the biggest are left out */
async function find(im) {
  const fd = await finder(), Z = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), iw = Math.round(im.naturalWidth * Z), ih = Math.round(im.naturalHeight * Z), out = []
  const pic = document.createElement('canvas'); pic.width = iw; pic.height = ih; pic.getContext('2d').drawImage(im, 0, 0, iw, ih)
  const run = (sx, sy, sw, sh) => { const s = Math.min(1, 256 / Math.max(sw, sh)), c = document.createElement('canvas'); c.width = Math.round(sw * s); c.height = Math.round(sh * s); c.getContext('2d').drawImage(pic, sx, sy, sw, sh, 0, 0, c.width, c.height)
    for (const d of fd.detect(c).detections) { const b = d.boundingBox; out.push({ x: (sx + b.originX / s) / Z, y: (sy + b.originY / s) / Z, w: b.width / s / Z, h: b.height / s / Z, sc: d.categories?.[0]?.score ?? 1 }) } }
  run(0, 0, iw, ih)
  for (const n of [2, 3, 4, 6, 8]) { const tw = Math.min(iw, iw / n * 1.5), th = Math.min(ih, ih / n * 1.5)
    for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) run(q * (iw - tw) / (n - 1), r * (ih - th) / (n - 1), tw, th) }
  const keep = [], over = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) / Math.min(a.w * a.h, b.w * b.h)
  for (const f of out.filter(f => f.sc >= .7).sort((a, b) => b.sc - a.sc)) if (!keep.some(k => over(k, f) > .3)) keep.push(f)
  const big = Math.max(0, ...keep.map(f => f.w)); return keep.filter(f => f.w >= big / 3).sort((a, b) => a.x - b.x)
}
export async function heads(im) {
  const F = await find(im), iw = im.naturalWidth, ih = im.naturalHeight
  const thumb = f => { const z = Math.max(f.w, f.h) * 1.8, t = document.createElement('canvas'); t.width = t.height = 96; const k = 96 / z
    t.getContext('2d').drawImage(im, -(f.x + f.w / 2 - z / 2) * k, -(f.y + f.h * .45 - z / 2) * k, iw * k, ih * k); return t.toDataURL('image/jpeg', .8) }
  /* the face's box, for the round sticker where the cut-out can't run: the head fills the circle */
  const box = fi => F[fi] ? (({ x, y, w, h }) => ({ x, y, w, h }))(F[fi]) : null
  /* cut(i, W) cuts out only that person (hair, face and hats joined to that face, never a neighbor's) and scales them to fill the sticker; null where the cut-out can't run.
     It looks at the part of the photo around that face (or the whole photo when no face was found), so a small face is cut out as cleanly as a selfie */
  const cut = async (fi, W = 160) => { let seg; try { seg = await segmenter() } catch (e) { console.warn('sticker head: no cut-out:', e); return null }
    const f = F[fi], z = f ? Math.max(f.w, f.h) * 3.4 : Math.max(iw, ih), w = f ? 512 : Math.round(iw * Math.min(1, 512 / z)), h = f ? 512 : Math.round(ih * Math.min(1, 512 / z)), K = f ? 512 / z : w / iw
    const OX = f ? z / 2 - (f.x + f.w / 2) : 0, OY = f ? z * .55 - (f.y + f.h / 2) : 0
    const src = document.createElement('canvas'); src.width = w; src.height = h; src.getContext('2d').drawImage(im, OX * K, OY * K, iw * K, ih * K)
    const r = seg.segment(src), m = r.categoryMask.getAsUint8Array().slice(); r.close()
  const N = w * h, near = j => { const x = j % w, o = []; for (let dy = -w; dy <= w; dy += w) for (let dx = -1; dx <= 1; dx++) { const k = j + dy + dx; if ((dx || dy) && k >= 0 && k < N && Math.abs((k % w) - x) <= 1) o.push(k) } return o }
  /* patches of face skin: the one at the found face (or the biggest) is this person, the others only mark where someone else is */
  const seen = new Uint8Array(N), all = []
  for (let i = 0; i < N; i++) if (m[i] === 3 && !seen[i]) { const q = [i]; seen[i] = 1; const f = { i, n: 0, x0: w, x1: 0, y0: h, y1: 0 }
    while (q.length) { const j = q.pop(), x = j % w, y = (j - x) / w; f.n++; if (x < f.x0) f.x0 = x; if (x > f.x1) f.x1 = x; if (y < f.y0) f.y0 = y; if (y > f.y1) f.y1 = y
      for (const k of near(j)) if (!seen[k] && m[k] === 3) { seen[k] = 1; q.push(k) } }
    if (f.n >= N * .0008) all.push(f) }
    const cx = w / 2, cy = h * .55, d = p => Math.hypot((p.x0 + p.x1) / 2 - cx, (p.y0 + p.y1) / 2 - cy)
    const fc = f ? all.filter(p => p.n >= N * .004).sort((a, b) => d(a) - d(b))[0] : all.sort((a, b) => b.n - a.n).find(p => p.n >= N * .004); if (!fc) return null
    const fw = fc.x1 - fc.x0 + 1, fh = fc.y1 - fc.y0 + 1; let bx0 = fc.x0 - fw * .7, bx1 = fc.x1 + fw * .7; const by0 = fc.y0 - fh * .9, by1 = fc.y1 + fh * .06
    /* stop halfway to anyone beside them */
    for (const o of all) if (o !== fc && o.y1 > by0 && o.y0 < by1) { if (o.x1 < fc.x0) bx0 = Math.max(bx0, (o.x1 + fc.x0) / 2); else if (o.x0 > fc.x1) bx1 = Math.min(bx1, (fc.x1 + o.x0) / 2) }
    /* keep hair, face skin and hats joined to this face inside that box */
    const keep = new Uint8Array(N), ok = j => { const c = m[j], x = j % w, y = (j - x) / w; return (c === 1 || c === 3 || c === 5) && x >= bx0 && x <= bx1 && y >= by0 && y <= by1 }, q = [fc.i]; keep[fc.i] = 1
    while (q.length) { const j = q.pop(); for (const k of near(j)) if (!keep[k] && ok(k)) { keep[k] = 1; q.push(k) } }
    const a = new ImageData(w, h); let X0 = w, X1 = 0, Y0 = h, Y1 = 0
    for (let i = 0; i < N; i++) if (keep[i]) { const x = i % w, y = (i - x) / w; a.data[i * 4 + 3] = 255; if (x < X0) X0 = x; if (x > X1) X1 = x; if (y < Y0) Y0 = y; if (y > Y1) Y1 = y }
    const mk = document.createElement('canvas'); mk.width = w; mk.height = h; mk.getContext('2d').putImageData(a, 0, 0)
    /* the cut-out: photo through a slightly softened mask */
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const cg = cv.getContext('2d'); cg.filter = 'blur(0.8px)'; cg.drawImage(mk, 0, 0); cg.filter = 'none'; cg.globalCompositeOperation = 'source-in'; cg.drawImage(src, 0, 0)
    /* white edge: the silhouette stamped in a ring around itself, then a faint grey line; the head fills the sticker */
    const E = 7, side = Math.max(X1 - X0, Y1 - Y0) + 1, k = (W - 2 * E - 4) / side, ox = (W - (X1 - X0 + 1) * k) / 2 - X0 * k, oy = (W - (Y1 - Y0 + 1) * k) / 2 - Y0 * k
    const out = document.createElement('canvas'); out.width = out.height = W; const g = out.getContext('2d')
    const sil = (col, rad) => { const t = document.createElement('canvas'); t.width = t.height = W; const tg = t.getContext('2d'); tg.drawImage(mk, ox, oy, w * k, h * k); tg.globalCompositeOperation = 'source-in'; tg.fillStyle = col; tg.fillRect(0, 0, W, W)
      for (let i = 0; i < 24; i++) { const t2 = i / 24 * Math.PI * 2; g.drawImage(t, Math.cos(t2) * rad, Math.sin(t2) * rad) } g.drawImage(t, 0, 0) }
    sil('rgba(0,0,0,.28)', E + 1.2); sil('#fff', E)
    g.drawImage(cv, ox, oy, w * k, h * k)
    return out }
  return { faces: F.map(thumb), box, cut }
}
