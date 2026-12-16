/* Sticker head (Jake, Dec 16): cut the person's face and hair out of the photo with MediaPipe's selfie segmenter (hair, face skin, body skin, clothes),
   keep face and hair around the biggest face, and give it a thick white die-cut edge on a clear background. null when no face is found. */
let SEG, ON = () => {}
/* first use downloads about 37 MB once (the model comes as base64 text, since Claude pages serve no .tflite files) (the browser keeps it); say how far along it is (reviewer, Dec 16) */
const get = async (u, n, tick) => { const r = await fetch(u); if (!r.ok || !r.body) throw new Error('fetch ' + r.status)
  const rd = r.body.getReader(), parts = []; let got = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; tick(got) } return new Blob(parts) }
/* reviewer, Dec 16: check first that this page can run it (a tiny WebAssembly module and WebGL2), so a Claude page that blocks WebAssembly downloads nothing;
   and a failure is remembered for the rest of the visit, so a second picture doesn't download it all again; a dropped connection (TypeError) is not, so the next picture tries again */
let NO = false
const can = async () => { try { await WebAssembly.instantiate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])); return !!document.createElement('canvas').getContext('webgl2') } catch (e) { return false } }
const load = async () => { if (NO) throw new Error('no cut-out on this page'); return SEG || (SEG = (async () => { if (!(await can())) throw new Error('no cut-out on this page'); const b = new URL('mp/', location.href).href, V = await import(/* @vite-ignore */ b + 'vision.js')
  const fs = await V.FilesetResolver.forVisionTasks(b.replace(/\/$/, '')), SZ = [14754812, 21829116], got = [0, 0], tick = k => n => { got[k] = n; ON(Math.min(.99, (got[0] + got[1]) / (SZ[0] + SZ[1]))) }
  const [wasm, model] = await Promise.all([get(fs.wasmBinaryPath, SZ[0], tick(0)), get(b + 'head.txt', SZ[1], tick(1))]); ON(1)
  const o = { baseOptions: { modelAssetBuffer: Uint8Array.from(atob(await model.text()), c => c.charCodeAt(0)) }, runningMode: 'IMAGE', outputCategoryMask: true, outputConfidenceMasks: false }, real = fs.wasmBinaryPath
  /* the downloaded copy, or the file itself (from the browser cache) where a page may not read blob: addresses */
  try { return await V.ImageSegmenter.createFromOptions({ ...fs, wasmBinaryPath: URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' })) }, o) } catch (e) { return V.ImageSegmenter.createFromOptions({ ...fs, wasmBinaryPath: real }, o) } })().catch(e => { SEG = null; NO = !(e instanceof TypeError); throw e })) }
export const ready = () => !!SEG
export const onLoad = f => { ON = f || (() => {}) }
export async function head(im, W = 160) {
  const s = Math.min(1, 512 / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.round(im.naturalWidth * s), h = Math.round(im.naturalHeight * s)
  const src = document.createElement('canvas'); src.width = w; src.height = h; src.getContext('2d').drawImage(im, 0, 0, w, h)
  const r = (await load()).segment(src), m = r.categoryMask.getAsUint8Array().slice(); r.close()
  /* the biggest patch of face skin is the face; keep hair and face (and hats or glasses) in a box around it */
  const seen = new Uint8Array(w * h); let best = null
  for (let i = 0; i < w * h; i++) if (m[i] === 3 && !seen[i]) { const q = [i]; seen[i] = 1; let n = 0, x0 = w, x1 = 0, y0 = h, y1 = 0
    while (q.length) { const j = q.pop(), x = j % w, y = (j - x) / w; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
      for (const k of [j - 1, j + 1, j - w, j + w]) if (k >= 0 && k < w * h && !seen[k] && m[k] === 3 && Math.abs((k % w) - x) <= 1) { seen[k] = 1; q.push(k) } }
    if (!best || n > best.n) best = { n, x0, x1, y0, y1 } }
  if (!best || best.n < w * h * .004) return null
  const fw = best.x1 - best.x0 + 1, fh = best.y1 - best.y0 + 1, bx0 = best.x0 - fw * .7, bx1 = best.x1 + fw * .7, by0 = best.y0 - fh * .9, by1 = best.y1 + fh * .06
  const a = new ImageData(w, h); let X0 = w, X1 = 0, Y0 = h, Y1 = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, c = m[i]; if ((c === 1 || c === 3 || c === 5) && x >= bx0 && x <= bx1 && y >= by0 && y <= by1) { a.data[i * 4 + 3] = 255; if (x < X0) X0 = x; if (x > X1) X1 = x; if (y < Y0) Y0 = y; if (y > Y1) Y1 = y } }
  const mk = document.createElement('canvas'); mk.width = w; mk.height = h; mk.getContext('2d').putImageData(a, 0, 0)
  /* the cut-out: photo through a slightly softened mask */
  const cut = document.createElement('canvas'); cut.width = w; cut.height = h; const cg = cut.getContext('2d'); cg.filter = 'blur(0.8px)'; cg.drawImage(mk, 0, 0); cg.filter = 'none'; cg.globalCompositeOperation = 'source-in'; cg.drawImage(src, 0, 0)
  /* white edge: the silhouette stamped in a ring around itself, then a faint grey line */
  const E = 7, side = Math.max(X1 - X0, Y1 - Y0) + 1, k = (W - 2 * E - 4) / side, ox = (W - (X1 - X0 + 1) * k) / 2 - X0 * k, oy = (W - (Y1 - Y0 + 1) * k) / 2 - Y0 * k
  const out = document.createElement('canvas'); out.width = out.height = W; const g = out.getContext('2d')
  const sil = (col, rad) => { const t = document.createElement('canvas'); t.width = t.height = W; const tg = t.getContext('2d'); tg.drawImage(mk, ox, oy, w * k, h * k); tg.globalCompositeOperation = 'source-in'; tg.fillStyle = col; tg.fillRect(0, 0, W, W)
    for (let i = 0; i < 24; i++) { const t2 = i / 24 * Math.PI * 2; g.drawImage(t, Math.cos(t2) * rad, Math.sin(t2) * rad) } g.drawImage(t, 0, 0) }
  sil('rgba(0,0,0,.28)', E + 1.2); sil('#fff', E)
  g.drawImage(cut, ox, oy, w * k, h * k)
  return out
}
