"use client";

import { useEffect, useMemo, useState } from "react";
import { mockTasks } from "@/lib/mock-data";

type Task = {
  id: string;
  title: string;
  category: string;
  description: string;
  reward: number;
  minutes: number;
  difficulty: "Easy" | "Medium";
  slots: number;
  icon: string;
  tone: string;
  featured?: boolean;
};

const categories = ["All tasks", "Surveys", "App testing", "Website testing", "Data tasks", "Research"];

function formatMoney(value: number) {
  return new Intl.NumberFormat("en-GH", { style: "currency", currency: "GHS", maximumFractionDigits: 0 }).format(value);
}

export default function Home() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(true);
  const [taskError, setTaskError] = useState("");
  const [usingDemoData, setUsingDemoData] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimMessage, setClaimMessage] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/v1/tasks", { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Could not load live tasks.");
        const result = await response.json();
        const liveTasks = (result.tasks ?? []).map((item: any) => ({
          id: item.id,
          title: item.title,
          category: item.category?.name ?? "Other",
          description: item.summary,
          reward: item.rewardPesewas / 100,
          minutes: item.estimatedMinutes,
          difficulty: item.estimatedMinutes > 15 ? "Medium" : "Easy",
          slots: Math.max(0, item.maxParticipants - item.publishedCount),
          icon: "✳",
          tone: "lavender"
        }));
        if (!active) return;
        if (liveTasks.length) {
          setTasks(liveTasks);
        } else {
          setTasks(mockTasks);
          setUsingDemoData(true);
        }
      })
      .catch(() => {
        if (!active) return;
        setTasks(mockTasks);
        setUsingDemoData(true);
      })
      .finally(() => { if (active) setLoadingTasks(false); });
    return () => { active = false; };
  }, []);
  const [category, setCategory] = useState("All tasks");
  const [query, setQuery] = useState("");
  const [saved, setSaved] = useState<string[]>([]);
  const [selected, setSelected] = useState<Task | null>(null);

  const filtered = useMemo(() => tasks.filter(task =>
    (category === "All tasks" || task.category === category) &&
    (task.title + " " + task.description + " " + task.category).toLowerCase().includes(query.toLowerCase())
  ), [category, query]);

  async function claimTask(task: Task) {
    if (task.id.startsWith("demo-")) { setClaimMessage("This is a sample opportunity for preview only. It is not a live task and cannot be claimed."); return; }
    setClaiming(true); setClaimMessage("");
    const api = "";
    try {
      const response = await fetch(`${api}/api/v1/tasks/${task.id}/participate`, { method: "POST", credentials: "include" });
      const result = await response.json().catch(() => ({}));
      if (response.status === 401) { window.location.href = `/login?next=${encodeURIComponent("/my-tasks")}`; return; }
      if (!response.ok) throw new Error(result.message ?? "This task could not be claimed.");
      window.location.href = "/my-tasks";
    } catch (error) { setClaimMessage(error instanceof Error ? error.message : "Please try again."); setClaiming(false); }
  }

  function toggleSaved(id: string) {
    setSaved(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  }

  return (
    <main>
      <header className="topbar">
        <a className="brand" href="/" aria-label="Taskora home"><span className="brand-mark">t</span><span>taskora<span className="brand-dot">.</span></span></a>
        <nav className="desktop-nav" aria-label="Main navigation">
          <a className="nav-active" href="#explore">Explore tasks</a><a href="/my-tasks">My tasks</a><a href="/wallet">Wallet</a><a href="#how-it-works">How it works</a><a href="#trust">Why Taskora</a>
        </nav>
        <div className="top-actions"><a className="login-link" href="/login">Log in</a><a className="button button-dark button-small" href="/register">Get started <span>↗</span></a></div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span className="live-dot" /> A better way to earn on your time</div>
          <h1>Your time has<br /> <span>real value.</span></h1>
          <p className="hero-text">Discover meaningful digital tasks, share your perspective, and earn rewards for the work you do. Simple as that.</p>
          <div className="hero-actions"><a className="button button-dark" href="#explore">Explore available tasks <span>↗</span></a><a className="text-link" href="#how-it-works">See how it works <span>→</span></a></div>
          <div className="hero-proof"><div className="avatar-stack"><span> K </span><span> A </span><span> E </span><span> + </span></div><span>Made for people with something to contribute.</span></div>
        </div>
        <div className="hero-art" aria-label="Taskora task preview">
          <div className="orbit orbit-one" /><div className="orbit orbit-two" />
          <div className="art-spark spark-one">✳</div><div className="art-spark spark-two">✦</div>
          <div className="preview-card">
            <div className="preview-top"><span className="preview-label">TASK SPOTLIGHT</span><span className="preview-status"><i /> OPEN</span></div>
            <div className="preview-icon">✳</div>
            <p className="preview-category">APP TESTING · 12 MIN</p>
            <h3>Make a new app<br />better for everyone.</h3>
            <p className="preview-desc">Your feedback helps real teams build better digital experiences.</p>
            <div className="preview-bottom"><div><small>YOUR REWARD</small><strong>GH₵18</strong></div><span className="arrow-circle">↗</span></div>
          </div>
          <div className="floating-note"><span className="note-check">✓</span><span><b>Effort that counts</b><small>Clear tasks. Fair rewards.</small></span></div>
          <div className="art-caption">GOOD WORK SHOULD FEEL GOOD.</div>
        </div>
      </section>

      <section className="trust-strip" id="trust"><div><span className="strip-icon">◎</span><span><b>Always free to join</b><small>No sign-up fees. Ever.</small></span></div><div><span className="strip-icon">◇</span><span><b>Clear rewards</b><small>Know what you earn upfront.</small></span></div><div><span className="strip-icon">✓</span><span><b>Real opportunities</b><small>Tasks reviewed by our team.</small></span></div></section>

      <section className="tasks-section" id="explore">
        <div className="section-heading"><div><div className="eyebrow">FIND YOUR NEXT TASK</div><h2>Small tasks. <span>Real rewards.</span></h2><p>Choose something that fits your time, interests, and skills.</p></div><a className="view-all" href="#explore">Browse opportunities <span>↗</span></a></div>
        {usingDemoData && <p role="status" className="demo-note" style={{ margin: "18px 0 0", padding: "12px 14px", borderRadius: 10, background: "#fff7e8", color: "#805b20", lineHeight: 1.5 }}>Preview mode: these are sample tasks and rewards to help you explore Taskora. They are not live opportunities, cannot be claimed, and do not represent real earnings.</p>}\n        <div className="task-toolbar"><div className="category-list" role="group" aria-label="Filter tasks by category">{categories.map(item => <button key={item} onClick={() => setCategory(item)} className={category === item ? "category-chip selected" : "category-chip"}>{item}</button>)}</div><label className="search-box"><span>⌕</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search tasks..." aria-label="Search tasks" /><kbd>/</kbd></label></div>
        <div className="task-grid">
          {loadingTasks && <div className="empty-state"><p>Loading available opportunities…</p></div>}
        {!loadingTasks && taskError && <div className="empty-state"><h3>Tasks unavailable</h3><p>{taskError}</p></div>}
        {!loadingTasks && !taskError && filtered.map(task => <article className="task-card" key={task.id}>
            <div className="task-card-top"><span className={`task-icon ${task.tone}`}>{task.icon}</span><button className={saved.includes(task.id) ? "save-button is-saved" : "save-button"} onClick={() => toggleSaved(task.id)} aria-label={saved.includes(task.id) ? "Remove saved task" : "Save task"}>{saved.includes(task.id) ? "♥" : "♡"}</button></div>
            <div className="task-meta"><span>{task.category}</span><span className="meta-dot">·</span><span>{task.minutes} min</span></div>
            <h3>{task.title}</h3><p className="task-description">{task.description}</p>
            <div className="task-card-bottom"><div><small>REWARD</small><strong>{formatMoney(task.reward)}</strong></div><button className="details-button" onClick={() => setSelected(task)}>View task <span>↗</span></button></div>
            <div className="slots-line"><span>{task.slots} spots available</span><span>{task.difficulty}</span></div>
          </article>)}
        </div>
        {filtered.length === 0 && <div className="empty-state"><span>⌕</span><h3>No tasks found</h3><p>Try another search or choose a different category.</p><button className="text-link" onClick={() => { setCategory("All tasks"); setQuery(""); }}>Clear filters ↗</button></div>}
        {!loadingTasks && !taskError && !usingDemoData && <p className="demo-note">Live Taskora opportunities. Rewards are subject to review and approval after you submit your work.</p>}
      </section>

      <section className="how-section" id="how-it-works"><div className="how-intro"><div className="eyebrow">THREE STEPS. THAT'S IT.</div><h2>Good things happen<br />when you <span>get involved.</span></h2><p>No complicated process. Just find a task, do your thing, and get rewarded when your work is approved.</p></div><div className="steps"><div className="step"><span className="step-number">01</span><div><h3>Find your fit</h3><p>Explore tasks with clear instructions, time estimates, and rewards before you begin.</p></div><span className="step-icon">⌕</span></div><div className="step"><span className="step-number">02</span><div><h3>Do the work</h3><p>Complete the task honestly and submit your response for our team to review.</p></div><span className="step-icon">✳</span></div><div className="step"><span className="step-number">03</span><div><h3>Get rewarded</h3><p>Once approved, your reward is added to your Taskora balance.</p></div><span className="step-icon">↗</span></div></div></section>

      <section className="closing-cta" id="get-started"><div><span className="cta-star">✳</span><h2>Make your time<br />count for something.</h2><p>Join a community where your effort makes a difference.</p></div><a className="button button-light" href="/register">Get started for free <span>↗</span></a></section>
      <footer className="footer"><a className="brand" href="/"><span className="brand-mark">t</span><span>taskora<span className="brand-dot">.</span></span></a><span>Tasks. Effort. Rewards.</span><span>© 2026 Taskora. Built on trust.</span></footer>

      {selected && <div className="modal-backdrop" role="presentation" onClick={() => setSelected(null)}><section className="task-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" onClick={event => event.stopPropagation()}><button className="modal-close" onClick={() => setSelected(null)} aria-label="Close task details">×</button><span className={`task-icon ${selected.tone}`}>{selected.icon}</span><p className="task-meta">{selected.category} · {selected.minutes} MINUTES</p><h2 id="modal-title">{selected.title}</h2><p>{selected.description}</p><div className="modal-reward"><span>Potential reward</span><strong>{formatMoney(selected.reward)}</strong></div><div className="modal-info"><span>Spots available <b>{selected.slots}</b></span><span>Difficulty <b>{selected.difficulty}</b></span></div><div className="modal-notice">Claiming reserves your place. Complete the task and submit your work before its deadline. Rewards are credited only after review and are not guaranteed until approved.</div>{claimMessage && <p role="alert" className="form-error">{claimMessage}</p>}<button className="button button-dark modal-action" disabled={claiming} onClick={() => claimTask(selected)}>{claiming ? "Claiming…" : "Start this task"}</button></section></div>}
    </main>
  );
}
