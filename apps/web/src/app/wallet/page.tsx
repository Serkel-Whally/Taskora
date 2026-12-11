"use client";

import { useEffect, useState } from "react";

type WalletTransaction = { id: string; side: "CREDIT" | "DEBIT"; amountPesewas: string; reference: string; description: string; sourceType: string; createdAt: string };
type WalletData = { currency: string; availablePesewas: string; pendingPesewas: string; transactions: WalletTransaction[] };
const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const money = (value: string) => new Intl.NumberFormat("en-GH", { style: "currency", currency: "GHS" }).format(Number(value) / 100);

export default function WalletPage() {
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  async function load() {
    setLoading(true); setError("");
    try {
      const response = await fetch(`${api}/api/v1/wallet`, { credentials: "include" });
      if (response.status === 401) { window.location.href = "/login?next=%2Fwallet"; return; }
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "Could not load your wallet.");
      setWallet(result);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to load wallet."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);
  return <main style={{ minHeight: "100vh", background: "#f7f8f5", color: "#202a24", padding: "32px 20px 64px", fontFamily: "Arial, sans-serif" }}>
    <div style={{ maxWidth: 900, margin: "0 auto" }}>
      <a href="/" style={{ color: "#46634f", textDecoration: "none", fontWeight: 700 }}>← Taskora</a>
      <header style={{ margin: "34px 0 28px" }}><p style={{ color: "#718071", fontSize: 12, fontWeight: 700, letterSpacing: 2 }}>YOUR REWARDS</p><h1 style={{ fontSize: "clamp(30px,5vw,42px)", margin: "8px 0" }}>Wallet</h1><p style={{ color: "#6b756d" }}>A clear record of rewards approved for your work.</p></header>
      {loading && <p>Loading your wallet…</p>}
      {error && <div role="alert" style={{ padding: 18, background: "#fff0ed", borderRadius: 14 }}>{error} <button onClick={() => void load()}>Try again</button></div>}
      {!loading && !error && wallet && <>
        <section style={{ background: "#202a24", color: "white", borderRadius: 22, padding: 28, marginBottom: 22 }}>
          <p style={{ color: "#c5d2c7", margin: 0, fontSize: 13 }}>AVAILABLE REWARDS</p>
          <h2 style={{ fontSize: "clamp(34px,7vw,48px)", margin: "12px 0" }}>{money(wallet.availablePesewas)}</h2>
          <p style={{ color: "#c5d2c7", fontSize: 13, margin: 0 }}>Ghana cedis · Ledger-backed balance</p>
        </section>
        <section style={{ background: "white", border: "1px solid #e8ece6", borderRadius: 18, padding: 22, marginBottom: 20 }}>
          <h2 style={{ fontSize: 18, marginTop: 0 }}>Withdrawals</h2>
          <p style={{ color: "#68736b", lineHeight: 1.6, marginBottom: 0 }}>Withdrawals are not available yet. Taskora is completing verified mobile-money recipient setup and payout-provider reconciliation before accepting withdrawal requests. Your available balance remains recorded in the ledger.</p>
        </section>
        <section style={{ background: "white", border: "1px solid #e8ece6", borderRadius: 18, padding: 22 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}><h2 style={{ fontSize: 18, margin: 0 }}>Wallet activity</h2><button onClick={() => void load()} style={{ border: "1px solid #dce3da", background: "white", borderRadius: 9, padding: "8px 12px", cursor: "pointer" }}>Refresh</button></div>
          {wallet.transactions.length === 0 ? <p style={{ color: "#718071", padding: "20px 0" }}>No approved rewards yet. Completed and approved tasks will appear here.</p> : <div style={{ display: "grid", marginTop: 12 }}>{wallet.transactions.map(item => <article key={item.id} style={{ display: "flex", justifyContent: "space-between", gap: 16, padding: "16px 0", borderTop: "1px solid #edf0eb" }}><div><strong style={{ fontSize: 14 }}>{item.description}</strong><p style={{ margin: "5px 0 0", color: "#7b857d", fontSize: 12 }}>{new Date(item.createdAt).toLocaleString("en-GH")} · {item.reference}</p></div><strong style={{ color: item.side === "CREDIT" ? "#247348" : "#9a5147", whiteSpace: "nowrap" }}>{item.side === "CREDIT" ? "+" : "−"}{money(item.amountPesewas)}</strong></article>)}</div>}
        </section>
        <p style={{ color: "#7b857d", fontSize: 12, lineHeight: 1.6, marginTop: 18 }}>Rewards are credited only after Taskora approves a submission. A wallet credit is not the same as a completed mobile-money payout.</p>
      </>}
    </div>
  </main>;
}
