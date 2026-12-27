// Browser storage can be blocked (private mode, sandboxed previews).
export const read = (k: string): string | null => { try { return localStorage.getItem(k) } catch { return null } }
export const write = (k: string, v: string | null) => {
  try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch { /* keep working without it */ }
}
