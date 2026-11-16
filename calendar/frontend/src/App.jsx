import { useState } from "react";
import "./styles/tokens.css";
import AppShell from "./shared/AppShell";
import DevLogin from "./shared/DevLogin";
import { clearToken, getToken } from "./shared/auth";
import CalendarPage from "./features/calendar/CalendarPage";

/**
 * STANDALONE host. MERGE NOTE: in the main project, only <CalendarPage /> moves over
 * (mount it at the "Calendar & Events" route inside the shared layout).
 */
export default function App() {
  const [signedIn, setSignedIn] = useState(() => !!getToken());
  if (!signedIn) return <DevLogin onSignedIn={() => setSignedIn(true)} />;
  return (
    <AppShell onSignOut={() => { clearToken(); setSignedIn(false); }}>
      <CalendarPage />
    </AppShell>
  );
}
