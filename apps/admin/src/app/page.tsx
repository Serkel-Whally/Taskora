"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const initialTasks = [
  { id: "TSK-1042", name: "Mobile app usability feedback", type: "App testing", reward: "GH₵18", submissions: 18, status: "Published" },
  { id: "TSK-1041", name: "Shopping habits research", type: "Survey", reward: "GH₵8", submissions: 52, status: "Published" },
  { id: "TSK-1040", name: "Website checkout review", type: "Website testing", reward: "GH₵25", submissions: 9, status: "Under review" },
  { id: "TSK-1039", name: "Local product categorisation", type: "Data task", reward: "GH₵12", submissions: 31, status: "Draft" }
];

export default function AdminHome() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [adminName, setAdminName] = useState("Administrator");
  const [adminRole, setAdminRole] = useState("");
  useEffect(() => {
    const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
    fetch(`${api}/api/v1/admin/me`, { credentials: "include" })
      .then(async response => { if (!response.ok) throw new Error("Unauthenticated"); const result = await response.json(); setAdminName(result.admin.fullName); setAdminRole(result.admin.role.replaceAll("_", " ").toLowerCase()); setSessionReady(true); })
      .catch(() => router.replace("/login"));
  }, [router]);
  const [active, setActive] = useState("Overview");
  const [tasks, setTasks] = useState(initialTasks);
  const [showCreate, setShowCreate] = useState(false);
  const [taskName, setTaskName] = useState("");
  const [taskType, setTaskType] = useState("Survey");
  const [reward, setReward] = useState("10");
  const [notice, setNotice] = useState("");
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [submissionsLoading, setSubmissionsLoading] = useState(false);
  const [reviewBusy, setReviewBusy] = useState<string | null>(null);
  const [withdrawals, setWithdrawals] = useState<any[]>([]);
  const [withdrawalsLoading, setWithdrawalsLoading] = useState(false);
  const [payoutBusy, setPayoutBusy] = useState<string | null>(null);
  const [paystackBalance, setPaystackBalance] = useState<any>(null);
  const [topupAmount, setTopupAmount] = useState("");
  const [topupReference, setTopupReference] = useState("");
  const [topupEvidence, setTopupEvidence] = useState("");
  const [topupNote, setTopupNote] = useState("");
  const [topupBusy, setTopupBusy] = useState(false);
  async function signOut() {
    const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
    await fetch(`${api}/api/v1/auth/logout`, { method: "POST", credentials: "include" }).catch(() => undefined);
    router.replace("/login");
  }

  function createDraft(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!taskName.trim() || Number(reward) <= 0) return;
    setTasks(current => [{ id: `DRAFT-${Date.now().toString().slice(-4)}`, name: taskName.trim(), type: taskType, reward: `GH₵${Number(reward).toFixed(2)}`, submissions: 0, status: "Draft" }, ...current]);
    setTaskName("");
    setReward("10");
    setShowCreate(false);
    setNotice("Draft added to this preview. It has not been published or funded.");
  }

  useEffect(() => {
    if (active !== "Submissions") return;
    const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
    setSubmissionsLoading(true);
    fetch(`${api}/api/v1/admin/submissions`, { credentials: "include" })
      .then(async response => { if (!response.ok) throw new Error("Could not load submissions. Check your administrator permissions."); const result = await response.json(); setSubmissions(result.submissions ?? []); })
      .catch(error => setNotice(error instanceof Error ? error.message : "Could not load submissions."))
      .finally(() => setSubmissionsLoading(false));
  }, [active]);

  async function reviewSubmission(id: string, decision: "APPROVE" | "REJECT") {
    const reason = decision === "REJECT" ? window.prompt("Enter a clear reason for rejecting this work:") : undefined;
    if (decision === "REJECT" && (!reason || reason.trim().length < 5)) return;
    setReviewBusy(id);
    const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
    try {
      const response = await fetch(`${api}/api/v1/admin/submissions/${id}/review`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision, ...(reason ? { reason } : {}) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "Review could not be saved.");
      setNotice(result.message);
      setSubmissions(current => current.filter(item => item.id !== id));
    } catch (error) { setNotice(error instanceof Error ? error.message : "Review failed."); }
    finally { setReviewBusy(null); }
  }

  useEffect(() => {
    if (active !== "Wallet & payouts") return;
    const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
    setWithdrawalsLoading(true);
    Promise.all([
      fetch(`${api}/api/v1/admin/withdrawals`, { credentials: "include" }),
      fetch(`${api}/api/v1/admin/paystack-balance`, { credentials: "include" }),
    ]).then(async ([withdrawalResponse, balanceResponse]) => {
      if (!withdrawalResponse.ok) throw new Error("Could not load withdrawal requests. Finance permissions are required.");
      const withdrawalResult = await withdrawalResponse.json();
      setWithdrawals(withdrawalResult.withdrawals ?? []);
      if (balanceResponse.ok) setPaystackBalance(await balanceResponse.json());
      else setPaystackBalance(null);
    }).catch(error => setNotice(error instanceof Error ? error.message : "Could not load finance data."))
      .finally(() => setWithdrawalsLoading(false));
  }, [active]);

  async function recordPaystackTopup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountPesewas = Math.round(Number(topupAmount) * 100);
    if (!Number.isSafeInteger(amountPesewas) || amountPesewas <= 0) { setNotice("Enter a valid top-up amount."); return; }
    setTopupBusy(true);
    const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
    try {
      const response = await fetch(`${api}/api/v1/admin/paystack-balance/topups`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountPesewas, providerReference: topupReference.trim(), evidenceUrl: topupEvidence.trim(), note: topupNote.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Top-up could not be recorded.");
      setNotice(result.message);
      setTopupAmount(""); setTopupReference(""); setTopupEvidence(""); setTopupNote("");
      const balanceResponse = await fetch(`${api}/api/v1/admin/paystack-balance`, { credentials: "include" });
      if (balanceResponse.ok) setPaystackBalance(await balanceResponse.json());
    } catch (error) { setNotice(error instanceof Error ? error.message : "Top-up recording failed."); }
    finally { setTopupBusy(false); }
  }

  async function cancelWithdrawal(id: string) {
    const reason = window.prompt("Why is this withdrawal being cancelled? This returns the reserved amount to the participant's available wallet.");
    if (!reason || reason.trim().length < 5) return;
    setPayoutBusy(id);
    const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
    try {
      const response = await fetch(`${api}/api/v1/admin/withdrawals/${id}/cancel`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: reason.trim() }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Withdrawal could not be cancelled.");
      setNotice(result.message);
      setWithdrawals(current => current.map(item => item.id === id ? { ...item, status: "CANCELLED" } : item));
    } catch (error) { setNotice(error instanceof Error ? error.message : "Withdrawal cancellation failed."); }
    finally { setPayoutBusy(null); }
  }

  async function finalizePayout(id: string) {
    const otp = window.prompt("Enter the Paystack business transfer approval OTP:");
    if (!otp || !/^[0-9]{4,8}$/.test(otp.trim())) return;
    setPayoutBusy(id);
    const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
    try {
      const response = await fetch(`${api}/api/v1/admin/withdrawals/${id}/finalize`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ otp: otp.trim() }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Paystack OTP approval failed.");
      setNotice(result.message);
      setWithdrawals(current => current.map(item => item.id === id ? { ...item, providerStatus: result.providerStatus ?? "PENDING" } : item));
    } catch (error) { setNotice(error instanceof Error ? error.message : "OTP approval failed."); }
    finally { setPayoutBusy(null); }
  }

  async function initiatePayout(id: string) {
    if (!window.confirm("Send this withdrawal to the participant's saved mobile-money recipient through Paystack?")) return;
    setPayoutBusy(id);
    const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
    try {
      const response = await fetch(`${api}/api/v1/admin/withdrawals/${id}/initiate`, { method: "POST", credentials: "include" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Payout could not be initiated.");
      setNotice(result.message ?? "Payout submitted. Awaiting verified provider settlement.");
      setWithdrawals(current => current.map(item => item.id === id ? { ...item, status: "PROCESSING", providerStatus: result.providerStatus ?? "PENDING", providerReference: result.reference ?? item.providerReference, providerTransferCode: result.transferCode ?? item.providerTransferCode } : item));
    } catch (error) { setNotice(error instanceof Error ? error.message : "Payout could not be initiated."); }
    finally { setPayoutBusy(null); }
  }

  const nav = ["Overview", "Tasks & campaigns", "Submissions", "Participants", "Wallet & payouts", "Reports", "Settings"];
  if (!sessionReady) return <main style={{minHeight:"100vh",display:"grid",placeItems:"center",color:"#718071",fontFamily:"sans-serif"}}>Checking secure admin session…</main>;

  return <div className="admin-shell">
    <aside className="sidebar">
      <a className="admin-brand" href="#"><span className="brand-mark">t</span><span>taskora<span>.</span><small>CONTROL ROOM</small></span></a>
      <div className="workspace"><span className="workspace-avatar">T</span><span><b>Taskora Ghana</b><small>Operations workspace</small></span><span className="chevron">⌄</span></div>
      <p className="nav-label">WORKSPACE</p>
      <nav>{nav.map((item, index) => <button key={item} className={active === item ? "side-link active" : "side-link"} onClick={() => setActive(item)}><span className="side-icon">{["◫", "▤", "◷", "♙", "₵", "▥", "⚙"][index]}</span>{item}{item === "Submissions" && <i>12</i>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="help-card"><span>Need a hand?</span><p>Visit the operations guide for help with Taskora.</p><button onClick={() => setNotice("The operations guide will be connected in a later milestone.")}>Open help centre ↗</button></div><div className="admin-user"><span className="user-avatar">SA</span><span><b>{adminName}</b><small>{adminRole || "Administrator"}</small></span><button className="logout-button" onClick={signOut} aria-label="Sign out" title="Sign out">↪</button></div></div>
    </aside>
    <main className="admin-main">
      <header className="admin-header"><div><span className="breadcrumb">Workspace</span><span className="breadcrumb-sep">/</span><b>{active}</b></div><div className="header-actions"><span className="environment-pill"><i /> DEMO ENVIRONMENT</span><button className="icon-button" aria-label="Notifications" onClick={() => setNotice("No live notifications are connected in this preview.")}>♧</button><span className="header-avatar">SA</span></div></header>
      <div className="page-content">
        {active === "Overview" || active === "Tasks & campaigns" ? <>
          <div className="page-title-row"><div><p className="eyebrow">MONDAY, DECEMBER 14, 2026</p><h1>{active === "Overview" ? "Good morning, team." : "Tasks & campaigns"}</h1><p className="subtitle">{active === "Overview" ? "Here's what's happening across your Taskora workspace." : "Create, organise and monitor participant opportunities."}</p></div><button className="primary-button" onClick={() => setShowCreate(true)}>＋ Create a task</button></div>
          {active === "Overview" && <div className="metric-grid"><Metric label="Total participants" value="1,284" change="+12.8%" note="vs. last month" icon="♙" /><Metric label="Active tasks" value={String(tasks.filter(t => t.status === "Published").length).padStart(2,"0")} change="Live preview" note="currently published" icon="▤" /><Metric label="Pending reviews" value="12" change="Needs attention" note="submissions awaiting review" icon="◷" /><Metric label="Campaign budget" value="GH₵8,450" change="Demo figures" note="allocated across campaigns" icon="₵" /></div>}
          <section className="panel task-panel"><div className="panel-heading"><div><h2>{active === "Overview" ? "Task activity" : "All tasks"}</h2><p>Keep an eye on the opportunities running on your platform.</p></div><button className="subtle-button" onClick={() => setActive("Tasks & campaigns")}>View all tasks ↗</button></div><div className="table-wrap"><table><thead><tr><th>TASK</th><th>CATEGORY</th><th>REWARD</th><th>SUBMISSIONS</th><th>STATUS</th><th /></tr></thead><tbody>{tasks.map(task => <tr key={task.id}><td><b>{task.name}</b><small>{task.id}</small></td><td>{task.type}</td><td className="money">{task.reward}</td><td>{task.submissions}</td><td><span className={`status status-${task.status.toLowerCase().replaceAll(" ","-")}`}>{task.status}</span></td><td><button className="row-menu" aria-label={`Options for ${task.name}`} onClick={() => setNotice(`Task ${task.id} is sample data. Publishing and editing require the secured API.`)}>···</button></td></tr>)}</tbody></table></div><div className="panel-foot"><span>Showing {tasks.length} sample tasks</span><button onClick={() => setActive("Tasks & campaigns")}>Manage tasks →</button></div></section>
          {active === "Overview" && <div className="lower-grid"><section className="panel activity-panel"><div className="panel-heading"><div><h2>Recent activity</h2><p>Latest updates from your workspace.</p></div><span className="live-label">DEMO FEED</span></div><div className="activity-item"><span className="activity-icon green">✓</span><span><b>New submission received</b><small>Shopping habits research · 8 minutes ago</small></span><strong>+1</strong></div><div className="activity-item"><span className="activity-icon purple">▤</span><span><b>Task moved to review</b><small>Website checkout review · 34 minutes ago</small></span><strong>↗</strong></div><div className="activity-item"><span className="activity-icon orange">♙</span><span><b>New participant registered</b><small>Participant verification pending · 1 hour ago</small></span><strong>+1</strong></div></section><section className="panel checklist-panel"><div className="panel-heading"><div><h2>Launch readiness</h2><p>Key things to complete before going live.</p></div></div><div className="check-row"><span className="check-empty">✓</span><span><b>Connect production database</b><small>PostgreSQL setup and migrations</small></span></div><div className="check-row"><span className="check-empty">✓</span><span><b>Configure payment provider</b><small>Verify collection and payout support</small></span></div><div className="check-row"><span className="check-empty">✓</span><span><b>Complete admin access controls</b><small>Roles, permissions and audit logs</small></span></div></section></div>}
        </> : active === "Wallet & payouts" ? <><section className="panel task-panel" style={{marginBottom:18}}><div className="panel-heading"><div><h2>Paystack disbursement balance</h2><p>Compare the provider's available GHS balance with Taskora's recorded ledger balance.</p></div><span className="live-label">LIVE PROVIDER CHECK</span></div>{paystackBalance ? <div style={{display:"flex",gap:24,flexWrap:"wrap",padding:"8px 0 18px"}}><div><small>Paystack available</small><h2 style={{margin:"5px 0"}}>GH₵{(Number(paystackBalance.providerBalancePesewas)/100).toFixed(2)}</h2></div><div><small>Taskora ledger</small><h2 style={{margin:"5px 0"}}>GH₵{(Number(paystackBalance.ledgerBalancePesewas)/100).toFixed(2)}</h2></div><div><small>Difference to reconcile</small><h2 style={{margin:"5px 0"}}>GH₵{(Number(paystackBalance.differencePesewas)/100).toFixed(2)}</h2></div></div> : <p style={{color:"#8a6a38",padding:"8px 0 14px"}}>Paystack balance is unavailable. Configure backend credentials and check Finance permissions.</p>}<form onSubmit={recordPaystackTopup} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:10}}><label>Top-up amount (GHS)<input type="number" min="0.01" step="0.01" required value={topupAmount} onChange={e=>setTopupAmount(e.target.value)} placeholder="500.00" /></label><label>Paystack/bank reference<input required minLength={6} maxLength={120} value={topupReference} onChange={e=>setTopupReference(e.target.value)} placeholder="Settlement reference" /></label><label>Evidence URL<input required type="url" value={topupEvidence} onChange={e=>setTopupEvidence(e.target.value)} placeholder="https://…" /></label><label>Verification note<input required minLength={10} maxLength={1000} value={topupNote} onChange={e=>setTopupNote(e.target.value)} placeholder="Where and when verified" /></label><div style={{display:"flex",alignItems:"end"}}><button className="subtle-button" type="submit" disabled={topupBusy || (adminRole!=="finance" && adminRole!=="super admin")}>{topupBusy ? "Recording…" : "Record verified top-up"}</button></div></form><p style={{fontSize:11,color:"#7b857d",marginBottom:0}}>Only record a top-up after independently confirming it in Paystack and verifying the bank debit. This action records the accounting movement; it does not move funds.</p></section><section className="panel task-panel"><div className="panel-heading"><div><h2>Withdrawal requests</h2><p>Review requests, initiate Paystack transfers, submit business OTP approvals and track signed settlement events.</p></div><span className="live-label">LEDGER QUEUE</span></div>{withdrawalsLoading ? <p style={{padding:24}}>Loading withdrawal requests…</p> : withdrawals.length === 0 ? <p style={{padding:24,color:"#718071"}}>No withdrawal requests have been received.</p> : <div className="table-wrap"><table><thead><tr><th>PARTICIPANT</th><th>AMOUNT</th><th>RECIPIENT</th><th>REQUESTED</th><th>STATUS</th><th>PROVIDER</th><th>ACTION</th></tr></thead><tbody>{withdrawals.map(item => <tr key={item.id}><td><b>{item.user?.fullName ?? "Participant"}</b><small>{item.user?.email}</small></td><td className="money">GH₵{(Number(item.amountPesewas)/100).toFixed(2)}</td><td>{item.recipient ? <><b>{item.recipient.recipientName}</b><small>{item.recipient.telco} · {item.recipient.maskedPhone}</small></> : "Recipient unavailable"}</td><td>{new Date(item.requestedAt).toLocaleDateString()}</td><td><span className="status">{item.status.replaceAll("_"," ")}</span><small>{item.providerStatus ?? ""}</small></td><td>{item.providerReference ?? "Not initiated"}</td><td>{item.status === "PROCESSING" && item.providerStatus?.toLowerCase() === "otp" && (adminRole === "finance" || adminRole === "super admin") ? <button className="subtle-button" disabled={payoutBusy===item.id} onClick={() => void finalizePayout(item.id)}>{payoutBusy===item.id ? "Checking…" : "Approve OTP"}</button> : item.status === "REQUESTED" && (adminRole === "finance" || adminRole === "super admin") ? <div style={{display:"flex",gap:6}}><button className="subtle-button" disabled={payoutBusy===item.id || !item.recipient} onClick={() => void initiatePayout(item.id)}>{payoutBusy===item.id ? "Checking…" : "Initiate payout"}</button><button className="subtle-button" disabled={payoutBusy===item.id} onClick={() => void cancelWithdrawal(item.id)}>Cancel</button></div> : item.status === "PROCESSING" && !item.providerTransferCode && (adminRole === "finance" || adminRole === "super admin") ? <button className="subtle-button" disabled={payoutBusy===item.id || !item.recipient} onClick={() => void initiatePayout(item.id)}>{payoutBusy===item.id ? "Checking…" : "Reconcile payout"}</button> : item.status === "PROCESSING" ? "Awaiting webhook" : "—"}</td></tr>)}</tbody></table></div>}<div className="panel-foot"><span>{withdrawals.length} requests</span><span>Payouts remain PROCESSING until a signed Paystack webhook confirms success, failure or reversal.</span></div></section></> : active === "Submissions" ? <section className="panel task-panel"><div className="panel-heading"><div><h2>Submission review queue</h2><p>Review participant work and record a decision. Approval credits the funded reward to the participant’s ledger-backed wallet.</p></div><span className="live-label">LIVE API</span></div>{submissionsLoading ? <p style={{padding:24}}>Loading submissions…</p> : submissions.length === 0 ? <p style={{padding:24,color:"#718071"}}>No submissions are waiting for review.</p> : <div className="table-wrap"><table><thead><tr><th>TASK / PARTICIPANT</th><th>SUBMITTED WORK</th><th>REWARD</th><th>STATUS</th><th>DECISION</th></tr></thead><tbody>{submissions.map(item => <tr key={item.id}><td><b>{item.participation?.task?.title ?? "Task"}</b><small>{item.participation?.user?.fullName} · {item.participation?.user?.email}</small></td><td><div style={{maxWidth:320,whiteSpace:"pre-wrap",fontSize:12}}>{JSON.stringify(item.answers ?? item.evidence ?? {}, null, 2)}</div></td><td className="money">GH₵{((item.participation?.task?.rewardPesewas ?? 0)/100).toFixed(2)}</td><td><span className="status status-under-review">{item.status.replaceAll("_"," ")}</span></td><td><div style={{display:"flex",gap:6}}><button className="subtle-button" disabled={reviewBusy===item.id} onClick={() => void reviewSubmission(item.id,"APPROVE")}>Approve</button><button className="subtle-button" disabled={reviewBusy===item.id} onClick={() => void reviewSubmission(item.id,"REJECT")}>Reject</button></div></td></tr>)}</tbody></table></div>}<div className="panel-foot"><span>{submissions.length} pending items</span><button onClick={() => setActive("Overview")}>Back to overview →</button></div></section> : <section className="panel placeholder-panel"><span className="placeholder-icon">{nav.indexOf(active) > -1 ? ["◫","▤","◷","♙","₵","▥","⚙"][nav.indexOf(active)] : "◫"}</span><p className="eyebrow">TASKORA OPERATIONS</p><h1>{active}</h1><p>This workspace is planned for a later milestone. Its production actions will be connected to the secured backend, with role checks and audit logging.</p><button className="subtle-button" onClick={() => setActive("Overview")}>← Back to overview</button></section>}
        {notice && <div className="toast" role="status"><span>{notice}</span><button onClick={() => setNotice("")}>×</button></div>}
      </div>
    </main>
    {showCreate && <div className="modal-backdrop" onClick={() => setShowCreate(false)}><form className="create-modal" onSubmit={createDraft} onClick={event => event.stopPropagation()}><button type="button" className="modal-close" onClick={() => setShowCreate(false)}>×</button><p className="eyebrow">TASK MANAGEMENT</p><h2>Create a task draft</h2><p className="modal-description">Only authorised Taskora administrators can create opportunities. New tasks stay as drafts until campaign funding and review requirements are confirmed.</p><label>Task title<input value={taskName} onChange={e => setTaskName(e.target.value)} placeholder="e.g. Test a mobile banking app" required /></label><label>Category<select value={taskType} onChange={e => setTaskType(e.target.value)}><option>Survey</option><option>App testing</option><option>Website testing</option><option>Data task</option><option>Research</option></select></label><label>Proposed participant reward (GHS)<input type="number" min="0.01" step="0.01" value={reward} onChange={e => setReward(e.target.value)} required /></label><div className="modal-warning">Demo only: this creates a local draft in your browser. No campaign budget is reserved.</div><button className="primary-button full-button" type="submit">Save draft</button></form></div>}
  </div>;
}

function Metric({label,value,change,note,icon}:{label:string;value:string;change:string;note:string;icon:string}) {
  return <section className="metric-card"><div className="metric-top"><span>{label}</span><i>{icon}</i></div><strong>{value}</strong><div className="metric-foot"><b>{change}</b><span>{note}</span></div></section>;
}
