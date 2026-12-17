"use client";

import { useEffect, useState } from "react";

type WalletTransaction = { id: string; side: "CREDIT" | "DEBIT"; amountPesewas: string; reference: string; description: string; sourceType: string; createdAt: string };
type WalletData = { currency: string; availablePesewas: string; pendingPesewas: string; transactions: WalletTransaction[] };
type Recipient = { id: string; recipientName: string; maskedPhone: string; telco: string; };
type Withdrawal = { id: string; amountPesewas: string; status: string; providerStatus?: string | null; failureReason?: string | null; requestedAt: string; recipient?: { recipientName: string; maskedPhone: string; telco: string } | null };
const api = "";
const money = (value: string) => new Intl.NumberFormat("en-GH", { style: "currency", currency: "GHS" }).format(Number(value) / 100);
const panel: React.CSSProperties = { background: "white", border: "1px solid #e8ece6", borderRadius: 18, padding: 22, marginBottom: 20 };
const field: React.CSSProperties = { width: "100%", padding: "12px 13px", border: "1px solid #dce3da", borderRadius: 10, font: "inherit", background: "#fff", color: "#202a24" };
const primary: React.CSSProperties = { background: "#20372a", color: "white", border: 0, borderRadius: 10, padding: "12px 16px", fontWeight: 700, cursor: "pointer" };

export default function WalletPage() {
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [recipientName, setRecipientName] = useState("");
  const [phone, setPhone] = useState("");
  const [telco, setTelco] = useState("MTN");
  const [recipientId, setRecipientId] = useState("");
  const [amount, setAmount] = useState("");

  async function load() {
    setLoading(true); setError("");
    try {
      const [walletResponse, recipientResponse, withdrawalResponse] = await Promise.all([
        fetch(`${api}/api/v1/wallet`, { credentials: "include" }),
        fetch(`${api}/api/v1/payout-recipients`, { credentials: "include" }),
        fetch(`${api}/api/v1/my/withdrawals`, { credentials: "include" }),
      ]);
      if ([walletResponse, recipientResponse, withdrawalResponse].some(response => response.status === 401)) { window.location.href = "/login?next=%2Fwallet"; return; }
      const [walletResult, recipientResult, withdrawalResult] = await Promise.all([walletResponse.json(), recipientResponse.json(), withdrawalResponse.json()]);
      if (!walletResponse.ok) throw new Error(walletResult.message ?? "Could not load your wallet.");
      if (!recipientResponse.ok) throw new Error(recipientResult.message ?? "Could not load saved payout recipients.");
      if (!withdrawalResponse.ok) throw new Error(withdrawalResult.message ?? "Could not load withdrawal history.");
      setWallet(walletResult);
      setRecipients(recipientResult.recipients ?? []);
      setWithdrawals(withdrawalResult.withdrawals ?? []);
      if (!recipientId && recipientResult.recipients?.[0]?.id) setRecipientId(recipientResult.recipients[0].id);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to load wallet."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  async function addRecipient(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setNotice("");
    try {
      const response = await fetch(`${api}/api/v1/payout-recipients`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipientName, phone: phone.trim(), telco }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Could not save mobile-money recipient.");
      setNotice("Mobile-money recipient saved securely.");
      setRecipientName(""); setPhone("");
      await load();
      if (result.recipient?.id) setRecipientId(result.recipient.id);
    } catch (reason) { setNotice(reason instanceof Error ? reason.message : "Recipient setup failed."); }
    finally { setBusy(false); }
  }

  async function requestWithdrawal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setNotice("");
    const pesewas = Math.round(Number(amount) * 100);
    if (!recipientId || !Number.isSafeInteger(pesewas) || pesewas < 1000) { setNotice("Choose a recipient and enter at least GH₵10.00."); setBusy(false); return; }
    if (wallet && pesewas > Number(wallet.availablePesewas)) { setNotice("Your available balance is not enough for this withdrawal."); setBusy(false); return; }
    try {
      const response = await fetch(`${api}/api/v1/withdrawals`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json", "Idempotency-Key": `taskora-web-${crypto.randomUUID()}` },
        body: JSON.stringify({ amountPesewas: pesewas, recipientId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? result.error ?? "Withdrawal request could not be submitted.");
      setNotice(result.message ?? "Withdrawal request submitted.");
      setAmount("");
      await load();
    } catch (reason) { setNotice(reason instanceof Error ? reason.message : "Withdrawal request failed."); }
    finally { setBusy(false); }
  }

  return <main style={{ minHeight: "100vh", background: "#f7f8f5", color: "#202a24", padding: "32px 20px 64px", fontFamily: "Arial, sans-serif" }}>
    <div style={{ maxWidth: 900, margin: "0 auto" }}>
      <nav aria-label="Account navigation" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}><a href="/" style={{ color: "#46634f", textDecoration: "none", fontWeight: 700 }}>← Taskora home</a><div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}><a href="/my-tasks" style={{ color: "#46634f", textDecoration: "none" }}>My tasks</a><a href="/wallet" aria-current="page" style={{ color: "#20372a", fontWeight: 700, textDecoration: "none" }}>Wallet</a></div></nav>
      <header style={{ margin: "34px 0 28px" }}><p style={{ color: "#718071", fontSize: 12, fontWeight: 700, letterSpacing: 2 }}>YOUR REWARDS</p><h1 style={{ fontSize: "clamp(30px,5vw,42px)", margin: "8px 0" }}>Wallet</h1><p style={{ color: "#6b756d" }}>Your approved rewards, mobile-money recipients and withdrawal history.</p></header>
      {loading && <p>Loading your wallet…</p>}
      {error && <div role="alert" style={{ padding: 18, background: "#fff0ed", borderRadius: 14 }}>{error} <button onClick={() => void load()}>Try again</button></div>}
      {notice && <div role="status" style={{ padding: 14, background: "#edf5ee", borderRadius: 12, marginBottom: 18 }}>{notice}</div>}
      {!loading && !error && wallet && <>
        <section style={{ background: "#202a24", color: "white", borderRadius: 22, padding: 28, marginBottom: 22 }}>
          <p style={{ color: "#c5d2c7", margin: 0, fontSize: 13 }}>AVAILABLE REWARDS</p>
          <h2 style={{ fontSize: "clamp(34px,7vw,48px)", margin: "12px 0" }}>{money(wallet.availablePesewas)}</h2>
          <p style={{ color: "#c5d2c7", fontSize: 13, margin: 0 }}>Ghana cedis · Ledger-backed balance</p>
        </section>

        <section style={panel}>
          <h2 style={{ fontSize: 18, marginTop: 0 }}>Mobile-money recipients</h2>
          <p style={{ color: "#68736b", lineHeight: 1.6 }}>Add the mobile-money account you want to receive payouts. Enter the account-holder name exactly as registered with the network. Taskora sends the number to Paystack for recipient registration and stores only masked details and an encrypted provider token.</p>
          {recipients.map(item => <div key={item.id} style={{ borderTop: "1px solid #edf0eb", padding: "12px 0", display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}><span><b>{item.recipientName}</b><small style={{ display: "block", color: "#7b857d", marginTop: 4 }}>{item.telco} · {item.maskedPhone}</small></span><span style={{ color: "#247348", fontSize: 12 }}>Registered</span></div>)}
          <form onSubmit={addRecipient} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12, marginTop: 14 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Recipient name<input required minLength={2} maxLength={100} value={recipientName} onChange={event => setRecipientName(event.target.value)} placeholder="Name on mobile wallet" style={{ ...field, marginTop: 7 }} /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Mobile number<input required value={phone} onChange={event => setPhone(event.target.value)} placeholder="0241234567" inputMode="tel" style={{ ...field, marginTop: 7 }} /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Network<select value={telco} onChange={event => setTelco(event.target.value)} style={{ ...field, marginTop: 7 }}><option value="MTN">MTN Mobile Money</option><option value="VOD">Telecel Cash</option><option value="ATL">AirtelTigo Money</option></select></label>
            <div style={{ display: "flex", alignItems: "end" }}><button disabled={busy} style={{ ...primary, width: "100%", opacity: busy ? .65 : 1 }}>{busy ? "Please wait…" : "Add recipient"}</button></div>
          </form>
        </section>

        <section style={panel}>
          <h2 style={{ fontSize: 18, marginTop: 0 }}>Request a withdrawal</h2>
          <p style={{ color: "#68736b", lineHeight: 1.6 }}>Minimum withdrawal GH₵10.00. Your balance is reserved immediately. A Finance administrator initiates the payout; it is marked paid only after Paystack confirms the transfer.</p>
          <form onSubmit={requestWithdrawal} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Saved recipient<select required value={recipientId} onChange={event => setRecipientId(event.target.value)} style={{ ...field, marginTop: 7 }}><option value="">Choose recipient</option>{recipients.map(item => <option key={item.id} value={item.id}>{item.recipientName} · {item.telco} {item.maskedPhone}</option>)}</select></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Amount (GHS)<input required type="number" min="10" max={Number(wallet.availablePesewas) / 100} step="0.01" value={amount} onChange={event => setAmount(event.target.value)} placeholder="10.00" style={{ ...field, marginTop: 7 }} /></label>
            <div style={{ display: "flex", alignItems: "end" }}><button disabled={busy || recipients.length === 0 || Number(wallet.availablePesewas) < 1000} style={{ ...primary, width: "100%", opacity: busy || recipients.length === 0 ? .65 : 1 }}>{busy ? "Please wait…" : "Request withdrawal"}</button></div>
          </form>
        </section>

        <section style={panel}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}><h2 style={{ fontSize: 18, margin: 0 }}>Withdrawal history</h2><button onClick={() => void load()} style={{ border: "1px solid #dce3da", background: "white", borderRadius: 9, padding: "8px 12px", cursor: "pointer" }}>Refresh</button></div>
          {withdrawals.length === 0 ? <p style={{ color: "#718071", padding: "20px 0" }}>No withdrawal requests yet.</p> : withdrawals.map(item => <article key={item.id} style={{ borderTop: "1px solid #edf0eb", padding: "14px 0", display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}><div><strong>{money(item.amountPesewas)}</strong><p style={{ margin: "5px 0 0", color: "#7b857d", fontSize: 12 }}>{item.recipient?.telco} · {item.recipient?.maskedPhone} · {new Date(item.requestedAt).toLocaleString("en-GH")}</p></div><span style={{ fontSize: 12, fontWeight: 700 }}>{item.status.replaceAll("_", " ")}{item.providerStatus ? ` · ${item.providerStatus}` : ""}{item.failureReason ? <small style={{display:"block",color:"#9a5147",maxWidth:260,textAlign:"right"}}>{item.failureReason}</small> : null}</span></article>)}
        </section>

        <section style={panel}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}><h2 style={{ fontSize: 18, margin: 0 }}>Wallet activity</h2><button onClick={() => void load()} style={{ border: "1px solid #dce3da", background: "white", borderRadius: 9, padding: "8px 12px", cursor: "pointer" }}>Refresh</button></div>
          {wallet.transactions.length === 0 ? <p style={{ color: "#718071", padding: "20px 0" }}>No approved rewards yet. Completed and approved tasks will appear here.</p> : <div style={{ display: "grid", marginTop: 12 }}>{wallet.transactions.map(item => <article key={item.id} style={{ display: "flex", justifyContent: "space-between", gap: 16, padding: "16px 0", borderTop: "1px solid #edf0eb" }}><div><strong style={{ fontSize: 14 }}>{item.description}</strong><p style={{ margin: "5px 0 0", color: "#7b857d", fontSize: 12 }}>{new Date(item.createdAt).toLocaleString("en-GH")} · {item.reference}</p></div><strong style={{ color: item.side === "CREDIT" ? "#247348" : "#9a5147", whiteSpace: "nowrap" }}>{item.side === "CREDIT" ? "+" : "−"}{money(item.amountPesewas)}</strong></article>)}</div>}
        </section>
        <p style={{ color: "#7b857d", fontSize: 12, lineHeight: 1.6, marginTop: 18 }}>Payout status is updated only from a verified provider webhook. Never share your mobile-money PIN or OTP with Taskora staff.</p>
      </>}
    </div>
  </main>;
}
