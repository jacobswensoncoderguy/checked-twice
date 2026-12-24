/* The access key, the messages and the schedule live in the database. public.board() answers only the app admin. */
export const sb = window.__sb || window.supabase.createClient('https://jqnjkipqkijndesrhnxe.supabase.co', 'sb_publishable_okQLpELx9FL4XGLVeP31PA_g--76o6H', { auth: { persistSession: true, autoRefreshToken: true, flowType: 'pkce' } })
export async function api(action, p = {}) {
  const { data, error } = await sb.rpc('board', { p_do: action, p })
  if (error) throw error
  return data
}
export const why = e => e?.code === '42501' ? 'This page is only for the app owner.'
  : /fetch|network|load failed/i.test(e?.message || '') ? 'No connection. Check your signal and try again.'
  : e?.message || 'Something went wrong. Try again.'
export const clock = d => new Date(d).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Boise' })
export const dayOf = d => new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/Boise' })
export const dayName = d => new Date(d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/Boise' })
export const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch { return null } }
