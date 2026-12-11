"use client";

import { useEffect,useState } from "react";
import { useRouter } from "next/navigation";

export default function VerifyEmailPage() {
  const router=useRouter();
  const [message,setMessage]=useState("Verifying your email address…");
  const [error,setError]=useState(false);
  useEffect(()=>{
    const token=new URLSearchParams(window.location.search).get("token");
    if(!token){setMessage("This verification link is incomplete. Please request a new one.");setError(true);return;}
    const api=process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
    fetch(`${api}/api/v1/auth/verify-email`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token})})
      .then(async response=>{const result=await response.json();if(!response.ok)throw new Error(result.message??"This link is invalid or expired.");setMessage("Your email is verified. You can now sign in.");})
      .catch(reason=>{setMessage(reason instanceof Error?reason.message:"Verification failed.");setError(true);});
  },[]);
  return <main className="auth-page"><section className="auth-card">
    <a className="auth-brand" href="/"><span className="auth-brand-mark">t</span><span>taskora<span className="brand-dot">.</span></span></a>
    <p className="auth-eyebrow">EMAIL VERIFICATION</p><h1>{error?"Let's try that again.":"One last step."}</h1>
    <p className={error?"auth-error":"auth-success"} role="status">{message}</p>
    {!error&&<button className="auth-primary" style={{width:"100%",marginTop:18}} onClick={()=>router.replace("/login")}>Continue to sign in</button>}
    {error&&<p className="auth-foot"><a href="/register">Return to registration</a></p>}
  </section></main>;
}
