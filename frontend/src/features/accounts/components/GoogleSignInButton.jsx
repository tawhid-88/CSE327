import { useEffect, useRef } from 'react'

const GOOGLE_SCRIPT = 'https://accounts.google.com/gsi/client'

// Loads Google's sign-in script once, only on the page that needs it.
function loadGoogleScript() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) {
      resolve()
      return
    }
    let script = document.querySelector(`script[src="${GOOGLE_SCRIPT}"]`)
    if (!script) {
      script = document.createElement('script')
      script.src = GOOGLE_SCRIPT
      script.async = true
      document.head.appendChild(script)
    }
    script.addEventListener('load', () => resolve())
    script.addEventListener('error', () => reject(new Error('Could not load Google sign-in.')))
  })
}

export default function GoogleSignInButton({ clientId, onCredential, onError, text = 'continue_with' }) {
  const boxRef = useRef(null)
  const credentialRef = useRef(onCredential)

  useEffect(() => {
    credentialRef.current = onCredential
  })

  useEffect(() => {
    let cancelled = false
    loadGoogleScript()
      .then(() => {
        if (cancelled || !boxRef.current) return
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => credentialRef.current(response.credential),
        })
        window.google.accounts.id.renderButton(boxRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text,
          shape: 'rectangular',
          locale: 'en',
          width: 380,
        })
      })
      .catch((err) => onError(err.message))
    return () => {
      cancelled = true
    }
  }, [clientId]) // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={boxRef} className="auth-google-box" />
}