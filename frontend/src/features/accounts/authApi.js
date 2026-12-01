const ACCOUNTS = '/api/accounts'

export async function getCurrentUser() {
  try {
    const res = await fetch(`${ACCOUNTS}/me/`)
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

export async function loginUser(identifier, password) {
  let res
  try {
    res = await fetch(`${ACCOUNTS}/login/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: identifier, password }),
    })
  } catch {
    throw new Error('Could not connect to the backend. Start Django and try again.')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const fallback = res.status >= 500
      ? 'The backend is unavailable. Check that Django is running and try again.'
      : 'Wrong username/email or password.'
    throw new Error(data.error || fallback)
  }
  return data
}

export async function logoutUser() {
  await fetch(`${ACCOUNTS}/logout/`, { method: 'POST' })
}

async function accountsPost(path, body) {
  const res = await fetch(`${ACCOUNTS}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.')
  return data
}

// One Google call for login and signup: answers { status: 'logged_in', user } or { status: 'setup_needed', ... }
export function googleAuth(credential, purpose) {
  return accountsPost('google/', { credential, purpose })
}

export function setNewPassword(password, confirmPassword) {
  return accountsPost('set-new-password/', { password, confirm_password: confirmPassword })
}

export async function signupGoogleConfig() {
  try {
    const res = await fetch(`${ACCOUNTS}/signup/google-config/`)
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

export async function signupState() {
  try {
    const res = await fetch(`${ACCOUNTS}/signup/state/`)
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

// details = { name, username, password, confirm_password }
export function signupComplete(details) {
  return accountsPost('signup/complete/', details)
}

// Asks the server if a username is free while the student types.
// Returns { available, reason } or null when the check could not be done.
export async function checkUsername(username, signal) {
  try {
    const res = await fetch(`${ACCOUNTS}/signup/username-check/?username=${encodeURIComponent(username)}`, { signal })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

export async function checkUsernameRequest(username, signal) {
  try {
    const res = await fetch(`${ACCOUNTS}/username-request/?username=${encodeURIComponent(username)}`, { signal })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

export function sendUsernameRequest(username) {
  return accountsPost('username-request/', { username })
}

export async function uploadProfilePicture(blob) {
  const form = new FormData()
  form.append('picture', blob, 'picture.jpg')
  const res = await fetch(`${ACCOUNTS}/picture/`, { method: 'POST', body: form })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.')
  return data
}

export async function removeProfilePicture() {
  const res = await fetch(`${ACCOUNTS}/picture/`, { method: 'DELETE' })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.')
  return data
}