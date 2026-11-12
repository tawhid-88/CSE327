import '../auth.css'

export default function AuthLayout({
  children,
  headline = 'One portal for everything on campus.',
  text = 'Everything student life needs, waiting right where you left it.',
}) {
  return (
    <div className="auth-page">
      <aside className="auth-panel">
        <div className="auth-brand">
          <div className="auth-logo">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" />
              <path d="M22 10v6" />
              <path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
            </svg>
          </div>
          <div>
            <div className="auth-brand-name">CampusConnect</div>
            <div className="auth-brand-sub">AI PORTAL</div>
          </div>
        </div>

        <div className="auth-pitch">
          <div className="auth-gold-line" />
          <h1 className="auth-headline">{headline}</h1>
          <p className="auth-pitch-text">{text}</p>
        </div>
      </aside>

      <main className="auth-form-side">
        <div className="auth-form-box">{children}</div>
      </main>
    </div>
  )
}