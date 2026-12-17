"use client";

import { type FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export default function RegisterPage() {
  const router=useRouter();
  const [fullName,setFullName]=useState("");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [token,setToken]=useState("");
  const [busy,setBusy]=useState(false);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError("");setMessage("");setToken("");
    try {
      const response=await fetch("/api/v1/auth/register",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({fullName,email,password})});
      const result=await response.json();
      if(!response.ok) throw new Error(result.message ?? "Unable to create your account.");
      if(result.sessionCreated){
        const sessionResponse=await fetch("/api/v1/auth/me",{method:"GET",credentials:"include",cache:"no-store"});
        if(!sessionResponse.ok) throw new Error("Your account was created, but we couldn't confirm your sign-in session. Please sign in.");
        router.replace("/my-tasks");
        router.refresh();
        return;
      }
      setMessage(result.message ?? "Account created. Please sign in.");
      if(result.developmentVerificationToken) setToken(result.developmentVerificationToken);
    } catch(reason) { setError(reason instanceof Error?reason.message:"Unable to create your account."); }
    finally { setBusy(false); }
  }
  return <main className="auth-page"><section className="auth-card">
    <a className="auth-brand" href="/"><span className="auth-brand-mark">t</span><span>taskora<span className="brand-dot">.</span></span></a>
    <p className="auth-eyebrow">START WITH TASKORA</p><h1>Create your account.</h1><p className="auth-copy">Registration is free. You never need to deposit money or pay to unlock tasks.</p>
    <form className="auth-form" onSubmit={submit}>
      <label>Full name<input autoComplete="name" value={fullName} onChange={e=>setFullName(e.target.value)} minLength={2} maxLength={100} required /></label>
      <label>Email address<input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required /></label>
      <label>Password<input type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} minLength={12} maxLength={128} required /><small>Use at least 12 characters.</small></label>
      {error&&<p className="auth-error" role="alert">{error}</p>}
      {message&&<p className="auth-success" role="status">{message} <a href="/login">Sign in here</a>.</p>}
      {token&&<><p className="auth-token">Local development verification token: {token}</p><a className="auth-primary" href={`/verify-email?token=${encodeURIComponent(token)}`}>Verify email address</a></>}
      {!message&&<button disabled={busy}>{busy?"Creating account…":"Create free account"}</button>}
    </form>
    <p className="auth-foot">Already have an account? <a href="/login">Sign in</a></p>
  </section></main>;
}
