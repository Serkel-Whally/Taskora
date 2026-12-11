"use client";

import { type FormEvent, useState } from "react";
import "./login.css";
import { useRouter } from "next/navigation";

export default function AdminLogin() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
      const response = await fetch(`${api}/api/v1/auth/admin/login`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "Unable to sign in.");
      router.replace("/");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to sign in.");
    } finally { setBusy(false); }
  }
  return <main className="login-screen"><section className="login-card">
    <a className="login-brand" href="/"><span className="login-mark">t</span><span>taskora<span>.</span><small>CONTROL ROOM</small></span></a>
    <p className="login-eyebrow">ADMINISTRATOR ACCESS</p><h1>Welcome back.</h1><p className="login-copy">Sign in with your authorised Taskora administrator account.</p>
    <form onSubmit={submit}>
      <label>Email address<input type="email" autoComplete="username" value={email} onChange={event=>setEmail(event.target.value)} required /></label>
      <label>Password<input type="password" autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)} required /></label>
      {error && <p className="login-error" role="alert">{error}</p>}
      <button disabled={busy}>{busy ? "Signing in…" : "Sign in securely"}</button>
    </form>
    <p className="login-foot">Access is restricted to approved Taskora administrators.</p>
  </section></main>;
}
