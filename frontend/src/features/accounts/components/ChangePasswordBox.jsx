import { useEffect, useState } from 'react'
import { useAuth } from '../AuthContext'
import { googleAuth, signupGoogleConfig } from '../authApi'
import GoogleSignInButton from './GoogleSignInButton'
import '../auth.css'

// Shown on the profile page: verify the university account with Google, then set a new password.
export default function ChangePasswordBox() {
  const { setUser } = useAuth()
  const [open, setOpen] = useState(false)
  const [googleConfig, setGoogleConfig] = useState(undefined) // undefined = loading, null = not available
  const [error, setError] = useState('')

  useEffect(() => {
    if (open && googleConfig === undefined) signupGoogleConfig().then(setGoogleConfig)
  }, [open, googleConfig])

  async function handleChangePasswordGoogle(credential) {
    setError('')
    try {
      const data = await googleAuth(credential, 'change_password')
      setUser(data.user) // the guard then opens the "Set a new password" page
    } catch (err) {
      setError(err.message)
    }
  }

  function handleChangePasswordCancel() {
    setOpen(false)
    setError('')
  }

  if (!open) {
    return (
      <div className="auth-changepw">
        <button type="button" className="auth-changepw-open" onClick={() => setOpen(true)}>
          Change password
        </button>
      </div>
    )
  }

  return (
    <div className="auth-changepw">
      <p className="auth-note">
        To change your password, first verify your university account with Google. Then you can
        choose a new password.
      </p>

      {googleConfig === undefined ? null : googleConfig?.client_id ? (
        <GoogleSignInButton
          clientId={googleConfig.client_id}
          onCredential={handleChangePasswordGoogle}
          onError={setError}
        />
      ) : (
        <div className="auth-error">Google sign-in is turned off right now.</div>
      )}

      {error && <div className="auth-error">{error}</div>}

      <button type="button" className="auth-link-button" onClick={handleChangePasswordCancel}>
        Cancel
      </button>
    </div>
  )
}