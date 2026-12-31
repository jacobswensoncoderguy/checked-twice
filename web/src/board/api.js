/* Everything goes through one door, the edge function "board" (board-db/function). It answers {data} or {error}. */
const DOOR = 'https://buevzytfayuszmxedstv.supabase.co/functions/v1/board', KEY = 'board_in'
export const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch { return null } }
const ask = async body => {
  let r
  try { r = await (await fetch(DOOR, { method: 'POST', body: JSON.stringify(body) })).json() } catch { return { error: { message: 'No connection. Check your signal and try again.' } } }
  if (r.error?.code === 'door') store(KEY, '')
  return r
}
export const sb = window.__sb || {
  signedIn: () => !!store(KEY),
  signIn: async password => { const r = await ask({ password }); if (r.data) store(KEY, r.data); return r },
  rpc: (call, args) => ask({ call, args, token: store(KEY) }),
  song: p => ask({ song: p, token: store(KEY) }),
}
export async function api(action, p = {}) {
  const { data, error } = await sb.rpc('board', { p_do: action, p })
  if (error) throw error
  return data
}
export const why = e => e?.code === 'door' ? 'You are signed out. Open the app again to sign in.'
  : e?.message || 'Something went wrong. Try again.'
export const clock = d => new Date(d).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Boise' })
export const dayOf = d => new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/Boise' })
export const dayName = d => new Date(d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/Boise' })
