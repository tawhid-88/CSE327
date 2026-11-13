import { createContext, useContext, useEffect, useState } from 'react'
import { getCurrentUser, loginUser, logoutUser } from './authApi'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null) // the full user object, or null if not logged in
  const [checking, setChecking] = useState(true) // true until the first "who am I?" answer

  useEffect(() => {
    getCurrentUser().then((found) => {
      setUser(found)
      setChecking(false)
    })
  }, [])

  async function login(identifier, password) {
    setUser(await loginUser(identifier, password))
  }

  async function logout() {
    await logoutUser()
    setUser(null)
  }

  async function refreshUser() {
    setUser(await getCurrentUser())
  }

  return (
    <AuthContext.Provider
      value={{ user, setUser, checking, login, logout, refreshUser, isAdmin: user?.is_admin === true }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}