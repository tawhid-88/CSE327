import React from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../accounts'
import { AppShell } from '../../shell'
import '../home.css'

export default function HomePage() {
  const { user } = useAuth()
  const displayName = user?.name || user?.username || 'Student'

  const features = [
    {
      title: 'AI Guidance',
      badge: 'Interactive AI',
      desc: 'Smart campus advising assistant with personalized memory, degree planning, and instant answers.',
      path: '/ai-guidance',
      icon: (
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/>
          <path d="M5 3v4"/>
          <path d="M19 17v4"/>
          <path d="M3 5h4"/>
          <path d="M17 19h4"/>
        </svg>
      ),
      accent: '#6366f1',
      bgGrad: 'linear-gradient(135deg, rgba(99, 102, 241, 0.1), rgba(168, 85, 247, 0.05))',
      actionText: 'Open Chat Assistant →',
    },
    {
      title: 'Lost & Found',
      badge: 'Computer Vision Match',
      desc: 'Report missing or found valuables. AI similarity matching & secret anti-fraud ownership challenge desk.',
      path: '/lost-found',
      icon: (
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="8"/>
          <path d="m21 21-4.3-4.3"/>
        </svg>
      ),
      accent: '#2563eb',
      bgGrad: 'linear-gradient(135deg, rgba(37, 99, 235, 0.1), rgba(6, 182, 212, 0.05))',
      actionText: 'Browse Recoveries →',
    },
    {
      title: 'Calendar & Events',
      badge: 'Academic Deadlines',
      desc: 'Synchronized university semester calendar, exam periods, and automated announcement extraction.',
      path: '/calendar',
      icon: (
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect width="18" height="18" x="3" y="4" rx="2" ry="2"/>
          <line x1="16" x2="16" y1="2" y2="6"/>
          <line x1="8" x2="8" y1="2" y2="6"/>
          <line x1="3" x2="21" y1="10" y2="10"/>
        </svg>
      ),
      accent: '#0d9488',
      bgGrad: 'linear-gradient(135deg, rgba(13, 148, 136, 0.1), rgba(16, 185, 129, 0.05))',
      actionText: 'View Schedule Grid →',
    },
  ]

  return (
    <AppShell>
      <div className="home-page">
        {/* Hero Section */}
        <div className="home-hero">
          <div className="home-hero-badge">CampusConnect Unified Portal</div>
          <h1 className="home-hero-title">
            Welcome back, <span className="home-hero-name">{displayName}</span>
          </h1>
          <p className="home-hero-sub">
            All your campus academic tools, AI advisement, and services gathered into one intelligent ecosystem.
          </p>
        </div>

        {/* Feature Cards Grid */}
        <div className="home-grid">
          {features.map((feat) => (
            <Link key={feat.path} to={feat.path} className="home-card" style={{ background: feat.bgGrad }}>
              <div className="home-card-header">
                <div className="home-card-icon" style={{ color: feat.accent, background: '#ffffff' }}>
                  {feat.icon}
                </div>
                <span className="home-card-badge" style={{ color: feat.accent, borderColor: feat.accent + '33' }}>
                  {feat.badge}
                </span>
              </div>
              <h2 className="home-card-title">{feat.title}</h2>
              <p className="home-card-desc">{feat.desc}</p>
              <div className="home-card-action" style={{ color: feat.accent }}>
                {feat.actionText}
              </div>
            </Link>
          ))}
        </div>

        {/* System Overview Footer Info */}
        <div className="home-footer-strip">
          <div className="home-status-item">
            <span className="home-status-dot online"></span>
            <span>AI Guidance Active</span>
          </div>
          <div className="home-status-divider">•</div>
          <div className="home-status-item">
            <span className="home-status-dot online"></span>
            <span>Lost & Found Verification Desk Ready</span>
          </div>
          <div className="home-status-divider">•</div>
          <div className="home-status-item">
            <span className="home-status-dot online"></span>
            <span>Academic Calendar Synced</span>
          </div>
        </div>
      </div>
    </AppShell>
  )
}