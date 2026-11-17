// Remembers an /approvals deep link (e.g. from a confirmation email) through the
// sign-in flow, without changing the login page or the auth module. Storage can
// be unavailable in private windows; the link is then simply forgotten.

const KEY = 'approvals:returnTo'

export function rememberReturnTo(path: string) {
  try {
    sessionStorage.setItem(KEY, path)
  } catch {
    // Not critical.
  }
}

export function peekReturnTo() {
  try {
    const path = sessionStorage.getItem(KEY)
    return path?.startsWith('/approvals') ? path : null
  } catch {
    return null
  }
}

export function clearReturnTo() {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // Not critical.
  }
}
