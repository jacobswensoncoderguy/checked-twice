// Text to Vestaboard character codes. Lowercase r o y g b v w k are colour tiles; "|" breaks lines.
const T = {" ":0,"!":37,"@":38,"#":39,"$":40,"(":41,")":42,"-":44,"+":46,"&":47,"=":48,";":49,":":50,"'":52,'"':53,"%":54,",":55,".":56,"/":59,"?":60,r:63,o:64,y:65,g:66,b:67,v:68,w:69,k:70,"0":36,"°":62};
for (let i = 0; i < 26; i++) T[String.fromCharCode(65 + i)] = i + 1;
for (let i = 1; i < 10; i++) T[String(i)] = 26 + i;
export function layout(text, rows, cols) {
  const lines = text.split("|").slice(0, rows);
  const grid = Array.from({ length: rows }, () => Array(cols).fill(0));
  const top = Math.floor((rows - lines.length) / 2);
  lines.forEach((l, i) => {
    const s = [...l].slice(0, cols), left = Math.floor((cols - s.length) / 2);
    s.forEach((c, j) => { grid[top + i][left + j] = T[c] ?? 0; });
  });
  return grid;
}
// The board size is read off whatever it is showing now.
export function findGrid(v) {
  if (typeof v === "string") { try { v = JSON.parse(v); } catch { return null; } }
  if (!v || typeof v !== "object") return null;
  if (Array.isArray(v) && Array.isArray(v[0]) && typeof v[0][0] === "number") return v;
  for (const x of Object.values(v)) { const g = findGrid(x); if (g) return g; }
  return null;
}
