import "../styles/shell.css";

const NAV = ["AI Guidance", "Lost & Found", "PABX Directory", "Calendar & Events", "CGPA & Courses", "Faculty Office Hours"];

/** STANDALONE sidebar that mimics the portal. MERGE NOTE: replace with the team's shared layout. */
export default function AppShell({ children, onSignOut }) {
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand__logo" aria-hidden="true">🎓</div>
          <div className="brand__name">CampusConnect<span className="brand__sub">AI PORTAL</span></div>
        </div>
        <nav className="nav" aria-label="Portal sections">
          {NAV.map((item) => (
            <div key={item} className={`nav__item${item === "Calendar & Events" ? " nav__item--active" : " nav__item--disabled"}`} aria-current={item === "Calendar & Events" ? "page" : undefined}>
              {item}
            </div>
          ))}
        </nav>
        {onSignOut && <button type="button" className="link-btn" style={{ color: "#cfd5ea", marginTop: "auto", textAlign: "left" }} onClick={onSignOut}>Sign out</button>}
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
