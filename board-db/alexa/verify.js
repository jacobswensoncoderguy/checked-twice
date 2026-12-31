// Proves a request came from Amazon's Alexa service: its certificate, its signature and its age.
// The alexa-verifier package can't run here, because Deno won't read a public key straight from a certificate.
import forge from "npm:node-forge@1.3.1";

const { pki, pem } = forge;
const kept = {};
const bytes = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));

async function certificate(address) {
  const u = new URL(address);
  if (u.protocol !== "https:" || u.hostname !== "s3.amazonaws.com" || u.port || !u.pathname.startsWith("/echo.api/")) throw new Error("certificate address");
  if (!kept[u.href]) {
    const r = await fetch(u.href, { redirect: "error", signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw new Error(`certificate download ${r.status}`);
    kept[u.href] = await r.text();
  }
  const cert = pki.certificateFromPem(kept[u.href]), now = new Date();
  if (now < cert.validity.notBefore || now > cert.validity.notAfter) { delete kept[u.href]; throw new Error("certificate dates"); }
  if (!cert.getExtension("subjectAltName")?.altNames.some((n) => n.value === "echo-api.amazon.com")) throw new Error("certificate name");
  return cert;
}

export async function verify(address, signature, body) {
  if (!address || !signature) throw new Error("not signed");
  const sent = Date.parse(JSON.parse(body).request?.timestamp);
  if (!(Math.abs(Date.now() - sent) <= 150_000)) throw new Error("time");
  const cert = await certificate(address);
  const spki = bytes(pem.decode(pki.publicKeyToPem(cert.publicKey))[0].body);
  const key = await crypto.subtle.importKey("spki", spki, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  if (!await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, bytes(atob(signature)), new TextEncoder().encode(body))) throw new Error("signature");
}
