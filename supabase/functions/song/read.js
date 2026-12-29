// Vestaboard character codes back to the app's text. "~" fills codes that do not exist.
const CODES = " ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890!@#$()~-~+&=;:~'\"%,.~~/?~♥roygbvwkw";
export const toText = (g) => g.map((r) => r.map((c) => (CODES[c] ?? " ").replace("~", " ")).join("")).join("|");
// The layout sits somewhere inside the reply, sometimes as a string.
export function findGrid(v) {
  if (typeof v === "string") { try { v = JSON.parse(v); } catch { return null; } }
  if (!v || typeof v !== "object") return null;
  if (Array.isArray(v) && Array.isArray(v[0]) && typeof v[0][0] === "number") return v;
  for (const x of Object.values(v)) { const g = findGrid(x); if (g) return g; }
  return null;
}
