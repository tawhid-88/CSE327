import { useState } from "react";
import "../styles/shell.css";
import { setToken } from "./auth";

const BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000").replace(/\/$/, "");

/** STANDALONE-ONLY sign-in against the dev token endpoint. MERGE NOTE: delete; use the portal's login page. */
export default function DevLogin({ onSignedIn }) {
  const [username, setUsername] = useState("demo_student");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    setError("");
    try {
      const res = await fetch(`${BASE_URL}/api/auth/token/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error("Wrong username or password.");
      setToken(data.access);
      onSignedIn();
    } catch (err) {
      setError(err.message === "Failed to fetch" ? "Cannot reach the server." : err.message);
    }
  }

  return (
    <form className="login form" onSubmit={submit}>
      <h1>Sign in</h1>
      <p>Development login for the calendar module.</p>
      <label>Username<input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" /></label>
      <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></label>
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      <button type="submit" className="btn btn--primary">Sign in</button>
    </form>
  );
}
