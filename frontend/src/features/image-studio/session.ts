// This is a local ownership check; the server still authenticates the JWT signature.
export function matchesImageStudioUser(userID: number, token?: string | null): boolean {
  try {
    token = token === undefined ? localStorage.getItem('auth_token') : token
    if (!token || token.split('.').length !== 3) return false
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const claims = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '=')))
    const storedUser = JSON.parse(localStorage.getItem('auth_user') || 'null')
    return storedUser?.id === userID && claims?.user_id === userID
  } catch { return false }
}
