// The list of apps shown in the global bar.
// An app that is not connected yet sends the student to Home (App.jsx has a catch-all route).
// To connect an app: add its route in App.jsx, and make "path" here the SAME address.
// "icon" must match a name in components/ShellIcon.jsx.
export const SHELL_APPS = [
  { name: 'Community', path: '/', icon: 'users' },
  { name: 'AI Guidance', path: '/ai-guidance', icon: 'sparkles' },
  { name: 'Lost & Found', path: '/lost-found', icon: 'search' },
  { name: 'PABX Directory', path: '/pabx', icon: 'phone' },
  { name: 'Calendar & Events', path: '/calendar', icon: 'calendar' },
  { name: 'CGPA & Courses', path: '/cgpa', icon: 'chart' },
  { name: 'Faculty Office Hours', path: '/faculty-hours', icon: 'users' },
  { name: 'Cover Page', path: '/cover-page', icon: 'shield' },
]