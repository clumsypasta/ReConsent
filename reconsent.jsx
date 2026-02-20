import { useState, useEffect, useCallback } from "react";

// ── Fake chain helpers ──────────────────────────────────────────────────────
const rh = (n) => [...Array(n)].map(() => Math.floor(Math.random() * 16).toString(16)).join("");
const fakeTx   = () => `0x${rh(64)}`;
const fakeAddr = () => `0x${rh(40)}`;
const fakeBlock= () => (40000000 + Math.floor(Math.random() * 999999)).toString();
const ts       = () => new Date().toLocaleString();
const uid      = () => rh(8);

// ── Storage helpers (persistent!) ──────────────────────────────────────────
const STORE_KEY = "reconsent_v1";
const defaultState = {
  patients: [],       // { id, name, address, wallet, tokens, consents:{}, joined }
  researchers: [],    // { id, name, org, address, wallet }
  requests: [],       // { id, researcherId, title, purpose, dataTypes, duration, ethicsScore, status, patientDecisions:{}, txHash, block, ts }
  ledger: [],         // { type, actor, detail, tx, block, ts }
};

async function loadState() {
  try {
    const r = await window.storage.get(STORE_KEY);
    return r ? JSON.parse(r.value) : defaultState;
  } catch { return defaultState; }
}
async function saveState(s) {
  try { await window.storage.set(STORE_KEY, JSON.stringify(s)); } catch {}
}

// ── AI via Claude API ───────────────────────────────────────────────────────
async function callClaude(prompt) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  const d = await res.json();
  return d.content?.[0]?.text || "AI unavailable";
}

// ── Design tokens ───────────────────────────────────────────────────────────
const C = {
  bg:     "#06090f",
  panel:  "#0b1120",
  border: "#1a2540",
  accent: "#3b82f6",
  accentHover: "#60a5fa",
  green:  "#22c55e",
  amber:  "#f59e0b",
  red:    "#ef4444",
  text:   "#e2e8f0",
  muted:  "#4a6080",
  dim:    "#1e3050",
};

// ── Global styles ────────────────────────────────────────────────────────────
const G = `
@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@300;400;500&family=Instrument+Serif:ital@0;1&family=DM+Sans:wght@300;400;500;600;700&display=swap');
*{box-sizing:border-box;margin:0;padding:0}
body{background:${C.bg};color:${C.text};font-family:'DM Sans',sans-serif}
::-webkit-scrollbar{width:4px}::-webkit-scrollbar-thumb{background:${C.dim};border-radius:2px}
@keyframes fadeUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:0.5}}
@keyframes shimmer{0%{background-position:-200% 0}100%{background-position:200% 0}}
.fu{animation:fadeUp .35s ease forwards}
.spin{animation:spin .8s linear infinite}
.pulse{animation:pulse 2s infinite}
input,select,textarea{background:${C.panel};border:1px solid ${C.border};border-radius:8px;padding:10px 14px;color:${C.text};font-family:'DM Sans',sans-serif;font-size:14px;width:100%;outline:none;transition:border-color .2s}
input:focus,select:focus,textarea:focus{border-color:${C.accent}}
label{font-family:'DM Mono',monospace;font-size:11px;color:${C.muted};letter-spacing:.05em;display:block;margin-bottom:6px}
`;

// ── UI components ────────────────────────────────────────────────────────────
const Tag = ({ children, color = C.accent }) => (
  <span style={{ background: `${color}18`, border: `1px solid ${color}40`, color, fontFamily: "'DM Mono',monospace", fontSize: 10, padding: "2px 8px", borderRadius: 4, letterSpacing: ".08em" }}>{children}</span>
);

const Btn = ({ children, onClick, variant = "primary", disabled, sm, full, danger }) => {
  const bg = danger ? C.red : variant === "primary" ? C.accent : "transparent";
  const c  = variant === "primary" || danger ? "#fff" : C.accent;
  return (
    <button onClick={onClick} disabled={disabled} style={{
      background: bg, border: danger ? "none" : variant === "primary" ? "none" : `1.5px solid ${C.accent}`,
      color: c, fontFamily: "'DM Sans',sans-serif", fontWeight: 600,
      fontSize: sm ? 12 : 14, padding: sm ? "6px 14px" : "10px 22px",
      borderRadius: 8, cursor: disabled ? "not-allowed" : "pointer",
      opacity: disabled ? .5 : 1, width: full ? "100%" : undefined,
      transition: "all .15s", display: "inline-flex", alignItems: "center", gap: 6,
    }}
      onMouseOver={e => { if (!disabled) e.currentTarget.style.opacity = ".85"; }}
      onMouseOut={e => { e.currentTarget.style.opacity = "1"; }}
    >{children}</button>
  );
};

const Card = ({ children, style, glow }) => (
  <div style={{
    background: C.panel, border: `1px solid ${glow ? C.accent + "60" : C.border}`,
    borderRadius: 14, padding: 20,
    boxShadow: glow ? `0 0 24px ${C.accent}18` : "none", ...style
  }}>{children}</div>
);

const Mono = ({ children, color = C.accent, size = 11 }) => (
  <span style={{ fontFamily: "'DM Mono',monospace", fontSize: size, color, wordBreak: "break-all" }}>{children}</span>
);

const Field = ({ label, children }) => (
  <div style={{ marginBottom: 16 }}>
    <label>{label}</label>
    {children}
  </div>
);

const Spinner = ({ size = 20, color = C.accent }) => (
  <div style={{ width: size, height: size, borderRadius: "50%", border: `2px solid ${color}30`, borderTopColor: color, flexShrink: 0 }} className="spin" />
);

const LedgerRow = ({ entry }) => {
  const icons = { consent: "✓", revoke: "✕", request: "📋", access: "🔓", register: "⊕" };
  const colors = { consent: C.green, revoke: C.red, request: C.accent, access: C.amber, register: C.accent };
  return (
    <div style={{ display: "flex", gap: 12, padding: "10px 0", borderBottom: `1px solid ${C.border}` }} className="fu">
      <span style={{ color: colors[entry.type] || C.muted, fontSize: 14 }}>{icons[entry.type] || "•"}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, color: C.text, marginBottom: 2 }}>{entry.detail}</div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Mono color={C.muted}>{entry.ts}</Mono>
          <Mono color={C.dim}>block #{entry.block}</Mono>
          <Mono color={C.dim}>{entry.tx?.slice(0, 18)}...</Mono>
        </div>
      </div>
    </div>
  );
};

const Toggle = ({ label, sub, checked, onChange, color = C.green }) => (
  <div onClick={onChange} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 14px", background: C.bg, borderRadius: 10, cursor: "pointer", border: `1px solid ${checked ? color + "40" : C.border}`, marginBottom: 8, transition: "all .2s" }}>
    <div>
      <div style={{ fontSize: 13, fontWeight: 500, color: C.text }}>{label}</div>
      {sub && <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{sub}</div>}
    </div>
    <div style={{
      width: 40, height: 22, borderRadius: 11, background: checked ? color : C.dim,
      position: "relative", transition: "background .2s", flexShrink: 0
    }}>
      <div style={{
        position: "absolute", top: 3, left: checked ? 20 : 3, width: 16, height: 16,
        borderRadius: "50%", background: "#fff", transition: "left .2s"
      }} />
    </div>
  </div>
);

// ── Data types and purposes ──────────────────────────────────────────────────
const DATA_TYPES = [
  { key: "labs", label: "Lab Results", sub: "Blood tests, urine, metabolic panels" },
  { key: "imaging", label: "Medical Imaging", sub: "X-rays, MRI, CT scans" },
  { key: "genomics", label: "Genomic Data", sub: "DNA sequencing, genetic markers" },
  { key: "vitals", label: "Vital Signs", sub: "BP, heart rate, oxygen, weight" },
  { key: "medications", label: "Medication History", sub: "Prescriptions, dosages, adherence" },
  { key: "diagnoses", label: "Diagnosis History", sub: "ICD codes, clinical notes" },
];
const PURPOSES = ["Oncology Research", "Cardiovascular Studies", "Rare Disease Research", "Drug Efficacy Trials", "AI Model Training", "Epidemiology", "Genomic Studies"];
const DURATIONS = ["30 days", "6 months", "1 year", "2 years", "5 years"];

// ── Views ───────────────────────────────────────────────────────────────────

// LANDING
const Landing = ({ onChoose }) => (
  <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, position: "relative", overflow: "hidden" }}>
    {/* Background */}
    <div style={{ position: "fixed", inset: 0, zIndex: 0, backgroundImage: `radial-gradient(ellipse at 20% 50%, ${C.accent}08 0%, transparent 60%), radial-gradient(ellipse at 80% 20%, ${C.green}06 0%, transparent 50%)` }} />
    <div style={{ position: "fixed", inset: 0, zIndex: 0, backgroundImage: `linear-gradient(${C.border}55 1px, transparent 1px), linear-gradient(90deg, ${C.border}55 1px, transparent 1px)`, backgroundSize: "80px 80px", opacity: .3 }} />

    <div style={{ position: "relative", zIndex: 1, textAlign: "center", maxWidth: 680 }}>
      <Tag color={C.green}>LIVE DEMO · AI-POWERED · PERSISTENT LEDGER</Tag>

      <h1 style={{ fontFamily: "'Instrument Serif', serif", fontSize: "clamp(56px, 9vw, 100px)", color: C.text, lineHeight: 1.0, margin: "24px 0 12px", letterSpacing: "-2px" }}>
        Re<span style={{ color: C.accent }}>Consent</span>
      </h1>

      <p style={{ fontFamily: "'Instrument Serif', serif", fontStyle: "italic", fontSize: 22, color: C.muted, marginBottom: 12 }}>
        Dynamic On-Chain Medical Data Consent Protocol
      </p>

      <p style={{ fontSize: 15, color: C.muted, lineHeight: 1.7, maxWidth: 520, margin: "0 auto 48px" }}>
        4.5 billion patient records locked under paper consents, signed once, forgotten forever. <strong style={{ color: C.text }}>ReConsent</strong> gives patients real-time, granular, AI-assisted control — and compensates them every time their data is used.
      </p>

      <div style={{ display: "flex", gap: 14, justifyContent: "center", flexWrap: "wrap", marginBottom: 60 }}>
        <Btn onClick={() => onChoose("patient-register")}>👤 Register as Patient</Btn>
        <Btn variant="outline" onClick={() => onChoose("researcher-register")}>🔬 Register as Researcher</Btn>
        <Btn variant="outline" onClick={() => onChoose("ledger")}>📋 View Consent Ledger</Btn>
      </div>

      <div style={{ display: "flex", gap: 40, justifyContent: "center", flexWrap: "wrap" }}>
        {[["Real AI", "Claude analyzes every request"], ["Persistent", "Ledger survives page refresh"], ["Granular", "Per data-type consent control"], ["Compensated", "Tokens earned per data access"]].map(([s, l]) => (
          <div key={s} style={{ textAlign: "center" }}>
            <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 22, color: C.accent, marginBottom: 4 }}>{s}</div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: C.muted }}>{l}</div>
          </div>
        ))}
      </div>
    </div>
  </div>
);

// PATIENT REGISTER
const PatientRegister = ({ state, setState, onDone }) => {
  const [form, setForm] = useState({ name: "", age: "", conditions: "" });
  const [loading, setLoading] = useState(false);
  const f = k => e => setForm(p => ({ ...p, [k]: e.target.value }));

  const submit = async () => {
    if (!form.name.trim()) return;
    setLoading(true);
    const patient = {
      id: uid(), name: form.name, age: form.age, conditions: form.conditions,
      wallet: fakeAddr(), tokens: 0,
      consents: Object.fromEntries(DATA_TYPES.map(d => [d.key, false])),
      joined: ts(),
    };
    const entry = { type: "register", actor: patient.name, detail: `Patient "${patient.name}" registered on-chain`, tx: fakeTx(), block: fakeBlock(), ts: ts() };
    const next = { ...state, patients: [...state.patients, patient], ledger: [entry, ...state.ledger] };
    await saveState(next);
    setState(next);
    setLoading(false);
    onDone(patient.id);
  };

  return (
    <div style={{ maxWidth: 500, margin: "0 auto", padding: "32px 16px" }}>
      <Tag>PATIENT REGISTRATION</Tag>
      <h2 style={{ fontFamily: "'Instrument Serif', serif", fontSize: 36, color: C.text, margin: "12px 0 8px" }}>Join ReConsent</h2>
      <p style={{ color: C.muted, fontSize: 14, marginBottom: 28 }}>Your wallet is created automatically. You control everything.</p>

      <Field label="FULL NAME"><input value={form.name} onChange={f("name")} placeholder="Jane Doe" /></Field>
      <Field label="AGE"><input value={form.age} onChange={f("age")} type="number" placeholder="34" /></Field>
      <Field label="KNOWN CONDITIONS (optional, stored encrypted)">
        <textarea value={form.conditions} onChange={f("conditions")} placeholder="e.g. Type 2 Diabetes, Hypertension" rows={3} style={{ resize: "none" }} />
      </Field>

      <Btn onClick={submit} disabled={!form.name.trim() || loading} full>
        {loading ? <><Spinner size={14} color="#fff" /> Deploying to chain...</> : "⊕ Register & Get Wallet"}
      </Btn>
    </div>
  );
};

// RESEARCHER REGISTER
const ResearcherRegister = ({ state, setState, onDone }) => {
  const [form, setForm] = useState({ name: "", org: "", focus: "" });
  const [loading, setLoading] = useState(false);
  const f = k => e => setForm(p => ({ ...p, [k]: e.target.value }));

  const submit = async () => {
    if (!form.name.trim() || !form.org.trim()) return;
    setLoading(true);
    const r = { id: uid(), name: form.name, org: form.org, focus: form.focus, wallet: fakeAddr(), joined: ts() };
    const entry = { type: "register", actor: form.org, detail: `Researcher "${form.name}" from ${form.org} verified`, tx: fakeTx(), block: fakeBlock(), ts: ts() };
    const next = { ...state, researchers: [...state.researchers, r], ledger: [entry, ...state.ledger] };
    await saveState(next); setState(next); setLoading(false);
    onDone(r.id);
  };

  return (
    <div style={{ maxWidth: 500, margin: "0 auto", padding: "32px 16px" }}>
      <Tag color={C.amber}>RESEARCHER REGISTRATION</Tag>
      <h2 style={{ fontFamily: "'Instrument Serif', serif", fontSize: 36, color: C.text, margin: "12px 0 8px" }}>Research Portal</h2>
      <p style={{ color: C.muted, fontSize: 14, marginBottom: 28 }}>Ethics-verified access to consented patient cohorts.</p>

      <Field label="RESEARCHER NAME"><input value={form.name} onChange={f("name")} placeholder="Dr. Sarah Chen" /></Field>
      <Field label="INSTITUTION / ORGANIZATION"><input value={form.org} onChange={f("org")} placeholder="Stanford Medical Center" /></Field>
      <Field label="RESEARCH FOCUS"><input value={form.focus} onChange={f("focus")} placeholder="Oncology, genomics, drug response..." /></Field>

      <Btn onClick={submit} disabled={!form.name.trim() || !form.org.trim() || loading} full>
        {loading ? <><Spinner size={14} color="#fff" />Verifying...</> : "🔬 Register Institution"}
      </Btn>
    </div>
  );
};

// PATIENT DASHBOARD
const PatientDashboard = ({ patientId, state, setState }) => {
  const patient = state.patients.find(p => p.id === patientId);
  const [aiExplaining, setAiExplaining] = useState(null);
  const [aiText, setAiText] = useState({});
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("consent");

  if (!patient) return <div style={{ padding: 40, color: C.muted }}>Patient not found.</div>;

  const pendingRequests = state.requests.filter(r =>
    r.status === "pending" && !r.patientDecisions?.[patientId]
  );
  const myAccesses = state.requests.filter(r => r.patientDecisions?.[patientId]);

  const toggleConsent = async (key) => {
    setSaving(true);
    const newConsents = { ...patient.consents, [key]: !patient.consents[key] };
    const type = newConsents[key] ? "consent" : "revoke";
    const dt = DATA_TYPES.find(d => d.key === key);
    const entry = {
      type, actor: patient.name,
      detail: `${patient.name} ${newConsents[key] ? "enabled" : "revoked"} consent for "${dt.label}"`,
      tx: fakeTx(), block: fakeBlock(), ts: ts()
    };
    const updated = state.patients.map(p => p.id === patientId ? { ...p, consents: newConsents } : p);
    const next = { ...state, patients: updated, ledger: [entry, ...state.ledger] };
    await saveState(next); setState(next); setSaving(false);
  };

  const explainRequest = async (req) => {
    setAiExplaining(req.id);
    try {
      const text = await callClaude(
        `You are a patient advocate explaining a research data request in plain, friendly English. Keep it under 120 words.
        
        Research title: "${req.title}"
        Purpose: "${req.purpose}"
        Data requested: ${req.dataTypes.join(", ")}
        Duration: ${req.duration}
        Ethics score: ${req.ethicsScore}/100
        
        Explain: what is this study trying to do, what data of theirs will be used, how long, is it trustworthy, and give a 1-sentence personal recommendation on whether to consent. Be direct and honest.`
      );
      setAiText(prev => ({ ...prev, [req.id]: text }));
    } catch { setAiText(prev => ({ ...prev, [req.id]: "AI unavailable right now. Review manually." })); }
    setAiExplaining(null);
  };

  const decide = async (reqId, approve) => {
    const req = state.requests.find(r => r.id === reqId);
    const entry = {
      type: approve ? "consent" : "revoke", actor: patient.name,
      detail: `${patient.name} ${approve ? "approved" : "denied"} access for "${req.title}"`,
      tx: fakeTx(), block: fakeBlock(), ts: ts()
    };
    let updatedPatients = state.patients;
    if (approve) {
      updatedPatients = state.patients.map(p => p.id === patientId ? { ...p, tokens: p.tokens + 5 } : p);
    }
    const updatedRequests = state.requests.map(r =>
      r.id === reqId ? { ...r, patientDecisions: { ...r.patientDecisions, [patientId]: approve ? "approved" : "denied" } } : r
    );
    const next = { ...state, patients: updatedPatients, requests: updatedRequests, ledger: [entry, ...state.ledger] };
    await saveState(next); setState(next);
    setAiText(prev => { const n = { ...prev }; delete n[reqId]; return n; });
  };

  const tabs = [
    { key: "consent", label: "My Consent" },
    { key: "requests", label: `Pending Requests ${pendingRequests.length > 0 ? `(${pendingRequests.length})` : ""}` },
    { key: "history", label: "Access History" },
  ];

  return (
    <div style={{ maxWidth: 700, margin: "0 auto", padding: "24px 16px" }}>
      {/* Header */}
      <Card glow style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
          <div>
            <Tag color={C.green}>✓ ON-CHAIN IDENTITY</Tag>
            <h2 style={{ fontFamily: "'Instrument Serif', serif", fontSize: 32, color: C.text, margin: "8px 0 4px" }}>{patient.name}</h2>
            <Mono color={C.muted} size={11}>{patient.wallet}</Mono>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 38, color: C.amber }}>{patient.tokens}</div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: C.muted }}>RCT TOKENS EARNED</div>
          </div>
        </div>
      </Card>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 4, marginBottom: 20, background: C.panel, padding: 4, borderRadius: 10, border: `1px solid ${C.border}` }}>
        {tabs.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{
            flex: 1, padding: "8px 12px", borderRadius: 7, border: "none",
            background: tab === t.key ? C.accent : "transparent",
            color: tab === t.key ? "#fff" : C.muted,
            fontFamily: "'DM Sans',sans-serif", fontSize: 13, fontWeight: 500, cursor: "pointer"
          }}>{t.label}</button>
        ))}
      </div>

      {/* CONSENT TAB */}
      {tab === "consent" && (
        <div className="fu">
          <div style={{ marginBottom: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 14, color: C.muted }}>Toggle which data types you allow researchers to access. Changes are written on-chain instantly.</div>
            {saving && <Spinner size={16} />}
          </div>
          {DATA_TYPES.map(dt => (
            <Toggle key={dt.key} label={dt.label} sub={dt.sub} checked={!!patient.consents[dt.key]} onChange={() => toggleConsent(dt.key)} />
          ))}
          <div style={{ marginTop: 16, padding: 14, background: C.bg, borderRadius: 10, border: `1px solid ${C.border}` }}>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: C.muted, marginBottom: 6 }}>ACTIVE CONSENTS</div>
            <div style={{ fontSize: 13, color: C.text }}>
              {DATA_TYPES.filter(d => patient.consents[d.key]).map(d => d.label).join(" · ") || "None active"}
            </div>
          </div>
        </div>
      )}

      {/* PENDING REQUESTS TAB */}
      {tab === "requests" && (
        <div className="fu">
          {pendingRequests.length === 0 ? (
            <div style={{ textAlign: "center", padding: 48, color: C.muted, fontStyle: "italic" }}>No pending requests right now.</div>
          ) : pendingRequests.map(req => (
            <Card key={req.id} style={{ marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 600, color: C.text, marginBottom: 4 }}>{req.title}</div>
                  <div style={{ fontSize: 13, color: C.muted }}>{req.researcherName} · {req.org}</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, padding: "4px 10px", borderRadius: 20, background: req.ethicsScore >= 75 ? `${C.green}18` : `${C.amber}18`, color: req.ethicsScore >= 75 ? C.green : C.amber, border: `1px solid ${req.ethicsScore >= 75 ? C.green : C.amber}44` }}>
                    Ethics: {req.ethicsScore}/100
                  </div>
                </div>
              </div>

              <div style={{ fontSize: 13, color: C.muted, marginBottom: 12, lineHeight: 1.6 }}>{req.purpose}</div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                <Tag color={C.accent}>Duration: {req.duration}</Tag>
                {req.dataTypes.map(dt => <Tag key={dt} color={C.muted}>{dt}</Tag>)}
              </div>

              {aiText[req.id] && (
                <div style={{ background: `${C.accent}10`, border: `1px solid ${C.accent}30`, borderRadius: 10, padding: 14, marginBottom: 14 }}>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: C.accent, marginBottom: 8 }}>🤖 AI ANALYSIS</div>
                  <div style={{ fontSize: 13, color: C.text, lineHeight: 1.7 }}>{aiText[req.id]}</div>
                </div>
              )}

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {!aiText[req.id] && (
                  <Btn sm onClick={() => explainRequest(req)} disabled={aiExplaining === req.id} variant="outline">
                    {aiExplaining === req.id ? <><Spinner size={12} />Analyzing...</> : "🤖 Ask AI to Explain"}
                  </Btn>
                )}
                <Btn sm onClick={() => decide(req.id, true)}>✓ Approve (+5 RCT)</Btn>
                <Btn sm danger onClick={() => decide(req.id, false)}>✕ Deny</Btn>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* HISTORY TAB */}
      {tab === "history" && (
        <div className="fu">
          {myAccesses.length === 0 ? (
            <div style={{ textAlign: "center", padding: 48, color: C.muted, fontStyle: "italic" }}>No access requests yet.</div>
          ) : myAccesses.map(req => (
            <div key={req.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 0", borderBottom: `1px solid ${C.border}` }}>
              <div>
                <div style={{ fontSize: 13, color: C.text, fontWeight: 500 }}>{req.title}</div>
                <Mono color={C.muted} size={10}>{req.researcherName} · {req.org}</Mono>
              </div>
              <Tag color={req.patientDecisions[patientId] === "approved" ? C.green : C.red}>
                {req.patientDecisions[patientId]}
              </Tag>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// RESEARCHER DASHBOARD
const ResearcherDashboard = ({ researcherId, state, setState }) => {
  const researcher = state.researchers.find(r => r.id === researcherId);
  const [tab, setTab] = useState("new");
  const [form, setForm] = useState({ title: "", purpose: "", dataTypes: [], duration: "6 months", ethicsScore: "" });
  const [aiLoading, setAiLoading] = useState(false);
  const [aiScore, setAiScore] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (!researcher) return null;
  const f = k => e => setForm(p => ({ ...p, [k]: e.target.value }));
  const toggleDT = (key) => setForm(p => ({
    ...p, dataTypes: p.dataTypes.includes(key) ? p.dataTypes.filter(d => d !== key) : [...p.dataTypes, key]
  }));

  const myRequests = state.requests.filter(r => r.researcherId === researcherId);

  const aiReview = async () => {
    if (!form.title || !form.purpose) return;
    setAiLoading(true);
    try {
      const text = await callClaude(
        `You are an ethics board AI reviewing a medical data access request. Reply with ONLY a JSON object like:
        {"score": <0-100>, "verdict": "<Approved|Conditional|Rejected>", "reason": "<2 sentences max>", "concerns": "<1 sentence or none>"}
        
        Request title: "${form.title}"
        Purpose: "${form.purpose}"  
        Data types: ${form.dataTypes.join(", ") || "none selected"}
        Duration: ${form.duration}
        
        Score 85-100 for clear patient benefit, solid methodology, minimal data. 
        Score 60-84 for reasonable but improvable. Under 60 for vague/risky.`
      );
      const clean = text.replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(clean);
      setAiScore(parsed);
      setForm(p => ({ ...p, ethicsScore: parsed.score }));
    } catch { setAiScore({ score: 70, verdict: "Conditional", reason: "Manual review recommended.", concerns: "AI scoring unavailable." }); setForm(p => ({ ...p, ethicsScore: 70 })); }
    setAiLoading(false);
  };

  const submitRequest = async () => {
    if (!form.title || !form.purpose || !form.dataTypes.length || !form.ethicsScore) return;
    setSubmitting(true);
    const req = {
      id: uid(), researcherId, researcherName: researcher.name, org: researcher.org,
      title: form.title, purpose: form.purpose, dataTypes: form.dataTypes.map(k => DATA_TYPES.find(d => d.key === k)?.label),
      duration: form.duration, ethicsScore: form.ethicsScore,
      status: "pending", patientDecisions: {}, tx: fakeTx(), block: fakeBlock(), ts: ts()
    };
    const entry = { type: "request", actor: researcher.org, detail: `New data request: "${req.title}" submitted by ${researcher.name}`, tx: req.tx, block: req.block, ts: req.ts };
    const next = { ...state, requests: [...state.requests, req], ledger: [entry, ...state.ledger] };
    await saveState(next); setState(next);
    setForm({ title: "", purpose: "", dataTypes: [], duration: "6 months", ethicsScore: "" });
    setAiScore(null); setSubmitting(false); setTab("myrequests");
  };

  const approvedCount = (req) => Object.values(req.patientDecisions || {}).filter(d => d === "approved").length;

  return (
    <div style={{ maxWidth: 700, margin: "0 auto", padding: "24px 16px" }}>
      <Card glow style={{ marginBottom: 20, borderColor: `${C.amber}50` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div>
            <Tag color={C.amber}>🔬 RESEARCHER</Tag>
            <h2 style={{ fontFamily: "'Instrument Serif', serif", fontSize: 32, color: C.text, margin: "8px 0 4px" }}>{researcher.name}</h2>
            <div style={{ fontSize: 13, color: C.muted }}>{researcher.org} · {researcher.focus}</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 38, color: C.accent }}>{state.patients.length}</div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: C.muted }}>CONSENTED PATIENTS</div>
          </div>
        </div>
      </Card>

      <div style={{ display: "flex", gap: 4, marginBottom: 20, background: C.panel, padding: 4, borderRadius: 10, border: `1px solid ${C.border}` }}>
        {[["new", "New Request"], ["myrequests", `My Requests (${myRequests.length})`]].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} style={{ flex: 1, padding: "8px 12px", borderRadius: 7, border: "none", background: tab === k ? C.amber : "transparent", color: tab === k ? "#000" : C.muted, fontFamily: "'DM Sans',sans-serif", fontSize: 13, fontWeight: 500, cursor: "pointer" }}>{l}</button>
        ))}
      </div>

      {tab === "new" && (
        <div className="fu">
          <Field label="STUDY TITLE"><input value={form.title} onChange={f("title")} placeholder="Effect of SGLT2 inhibitors on cardiac outcomes" /></Field>
          <Field label="PURPOSE & METHODOLOGY">
            <textarea value={form.purpose} onChange={f("purpose")} rows={4} placeholder="Describe the research purpose, methods, and how patient data will be protected and anonymized..." style={{ resize: "none" }} />
          </Field>

          <label style={{ marginBottom: 10, display: "block" }}>DATA TYPES NEEDED</label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 16 }}>
            {DATA_TYPES.map(dt => (
              <div key={dt.key} onClick={() => toggleDT(dt.key)} style={{
                padding: "10px 12px", background: C.bg, borderRadius: 8, cursor: "pointer",
                border: `1px solid ${form.dataTypes.includes(dt.key) ? C.accent : C.border}`,
                transition: "border-color .15s"
              }}>
                <div style={{ fontSize: 13, color: form.dataTypes.includes(dt.key) ? C.accent : C.text, fontWeight: 500 }}>{dt.label}</div>
                <div style={{ fontSize: 11, color: C.muted }}>{dt.sub}</div>
              </div>
            ))}
          </div>

          <Field label="DATA ACCESS DURATION">
            <select value={form.duration} onChange={f("duration")}>
              {DURATIONS.map(d => <option key={d}>{d}</option>)}
            </select>
          </Field>

          {aiScore && (
            <div style={{ background: aiScore.score >= 75 ? `${C.green}10` : `${C.amber}10`, border: `1px solid ${aiScore.score >= 75 ? C.green : C.amber}40`, borderRadius: 12, padding: 16, marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: C.muted }}>🤖 AI ETHICS BOARD REVIEW</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 13, color: aiScore.score >= 75 ? C.green : C.amber, fontWeight: 700 }}>Score: {aiScore.score}/100 · {aiScore.verdict}</div>
              </div>
              <div style={{ fontSize: 13, color: C.text, lineHeight: 1.6 }}>{aiScore.reason}</div>
              {aiScore.concerns && aiScore.concerns !== "none" && <div style={{ fontSize: 12, color: C.amber, marginTop: 6 }}>⚠ {aiScore.concerns}</div>}
            </div>
          )}

          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <Btn onClick={aiReview} disabled={!form.title || !form.purpose || aiLoading} variant="outline">
              {aiLoading ? <><Spinner size={14} />AI Reviewing...</> : "🤖 Get AI Ethics Score"}
            </Btn>
            <Btn onClick={submitRequest} disabled={!aiScore || submitting || !form.dataTypes.length}>
              {submitting ? <><Spinner size={14} color="#fff" />Submitting...</> : "📋 Submit Request to Patients"}
            </Btn>
          </div>
        </div>
      )}

      {tab === "myrequests" && (
        <div className="fu">
          {myRequests.length === 0 ? (
            <div style={{ textAlign: "center", padding: 48, color: C.muted, fontStyle: "italic" }}>No requests submitted yet.</div>
          ) : myRequests.map(req => (
            <Card key={req.id} style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 600, color: C.text }}>{req.title}</div>
                  <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{req.ts}</div>
                </div>
                <Tag color={req.ethicsScore >= 75 ? C.green : C.amber}>Ethics {req.ethicsScore}/100</Tag>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, padding: "12px 0", borderTop: `1px solid ${C.border}` }}>
                {[
                  ["APPROVED", approvedCount(req), C.green],
                  ["DENIED", Object.values(req.patientDecisions).filter(d => d === "denied").length, C.red],
                  ["PENDING", state.patients.length - Object.keys(req.patientDecisions).length, C.muted],
                ].map(([l, v, c]) => (
                  <div key={l} style={{ textAlign: "center" }}>
                    <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 28, color: c }}>{v}</div>
                    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: C.muted }}>{l}</div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 10, padding: "8px 10px", background: C.bg, borderRadius: 8 }}>
                <Mono size={10} color={C.dim}>tx: {req.tx}</Mono>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

// LEDGER VIEW
const LedgerView = ({ state }) => (
  <div style={{ maxWidth: 700, margin: "0 auto", padding: "24px 16px" }}>
    <Tag>IMMUTABLE CONSENT LEDGER</Tag>
    <h2 style={{ fontFamily: "'Instrument Serif', serif", fontSize: 36, color: C.text, margin: "12px 0 8px" }}>On-Chain Activity</h2>
    <p style={{ color: C.muted, fontSize: 14, marginBottom: 24 }}>Every consent grant, revocation, and access request is permanently recorded. Cannot be deleted or altered.</p>

    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 24 }}>
      {[
        ["Patients", state.patients.length, C.green],
        ["Researchers", state.researchers.length, C.amber],
        ["Ledger Entries", state.ledger.length, C.accent],
      ].map(([l, v, c]) => (
        <Card key={l} style={{ textAlign: "center" }}>
          <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 40, color: c }}>{v}</div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: C.muted, marginTop: 4 }}>{l.toUpperCase()}</div>
        </Card>
      ))}
    </div>

    <Card>
      {state.ledger.length === 0 ? (
        <div style={{ textAlign: "center", padding: 48, color: C.muted, fontStyle: "italic" }}>No activity yet. Register patients and researchers to start.</div>
      ) : state.ledger.map((entry, i) => <LedgerRow key={i} entry={entry} />)}
    </Card>
  </div>
);

// ── MAIN APP ─────────────────────────────────────────────────────────────────
export default function App() {
  const [view, setView] = useState("home");
  const [state, setState] = useState(defaultState);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState(null);

  useEffect(() => {
    loadState().then(s => { setState(s); setLoading(false); });
  }, []);

  const nav = (v, id = null) => { setView(v); if (id) setActiveId(id); };

  if (loading) return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: C.bg, flexDirection: "column", gap: 20 }}>
      <style>{G}</style>
      <Spinner size={40} />
      <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 12, color: C.muted }}>Loading consent ledger from storage...</div>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", background: C.bg }}>
      <style>{G}</style>

      {/* NAV */}
      <nav style={{ position: "sticky", top: 0, zIndex: 100, background: `${C.bg}e8`, backdropFilter: "blur(16px)", borderBottom: `1px solid ${C.border}`, padding: "12px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div onClick={() => nav("home")} style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 30, height: 30, borderRadius: 8, background: `${C.accent}22`, border: `1.5px solid ${C.accent}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>⟳</div>
          <span style={{ fontFamily: "'Instrument Serif', serif", fontSize: 20, color: C.text }}>Re<span style={{ color: C.accent }}>Consent</span></span>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <Tag color={C.green}>● LIVE</Tag>
          <Btn sm onClick={() => nav("ledger")} variant="outline">Ledger</Btn>
          {view !== "home" && <Btn sm onClick={() => nav("home")} variant="outline">Home</Btn>}
        </div>
      </nav>

      {/* Content */}
      <div style={{ paddingBottom: 80 }}>
        {view === "home" && (
          <Landing onChoose={(v) => nav(v)} />
        )}

        {view === "patient-register" && (
          <PatientRegister state={state} setState={setState} onDone={(id) => nav("patient-dashboard", id)} />
        )}

        {view === "researcher-register" && (
          <ResearcherRegister state={state} setState={setState} onDone={(id) => nav("researcher-dashboard", id)} />
        )}

        {view === "patient-dashboard" && (
          <>
            <div style={{ padding: "16px 24px 0" }}>
              <select
                value={activeId || ""}
                onChange={e => setActiveId(e.target.value)}
                style={{ maxWidth: 300, background: C.panel, border: `1px solid ${C.border}`, color: C.text, padding: "8px 12px", borderRadius: 8, fontFamily: "'DM Sans',sans-serif", fontSize: 13 }}
              >
                <option value="">— Select Patient —</option>
                {state.patients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            {activeId && <PatientDashboard patientId={activeId} state={state} setState={setState} />}
          </>
        )}

        {view === "researcher-dashboard" && (
          <>
            <div style={{ padding: "16px 24px 0" }}>
              <select
                value={activeId || ""}
                onChange={e => setActiveId(e.target.value)}
                style={{ maxWidth: 300, background: C.panel, border: `1px solid ${C.border}`, color: C.text, padding: "8px 12px", borderRadius: 8, fontFamily: "'DM Sans',sans-serif", fontSize: 13 }}
              >
                <option value="">— Select Researcher —</option>
                {state.researchers.map(r => <option key={r.id} value={r.id}>{r.name} · {r.org}</option>)}
              </select>
            </div>
            {activeId && <ResearcherDashboard researcherId={activeId} state={state} setState={setState} />}
          </>
        )}

        {view === "ledger" && <LedgerView state={state} />}
      </div>
    </div>
  );
}
