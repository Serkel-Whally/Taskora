"use client";

import { useEffect, useState } from "react";

type MyTask = {
  id: string;
  task: { id: string; title: string; summary: string; instructions: string; rewardPesewas: number; estimatedMinutes: number; category: { name: string }; endsAt: string | null };
  submission: { id: string; status: string; submittedAt: string | null; reviewedAt: string | null; rejectionReason: string | null } | null;
};

const api = "";
const money = (pesewas: number) => new Intl.NumberFormat("en-GH", { style: "currency", currency: "GHS" }).format(pesewas / 100);

export default function MyTasksPage() {
  const [items, setItems] = useState<MyTask[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true); setError("");
    try {
      const response = await fetch(`${api}/api/v1/my/tasks`, { credentials: "include" });
      if (response.status === 401) { window.location.href = "/login?next=%2Fmy-tasks"; return; }
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "Could not load your tasks.");
      setItems(result.tasks ?? []);
    } catch (err) { setError(err instanceof Error ? err.message : "Something went wrong."); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  async function submit(participationId: string) {
    const answer = (answers[participationId] ?? "").trim();
    if (!answer) { setNotice("Please enter your completed work before submitting."); return; }
    setBusy(participationId); setNotice("");
    try {
      const response = await fetch(`${api}/api/v1/participations/${participationId}/submit`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: { response: answer } }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "Submission failed.");
      setNotice("Your work has been submitted for review.");
      await load();
    } catch (err) { setNotice(err instanceof Error ? err.message : "Submission failed."); }
    finally { setBusy(null); }
  }

  return <main style={{ minHeight: "100vh", background: "#f7f8f5", color: "#202a24", padding: "32px 20px 64px", fontFamily: "Arial, sans-serif" }}>
    <div style={{ maxWidth: 900, margin: "0 auto" }}>
      <nav aria-label="Account navigation" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}><a href="/" style={{ color: "#46634f", textDecoration: "none", fontWeight: 700 }}>← Taskora home</a><div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}><a href="/my-tasks" aria-current="page" style={{ color: "#20372a", fontWeight: 700, textDecoration: "none" }}>My tasks</a><a href="/wallet" style={{ color: "#46634f", textDecoration: "none" }}>Wallet</a></div></nav>
      <header style={{ margin: "34px 0 28px" }}>
        <p style={{ color: "#718071", fontSize: 12, fontWeight: 700, letterSpacing: 2 }}>PARTICIPANT WORKSPACE</p>
        <h1 style={{ fontSize: "clamp(30px,5vw,42px)", margin: "8px 0" }}>My tasks</h1>
        <p style={{ color: "#6b756d" }}>Complete your claimed tasks and follow each submission through review.</p>
      </header>
      {notice && <div role="status" style={{ padding: 14, borderRadius: 12, background: "#eaf2e9", marginBottom: 18 }}>{notice}</div>}
      {loading && <p>Loading your tasks…</p>}
      {error && <div role="alert" style={{ padding: 18, background: "#fff0ed", borderRadius: 14 }}>{error} <button onClick={() => void load()}>Try again</button></div>}
      {!loading && !error && items.length === 0 && <section style={{ background: "white", borderRadius: 18, padding: 28, textAlign: "center" }}><h2>No tasks claimed yet</h2><p style={{ color: "#718071" }}>Explore available opportunities and claim a task to get started.</p><a href="/#explore" style={{ display: "inline-block", background: "#202a24", color: "white", padding: "12px 18px", borderRadius: 10, textDecoration: "none" }}>Explore tasks</a></section>}
      <div style={{ display: "grid", gap: 16 }}>
        {items.map(item => {
          const status = item.submission?.status ?? "IN_PROGRESS";
          const editable = status === "IN_PROGRESS";
          return <article key={item.id} style={{ background: "white", border: "1px solid #e8ece6", borderRadius: 18, padding: 22 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
              <div><p style={{ color: "#718071", fontSize: 12, margin: "0 0 8px" }}>{item.task.category.name} · {item.task.estimatedMinutes} min</p><h2 style={{ margin: "0 0 8px", fontSize: 21 }}>{item.task.title}</h2><p style={{ color: "#68736b", margin: 0 }}>{item.task.summary}</p></div>
              <div style={{ textAlign: "right" }}><strong style={{ fontSize: 19 }}>{money(item.task.rewardPesewas)}</strong><p style={{ margin: "6px 0", color: "#718071", fontSize: 12 }}>POTENTIAL REWARD</p><span style={{ background: "#eef2ec", padding: "6px 10px", borderRadius: 20, fontSize: 12 }}>{status.replaceAll("_", " ")}</span></div>
            </div>
            {editable ? <div style={{ marginTop: 20, borderTop: "1px solid #edf0eb", paddingTop: 18 }}>
              <h3 style={{ fontSize: 15 }}>Task instructions</h3><p style={{ whiteSpace: "pre-wrap", lineHeight: 1.6, color: "#4f5c53" }}>{item.task.instructions}</p>
              <label style={{ display: "block", fontWeight: 700, fontSize: 13, marginTop: 16 }}>Your completed work<textarea value={answers[item.id] ?? ""} onChange={event => setAnswers(current => ({ ...current, [item.id]: event.target.value }))} rows={5} placeholder="Write your response or paste the requested text here…" style={{ display: "block", width: "100%", boxSizing: "border-box", marginTop: 8, border: "1px solid #dce3da", borderRadius: 12, padding: 13, font: "inherit", resize: "vertical" }} /></label>
              <p style={{ color: "#7b857d", fontSize: 12 }}>Text responses only in this release. File and screenshot uploads are not enabled.</p>
              <button disabled={busy === item.id} onClick={() => void submit(item.id)} style={{ border: 0, borderRadius: 10, padding: "12px 18px", background: "#202a24", color: "white", fontWeight: 700, cursor: "pointer" }}>{busy === item.id ? "Submitting…" : "Submit for review"}</button>
            </div> : <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid #edf0eb", color: "#68736b", fontSize: 13 }}>
              {status === "APPROVED" ? "Approved. Your reward has been credited to your available Taskora wallet balance." : status === "REJECTED" ? `Not approved: ${item.submission?.rejectionReason ?? "Please contact support for details."}` : status === "PAID" ? "Marked as paid." : "Your work is with the Taskora review team."}
            </div>}
          </article>;
        })}
      </div>
    </div>
  </main>;
}
