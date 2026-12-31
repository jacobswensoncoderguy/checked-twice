// Text to Vestaboard character codes. Lowercase r o y g b v w k are colour tiles; "|" breaks lines.
const T = {" ":0,"!":37,"@":38,"#":39,"$":40,"(":41,")":42,"-":44,"+":46,"&":47,"=":48,";":49,":":50,"'":52,'"':53,"%":54,",":55,".":56,"/":59,"?":60,r:63,o:64,y:65,g:66,b:67,v:68,w:69,k:70,"0":36,"♥":62};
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
// Codes back to the app's text. "~" fills codes that do not exist.
const CODES = " ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890!@#$()~-~+&=;:~'\"%,.~~/?~♥roygbvwkw";
export const toText = (g) => g.map((r) => r.map((c) => (CODES[c] ?? " ").replace("~", " ")).join("")).join("|");
export const badGrid = (g) => !(Array.isArray(g) && g.length === 6 && g.every((r) => Array.isArray(r) && r.length === 22 && r.every((c) => Number.isInteger(c) && c >= 0 && c <= 71)));
// Vestaboard may drop messages less than 15 seconds apart. The app leaves at least 15.2; a second here covers the trip.
export const tooSoon = (ago) => ago != null && ago < 14;
// Fingerprints for the door: of a password, and of a sign-in under that password.
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const bytes = (s) => new TextEncoder().encode(s);
export const print = async (s) => hex(await crypto.subtle.digest("SHA-256", bytes(s)));
export const mark = async (password, token) => hex(await crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", bytes(password), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), bytes(token)));
export const newToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
