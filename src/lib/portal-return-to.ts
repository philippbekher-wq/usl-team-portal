// Preserve an approvals deep link across the shared email-code login.
const KEY = 'approvals:returnTo'

export function rememberReturnTo(path: string) {
  try { sessionStorage.setItem(KEY, path) } catch { /* Private browser storage can be unavailable. */ }
}

export function peekReturnTo() {
  try {
    const path = sessionStorage.getItem(KEY)
    return path?.startsWith('/approvals') ? path : null
  } catch { return null }
}

export function clearReturnTo() {
  try { sessionStorage.removeItem(KEY) } catch { /* Not critical. */ }
}
