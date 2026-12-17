"use client";

import { type FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response=await fetch("/api/v1/auth/login",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password})});
      const result=await response.json();
      if(!response.ok) throw new Error(result.message ?? "Unable to sign in.");
      const sessionResponse=await fetch("/api/v1/auth/me",{method:"GET",credentials:"include",cache:"no-store"});
      if(!sessionResponse.ok) throw new Error("Your login was accepted, but your session could not be confirmed. Please try again.");
      const next = new URLSearchParams(window.location.search).get("next");
      const destination = next && next.startsWith("/") && !next.startsWith("//") ? next : "/my-tasks";
      router.replace(destination);
      router.refresh();
    } catch(reason) { setError(reason instanceof Error?reason.message:"Unable to sign in."); }
    finally { setBusy(false); }
  }
  return <main className="auth-page"><section className="auth-card">
    <a className="auth-brand" href="/"><span className="auth-brand-mark">t</span><span>taskora<span className="brand-dot">.</span></span></a>
    <p className="auth-eyebrow">YOUR TASKORA ACCOUNT</p><h1>Welcome back.</h1><p className="auth-copy">Sign in to find tasks, track your submissions and manage your rewards.</p>
    <form className="auth-form" onSubmit={submit}>
      <label>Email address<input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required /></label>
      <label>Password<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required /></label>
      {error&&<p className="auth-error" role="alert">{error}</p>}
      <button disabled={busy}>{busy?"Signing in…":"Sign in"}</button>
    </form>
    <p className="auth-foot">New to Taskora? <a href="/register">Create a free account</a></p>
  </section></main>;
}
