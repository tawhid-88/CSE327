import React from 'react';
import { 
  GraduationCap, 
  Sparkles, 
  Search, 
  Phone, 
  Calendar, 
  BookOpen, 
  Users 
} from 'lucide-react';

export default function Sidebar({ activeNav = 'Lost & Found', setActiveNav }) {
  const navItems = [
    { name: 'AI Guidance', icon: Sparkles },
    { name: 'Lost & Found', icon: Search },
    { name: 'PABX Directory', icon: Phone },
    { name: 'Calendar & Events', icon: Calendar },
    { name: 'CGPA & Courses', icon: BookOpen },
    { name: 'Faculty Office Hours', icon: Users },
  ];

  return (
    <aside className="sidebar">
      {/* Brand / Logo */}
      <div className="brand-container">
        <div className="brand-logo-icon">
          <GraduationCap size={26} color="#ffffff" strokeWidth={2.2} />
        </div>
        <div className="brand-text">
          <h1 className="brand-title">CampusConnect</h1>
          <span className="brand-tag">AI PORTAL</span>
        </div>
      </div>

      {/* Navigation list */}
      <nav className="nav-menu">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = item.name === activeNav;
          return (
            <button
              key={item.name}
              className={`nav-item ${isActive ? 'active' : ''}`}
              onClick={() => setActiveNav && setActiveNav(item.name)}
            >
              <Icon size={19} className="nav-icon" />
              <span className="nav-label">{item.name}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom user badge */}
      <div className="sidebar-footer">
        <div className="user-avatar">TH</div>
        <div className="user-info">
          <div className="user-name">Tawhid Hasan</div>
          <div className="user-role">Student · CSE327</div>
        </div>
      </div>
    </aside>
  );
}
