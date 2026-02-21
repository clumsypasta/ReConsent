import { useState, useEffect, useCallback, useRef } from "react";

// ── Fake chain helpers ──────────────────────────────────────────────────────
const rh = (n) => [...Array(n)].map(() => Math.floor(Math.random() * 16).toString(16)).join("");
const fakeTx = () => `0x${rh(64)}`;
const fakeAddr = () => `0x${rh(40)}`;
const fakeBlock = () => (40000000 + Math.floor(Math.random() * 999999)).toString();
const ts = () => new Date().toLocaleString();
const uid = () => rh(8);

// ── Storage helpers ─────────────────────────────────────────────────────────
const STORE_KEY = "reconsent_v2";
const defaultState = {
  patients: [],
  researchers: [],
  requests: [],
  ledger: [],
  redemptions: [],
  trialInterests: [],
};

async function loadState() {
  try {
    const r = await window.storage.get(STORE_KEY);
    return r ? JSON.parse(r.value) : defaultState;
  } catch { return defaultState; }
}
async function saveState(s) {
  try { await window.storage.set(STORE_KEY, JSON.stringify(s)); } catch { }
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
  bg: "#06090f", panel: "#0b1120", border: "#1a2540",
  accent: "#3b82f6", accentHover: "#60a5fa",
  green: "#22c55e", amber: "#f59e0b", red: "#ef4444",
  purple: "#a855f7", cyan: "#06b6d4", pink: "#ec4899",
  text: "#e2e8f0", muted: "#4a6080", dim: "#1e3050",
};

// ── Global styles ───────────────────────────────────────────────────────────
const G = `
@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@300;400;500&family=Instrument+Serif:ital@0;1&family=DM+Sans:wght@300;400;500;600;700&display=swap');
*{box-sizing:border-box;margin:0;padding:0}
body{background:${C.bg};color:${C.text};font-family:'DM Sans',sans-serif}
::-webkit-scrollbar{width:4px}::-webkit-scrollbar-thumb{background:${C.dim};border-radius:2px}
@keyframes fadeUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:0.5}}
@keyframes shimmer{0%{background-position:-200% 0}100%{background-position:200% 0}}
@keyframes slideIn{from{opacity:0;transform:translateX(100%)}to{opacity:1;transform:translateX(0)}}
@keyframes slideOut{from{opacity:1;transform:translateX(0)}to{opacity:0;transform:translateX(100%)}}
@keyframes countUp{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
.fu{animation:fadeUp .35s ease forwards}
.spin{animation:spin .8s linear infinite}
.pulse{animation:pulse 2s infinite}
input,select,textarea{background:${C.panel};border:1px solid ${C.border};border-radius:8px;padding:10px 14px;color:${C.text};font-family:'DM Sans',sans-serif;font-size:14px;width:100%;outline:none;transition:border-color .2s}
input:focus,select:focus,textarea:focus{border-color:${C.accent}}
label{font-family:'DM Mono',monospace;font-size:11px;color:${C.muted};letter-spacing:.05em;display:block;margin-bottom:6px}
input[type=range]{-webkit-appearance:none;background:${C.dim};height:6px;border:none;border-radius:3px;padding:0}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:18px;height:18px;border-radius:50%;background:${C.accent};cursor:pointer}
`;

// ── Data types (expanded to 12) ─────────────────────────────────────────────
const DATA_TYPES = [
  { key: "labs", label: "Lab Results", sub: "Blood tests, urine, metabolic panels", price: 3 },
  { key: "imaging", label: "Medical Imaging", sub: "X-rays, MRI, CT scans", price: 8 },
  { key: "genomics", label: "Genomic Data", sub: "DNA sequencing, genetic markers", price: 12 },
  { key: "vitals", label: "Vital Signs", sub: "BP, heart rate, oxygen, weight", price: 2 },
  { key: "medications", label: "Medication History", sub: "Prescriptions, dosages, adherence", price: 4 },
  { key: "diagnoses", label: "Diagnosis History", sub: "ICD codes, clinical notes", price: 5 },
  { key: "mental", label: "Mental Health Records", sub: "Therapy notes, psychiatric evaluations", price: 10 },
  { key: "surgical", label: "Surgical History", sub: "Procedures, outcomes, complications", price: 7 },
  { key: "allergies", label: "Allergy Data", sub: "Drug, food, environmental allergies", price: 3 },
  { key: "immunizations", label: "Immunization Records", sub: "Vaccines, boosters, schedules", price: 2 },
  { key: "reproductive", label: "Reproductive Health", sub: "Fertility, prenatal, hormonal data", price: 9 },
  { key: "emergency", label: "Emergency Records", sub: "ER visits, trauma, acute care", price: 6 },
];

const PURPOSES = ["Oncology Research", "Cardiovascular Studies", "Rare Disease Research", "Drug Efficacy Trials", "AI Model Training", "Epidemiology", "Genomic Studies", "Mental Health Research", "Pediatric Medicine", "Immunology"];
const DURATIONS = ["30 days", "6 months", "1 year", "2 years", "5 years"];

const REDEMPTION_OPTIONS = [
  { id: "copay", label: "Copay Credit", desc: "Apply toward your next medical copayment", cost: 10, icon: "💊" },
  { id: "labfee", label: "Lab Fee Waiver", desc: "Cover standard blood work and diagnostics", cost: 15, icon: "🧪" },
  { id: "telehealth", label: "Telehealth Session", desc: "One virtual consultation with a physician", cost: 20, icon: "📱" },
  { id: "trial", label: "Clinical Trial Priority", desc: "Staked access to matched clinical trials", cost: 50, icon: "🔬" },
  { id: "pharmacy", label: "Pharmacy Discount", desc: "15% off next prescription fill", cost: 8, icon: "💉" },
  { id: "wellness", label: "Wellness Program", desc: "Access to premium wellness platform for 30 days", cost: 12, icon: "🧘" },
];

const SAMPLE_TRIALS = [
  { id: "t1", title: "SGLT2 Inhibitor Cardiac Outcomes Study", institution: "Stanford Medical Center", phase: "Phase 3", compensation: "25 RCT + $200", conditions: ["diabetes", "hypertension", "cardiovascular"], dataReqs: ["labs", "vitals", "medications"] },
  { id: "t2", title: "Genomic Markers in Early-Onset Alzheimer's", institution: "Johns Hopkins", phase: "Phase 2", compensation: "40 RCT + $500", conditions: ["alzheimer", "neurological", "cognitive"], dataReqs: ["genomics", "diagnoses", "mental"] },
  { id: "t3", title: "Immunotherapy Response Prediction in NSCLC", institution: "Mayo Clinic", phase: "Phase 2", compensation: "35 RCT + $350", conditions: ["cancer", "lung", "oncology", "tumor"], dataReqs: ["genomics", "imaging", "labs"] },
  { id: "t4", title: "mRNA Vaccine Long-Term Immunity Tracking", institution: "Moderna Research", phase: "Phase 4", compensation: "15 RCT + $100", conditions: ["any"], dataReqs: ["immunizations", "labs", "vitals"] },
  { id: "t5", title: "Maternal Mental Health & Birth Outcomes", institution: "UCSF Medical", phase: "Phase 2", compensation: "30 RCT + $400", conditions: ["pregnancy", "depression", "anxiety", "reproductive"], dataReqs: ["reproductive", "mental", "vitals"] },
  { id: "t6", title: "AI-Assisted Rare Disease Phenotyping", institution: "NIH / NCATS", phase: "Phase 1", compensation: "50 RCT + $750", conditions: ["rare", "autoimmune", "genetic", "undiagnosed"], dataReqs: ["genomics", "diagnoses", "labs", "imaging"] },
];

// ── Toast system ────────────────────────────────────────────────────────────
let toastId = 0;
const toastColors = { success: C.green, info: C.accent, warning: C.amber, error: C.red, token: C.amber };

const ToastContainer = ({ toasts, onRemove }) => (
  <div style={{ position: "fixed", top: 70, right: 20, zIndex: 9999, display: "flex", flexDirection: "column", gap: 10, maxWidth: 360 }}>
    {toasts.map(t => (
      <div key={t.id} style={{
        background: C.panel, border: `1px solid ${(toastColors[t.type] || C.accent)}50`,
        borderLeft: `3px solid ${toastColors[t.type] || C.accent}`,
        borderRadius: 10, padding: "12px 16px", animation: t.removing ? "slideOut .3s ease forwards" : "slideIn .3s ease forwards",
        boxShadow: `0 8px 32px ${C.bg}cc`, display: "flex", gap: 10, alignItems: "flex-start",
      }}>
        <span style={{ fontSize: 18, flexShrink: 0 }}>{t.icon}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 2 }}>{t.title}</div>
          <div style={{ fontSize: 11, color: C.muted, lineHeight: 1.4 }}>{t.message}</div>
        </div>
        <span onClick={() => onRemove(t.id)} style={{ color: C.muted, cursor: "pointer", fontSize: 14, flexShrink: 0 }}>✕</span>
      </div>
    ))}
  </div>
);

// ── UI components ───────────────────────────────────────────────────────────
const Tag = ({ children, color = C.accent }) => (
  <span style={{ background: `${color}18`, border: `1px solid ${color}40`, color, fontFamily: "'DM Mono',monospace", fontSize: 10, padding: "2px 8px", borderRadius: 4, letterSpacing: ".08em" }}>{children}</span>
);

const Btn = ({ children, onClick, variant = "primary", disabled, sm, full, danger }) => {
  const bg = danger ? C.red : variant === "primary" ? C.accent : "transparent";
  const c = variant === "primary" || danger ? "#fff" : C.accent;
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

const StatBox = ({ label, value, color = C.accent, icon }) => (
  <Card style={{ textAlign: "center", flex: 1, minWidth: 120 }}>
    {icon && <div style={{ fontSize: 20, marginBottom: 4 }}>{icon}</div>}
    <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 32, color }} className="fu">{value}</div>
    <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: C.muted, marginTop: 4, letterSpacing: ".06em" }}>{label}</div>
  </Card>
);

const ProgressBar = ({ value, max, color = C.green, height = 6 }) => (
  <div style={{ background: C.dim, borderRadius: height / 2, height, width: "100%", overflow: "hidden" }}>
    <div style={{ background: color, height: "100%", width: `${Math.min((value / max) * 100, 100)}%`, borderRadius: height / 2, transition: "width .4s ease" }} />
  </div>
);

const TabBar = ({ tabs, active, onChange, color = C.accent }) => (
  <div style={{ display: "flex", gap: 4, marginBottom: 20, background: C.panel, padding: 4, borderRadius: 10, border: `1px solid ${C.border}`, flexWrap: "wrap" }}>
    {tabs.map(t => (
      <button key={t.key} onClick={() => onChange(t.key)} style={{
        flex: 1, padding: "8px 12px", borderRadius: 7, border: "none", minWidth: 80,
        background: active === t.key ? color : "transparent",
        color: active === t.key ? "#fff" : C.muted,
        fontFamily: "'DM Sans',sans-serif", fontSize: 12, fontWeight: 500, cursor: "pointer"
      }}>{t.label}</button>
    ))}
  </div>
);

const LedgerRow = ({ entry }) => {
  const icons = { consent: "✓", revoke: "✕", request: "📋", access: "🔓", register: "⊕", redeem: "🎁", trial: "🧬" };
  const colors = { consent: C.green, revoke: C.red, request: C.accent, access: C.amber, register: C.accent, redeem: C.purple, trial: C.cyan };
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
    <div style={{ width: 40, height: 22, borderRadius: 11, background: checked ? color : C.dim, position: "relative", transition: "background .2s", flexShrink: 0 }}>
      <div style={{ position: "absolute", top: 3, left: checked ? 20 : 3, width: 16, height: 16, borderRadius: "50%", background: "#fff", transition: "left .2s" }} />
    </div>
  </div>
);

// ── LANDING ─────────────────────────────────────────────────────────────────
const Landing = ({ onChoose, state }) => {
  const totalTokens = state.patients.reduce((s, p) => s + p.tokens, 0);
  const totalAccesses = state.requests.reduce((s, r) => s + Object.values(r.patientDecisions || {}).filter(d => d === "approved").length, 0);
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, position: "relative", overflow: "hidden" }}>
      <div style={{ position: "fixed", inset: 0, zIndex: 0, backgroundImage: `radial-gradient(ellipse at 20% 50%, ${C.accent}08 0%, transparent 60%), radial-gradient(ellipse at 80% 20%, ${C.green}06 0%, transparent 50%)` }} />
      <div style={{ position: "fixed", inset: 0, zIndex: 0, backgroundImage: `linear-gradient(${C.border}55 1px, transparent 1px), linear-gradient(90deg, ${C.border}55 1px, transparent 1px)`, backgroundSize: "80px 80px", opacity: .3 }} />

      <div style={{ position: "relative", zIndex: 1, textAlign: "center", maxWidth: 720 }}>
        <Tag color={C.green}>LIVE DEMO · AI-POWERED · PERSISTENT LEDGER</Tag>

        <h1 style={{ fontFamily: "'Instrument Serif', serif", fontSize: "clamp(56px, 9vw, 100px)", color: C.text, lineHeight: 1.0, margin: "24px 0 12px", letterSpacing: "-2px" }}>
          Re<span style={{ color: C.accent }}>Consent</span>
        </h1>

        <p style={{ fontFamily: "'Instrument Serif', serif", fontStyle: "italic", fontSize: 22, color: C.muted, marginBottom: 12 }}>
          Dynamic On-Chain Medical Data Consent Protocol
        </p>

        <p style={{ fontSize: 15, color: C.muted, lineHeight: 1.7, maxWidth: 520, margin: "0 auto 40px" }}>
          4.5 billion patient records locked under paper consents, signed once, forgotten forever. <strong style={{ color: C.text }}>ReConsent</strong> gives patients real-time, granular, AI-assisted control — and compensates them every time their data is used.
        </p>

        {/* Live Stats Ticker */}
        {(state.patients.length > 0 || state.ledger.length > 0) && (
          <div style={{ display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap", marginBottom: 36 }}>
            {[
              [state.patients.length, "PATIENTS", C.green],
              [totalTokens, "RCT DISTRIBUTED", C.amber],
              [totalAccesses, "DATA ACCESSES", C.accent],
              [state.ledger.length, "LEDGER ENTRIES", C.purple],
            ].map(([v, l, c]) => (
              <div key={l} style={{ background: `${c}10`, border: `1px solid ${c}30`, borderRadius: 10, padding: "10px 18px", minWidth: 100 }}>
                <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 26, color: c }} className="fu">{v}</div>
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: C.muted, letterSpacing: ".08em" }}>{l}</div>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: "flex", gap: 14, justifyContent: "center", flexWrap: "wrap", marginBottom: 16 }}>
          <Btn onClick={() => onChoose("patient-register")}>👤 Register as Patient</Btn>
          <Btn variant="outline" onClick={() => onChoose("researcher-register")}>🔬 Register as Researcher</Btn>
        </div>
        <div style={{ display: "flex", gap: 14, justifyContent: "center", flexWrap: "wrap", marginBottom: 60 }}>
          <Btn variant="outline" onClick={() => onChoose("marketplace")}>📊 Data Marketplace</Btn>
          <Btn variant="outline" onClick={() => onChoose("ledger")}>📋 Consent Ledger</Btn>
        </div>

        <div style={{ display: "flex", gap: 32, justifyContent: "center", flexWrap: "wrap" }}>
          {[["Real AI", "Claude analyzes every request"], ["Persistent", "Ledger survives page refresh"], ["Granular", "12 data-type consent control"], ["Compensated", "Tokens earned per data access"], ["Redeemable", "Copays, labs, telehealth"], ["Smart Policies", "Auto-consent automation"]].map(([s, l]) => (
            <div key={s} style={{ textAlign: "center" }}>
              <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 20, color: C.accent, marginBottom: 4 }}>{s}</div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: C.muted }}>{l}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ── PATIENT REGISTER ────────────────────────────────────────────────────────
const PatientRegister = ({ state, setState, onDone, toast }) => {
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
      policies: { enabled: false, minEthics: 80, approvedPurposes: [], trustedOrgs: [], maxDuration: "2 years" },
      joined: ts(),
    };
    const entry = { type: "register", actor: patient.name, detail: `Patient "${patient.name}" registered on-chain`, tx: fakeTx(), block: fakeBlock(), ts: ts() };
    const next = { ...state, patients: [...state.patients, patient], ledger: [entry, ...state.ledger] };
    await saveState(next); setState(next); setLoading(false);
    toast("success", "⊕", "Registered!", `Welcome ${patient.name}. Wallet created.`);
    onDone(patient.id);
  };

  return (
    <div style={{ maxWidth: 500, margin: "0 auto", padding: "32px 16px" }}>
      <Tag>PATIENT REGISTRATION</Tag>
      <h2 style={{ fontFamily: "'Instrument Serif', serif", fontSize: 36, color: C.text, margin: "12px 0 8px" }}>Join ReConsent</h2>
      <p style={{ color: C.muted, fontSize: 14, marginBottom: 28 }}>Your wallet is created automatically. You control everything.</p>
      <Field label="FULL NAME"><input value={form.name} onChange={f("name")} placeholder="Jane Doe" /></Field>
      <Field label="AGE"><input value={form.age} onChange={f("age")} type="number" placeholder="34" /></Field>
      <Field label="KNOWN CONDITIONS (for clinical trial matching)">
        <textarea value={form.conditions} onChange={f("conditions")} placeholder="e.g. Type 2 Diabetes, Hypertension, BRCA1 carrier" rows={3} style={{ resize: "none" }} />
      </Field>
      <Btn onClick={submit} disabled={!form.name.trim() || loading} full>
        {loading ? <><Spinner size={14} color="#fff" /> Deploying to chain...</> : "⊕ Register & Get Wallet"}
      </Btn>
    </div>
  );
};

// ── RESEARCHER REGISTER ─────────────────────────────────────────────────────
const ResearcherRegister = ({ state, setState, onDone, toast }) => {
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
    toast("success", "🔬", "Verified!", `${form.org} registered.`);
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

// ── PATIENT DASHBOARD ───────────────────────────────────────────────────────
const PatientDashboard = ({ patientId, state, setState, toast }) => {
  const patient = state.patients.find(p => p.id === patientId);
  const [aiExplaining, setAiExplaining] = useState(null);
  const [aiText, setAiText] = useState({});
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("consent");

  if (!patient) return <div style={{ padding: 40, color: C.muted }}>Patient not found.</div>;

  const pendingRequests = state.requests.filter(r => r.status === "pending" && !r.patientDecisions?.[patientId]);
  const myAccesses = state.requests.filter(r => r.patientDecisions?.[patientId]);
  const totalAccesses = myAccesses.filter(r => r.patientDecisions[patientId] === "approved").length;

  const toggleConsent = async (key) => {
    setSaving(true);
    const newConsents = { ...patient.consents, [key]: !patient.consents[key] };
    const type = newConsents[key] ? "consent" : "revoke";
    const dt = DATA_TYPES.find(d => d.key === key);
    const entry = { type, actor: patient.name, detail: `${patient.name} ${newConsents[key] ? "enabled" : "revoked"} consent for "${dt.label}"`, tx: fakeTx(), block: fakeBlock(), ts: ts() };
    const updated = state.patients.map(p => p.id === patientId ? { ...p, consents: newConsents } : p);
    const next = { ...state, patients: updated, ledger: [entry, ...state.ledger] };
    await saveState(next); setState(next); setSaving(false);
    toast(type === "consent" ? "success" : "warning", type === "consent" ? "✓" : "✕", `${dt.label}`, `Consent ${newConsents[key] ? "granted" : "revoked"}`);
  };

  const explainRequest = async (req) => {
    setAiExplaining(req.id);
    try {
      const text = await callClaude(
        `You are a patient advocate explaining a research data request in plain, friendly English. Keep it under 120 words.\n\nResearch title: "${req.title}"\nPurpose: "${req.purpose}"\nData requested: ${req.dataTypes.join(", ")}\nDuration: ${req.duration}\nEthics score: ${req.ethicsScore}/100\n\nExplain: what is this study trying to do, what data of theirs will be used, how long, is it trustworthy, and give a 1-sentence personal recommendation on whether to consent. Be direct and honest.`
      );
      setAiText(prev => ({ ...prev, [req.id]: text }));
    } catch { setAiText(prev => ({ ...prev, [req.id]: "AI unavailable right now. Review manually." })); }
    setAiExplaining(null);
  };

  const decide = async (reqId, approve) => {
    const req = state.requests.find(r => r.id === reqId);
    const tokensEarned = approve ? req.dataTypes.length * 2 + 1 : 0;
    const entry = { type: approve ? "consent" : "revoke", actor: patient.name, detail: `${patient.name} ${approve ? "approved" : "denied"} access for "${req.title}"${approve ? ` (+${tokensEarned} RCT)` : ""}`, tx: fakeTx(), block: fakeBlock(), ts: ts() };
    let updatedPatients = state.patients;
    if (approve) updatedPatients = state.patients.map(p => p.id === patientId ? { ...p, tokens: p.tokens + tokensEarned } : p);
    const updatedRequests = state.requests.map(r => r.id === reqId ? { ...r, patientDecisions: { ...r.patientDecisions, [patientId]: approve ? "approved" : "denied" } } : r);
    const next = { ...state, patients: updatedPatients, requests: updatedRequests, ledger: [entry, ...state.ledger] };
    await saveState(next); setState(next);
    setAiText(prev => { const n = { ...prev }; delete n[reqId]; return n; });
    if (approve) toast("token", "🪙", `+${tokensEarned} RCT`, `Earned for "${req.title}"`);
    else toast("info", "✕", "Denied", `Access denied for "${req.title}"`);
  };

  const redeem = async (option) => {
    if (patient.tokens < option.cost) return;
    const updatedPatients = state.patients.map(p => p.id === patientId ? { ...p, tokens: p.tokens - option.cost } : p);
    const entry = { type: "redeem", actor: patient.name, detail: `${patient.name} redeemed ${option.cost} RCT for "${option.label}"`, tx: fakeTx(), block: fakeBlock(), ts: ts() };
    const redemption = { patientId, option: option.id, cost: option.cost, ts: ts(), tx: fakeTx() };
    const next = { ...state, patients: updatedPatients, ledger: [entry, ...state.ledger], redemptions: [...(state.redemptions || []), redemption] };
    await saveState(next); setState(next);
    toast("success", option.icon, "Redeemed!", `${option.label} for ${option.cost} RCT`);
  };

  const updatePolicy = async (updates) => {
    const newPolicies = { ...patient.policies, ...updates };
    const updatedPatients = state.patients.map(p => p.id === patientId ? { ...p, policies: newPolicies } : p);
    const next = { ...state, patients: updatedPatients };
    await saveState(next); setState(next);
  };

  const expressTrialInterest = async (trial) => {
    const entry = { type: "trial", actor: patient.name, detail: `${patient.name} expressed interest in "${trial.title}" at ${trial.institution}`, tx: fakeTx(), block: fakeBlock(), ts: ts() };
    const interest = { patientId, trialId: trial.id, ts: ts() };
    const next = { ...state, ledger: [entry, ...state.ledger], trialInterests: [...(state.trialInterests || []), interest] };
    await saveState(next); setState(next);
    toast("info", "🧬", "Interest Logged", `Applied to ${trial.institution}`);
  };

  const matchedTrials = SAMPLE_TRIALS.filter(t => {
    if (t.conditions.includes("any")) return true;
    const conds = (patient.conditions || "").toLowerCase();
    return t.conditions.some(c => conds.includes(c));
  });

  const activeConsents = DATA_TYPES.filter(d => patient.consents[d.key]);
  const accessesByType = {};
  myAccesses.filter(r => r.patientDecisions[patientId] === "approved").forEach(r => {
    (r.dataTypes || []).forEach(dt => { accessesByType[dt] = (accessesByType[dt] || 0) + 1; });
  });

  const tabs = [
    { key: "consent", label: "Consent" },
    { key: "requests", label: `Requests${pendingRequests.length > 0 ? ` (${pendingRequests.length})` : ""}` },
    { key: "wallet", label: `Wallet` },
    { key: "policies", label: "Policies" },
    { key: "analytics", label: "Analytics" },
    { key: "trials", label: "Trials" },
    { key: "history", label: "History" },
  ];

  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: "24px 16px" }}>
      <Card glow style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
          <div>
            <Tag color={C.green}>✓ ON-CHAIN IDENTITY</Tag>
            <h2 style={{ fontFamily: "'Instrument Serif', serif", fontSize: 32, color: C.text, margin: "8px 0 4px" }}>{patient.name}</h2>
            <Mono color={C.muted} size={11}>{patient.wallet}</Mono>
          </div>
          <div style={{ display: "flex", gap: 20, textAlign: "center" }}>
            <div>
              <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 34, color: C.amber }}>{patient.tokens}</div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: C.muted }}>RCT TOKENS</div>
            </div>
            <div>
              <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 34, color: C.green }}>{activeConsents.length}</div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: C.muted }}>CONSENTED</div>
            </div>
          </div>
        </div>
      </Card>

      <TabBar tabs={tabs} active={tab} onChange={setTab} />

      {/* CONSENT TAB */}
      {tab === "consent" && (
        <div className="fu">
          <div style={{ marginBottom: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 14, color: C.muted }}>Toggle which data types you allow researchers to access. Changes are written on-chain instantly.</div>
            {saving && <Spinner size={16} />}
          </div>
          {DATA_TYPES.map(dt => (
            <Toggle key={dt.key} label={`${dt.label}`} sub={`${dt.sub} · ${dt.price} RCT/access`} checked={!!patient.consents[dt.key]} onChange={() => toggleConsent(dt.key)} />
          ))}
          <div style={{ marginTop: 16, padding: 14, background: C.bg, borderRadius: 10, border: `1px solid ${C.border}` }}>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: C.muted, marginBottom: 6 }}>ACTIVE CONSENTS ({activeConsents.length}/12)</div>
            <ProgressBar value={activeConsents.length} max={12} color={C.green} height={4} />
            <div style={{ fontSize: 13, color: C.text, marginTop: 8 }}>{activeConsents.map(d => d.label).join(" · ") || "None active"}</div>
          </div>
        </div>
      )}

      {/* REQUESTS TAB */}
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
                <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, padding: "4px 10px", borderRadius: 20, background: req.ethicsScore >= 75 ? `${C.green}18` : `${C.amber}18`, color: req.ethicsScore >= 75 ? C.green : C.amber, border: `1px solid ${req.ethicsScore >= 75 ? C.green : C.amber}44` }}>
                  Ethics: {req.ethicsScore}/100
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
                <Btn sm onClick={() => decide(req.id, true)}>✓ Approve (+{req.dataTypes.length * 2 + 1} RCT)</Btn>
                <Btn sm danger onClick={() => decide(req.id, false)}>✕ Deny</Btn>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* WALLET TAB */}
      {tab === "wallet" && (
        <div className="fu">
          <Card glow style={{ marginBottom: 20, textAlign: "center", borderColor: `${C.amber}50` }}>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: C.muted, marginBottom: 4 }}>AVAILABLE BALANCE</div>
            <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 56, color: C.amber }}>{patient.tokens}</div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 11, color: C.muted }}>RCT TOKENS</div>
            <Mono color={C.dim} size={10}>{patient.wallet}</Mono>
          </Card>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: C.muted, marginBottom: 12, letterSpacing: ".06em" }}>REDEEM TOKENS</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            {REDEMPTION_OPTIONS.map(opt => (
              <Card key={opt.id} style={{ cursor: patient.tokens >= opt.cost ? "pointer" : "not-allowed", opacity: patient.tokens >= opt.cost ? 1 : 0.5, transition: "all .2s" }}>
                <div style={{ fontSize: 28, marginBottom: 8 }}>{opt.icon}</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: C.text, marginBottom: 4 }}>{opt.label}</div>
                <div style={{ fontSize: 11, color: C.muted, lineHeight: 1.4, marginBottom: 10 }}>{opt.desc}</div>
                <Btn sm full onClick={() => redeem(opt)} disabled={patient.tokens < opt.cost}>{opt.cost} RCT</Btn>
              </Card>
            ))}
          </div>
          {(state.redemptions || []).filter(r => r.patientId === patientId).length > 0 && (
            <div style={{ marginTop: 20 }}>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: C.muted, marginBottom: 10 }}>REDEMPTION HISTORY</div>
              {(state.redemptions || []).filter(r => r.patientId === patientId).reverse().map((r, i) => {
                const opt = REDEMPTION_OPTIONS.find(o => o.id === r.option);
                return (
                  <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${C.border}` }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span>{opt?.icon}</span>
                      <span style={{ fontSize: 13, color: C.text }}>{opt?.label}</span>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <Mono color={C.red} size={12}>-{r.cost} RCT</Mono>
                      <div><Mono color={C.muted} size={9}>{r.ts}</Mono></div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SMART POLICIES TAB */}
      {tab === "policies" && (
        <div className="fu">
          <Card style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 600, color: C.text }}>Smart Auto-Consent</div>
                <div style={{ fontSize: 12, color: C.muted }}>Automatically approve requests matching your rules</div>
              </div>
              <div onClick={() => updatePolicy({ enabled: !patient.policies.enabled })} style={{ width: 48, height: 26, borderRadius: 13, background: patient.policies.enabled ? C.green : C.dim, position: "relative", cursor: "pointer", transition: "background .2s" }}>
                <div style={{ position: "absolute", top: 3, left: patient.policies.enabled ? 24 : 3, width: 20, height: 20, borderRadius: "50%", background: "#fff", transition: "left .2s" }} />
              </div>
            </div>

            <Field label={`MINIMUM ETHICS SCORE: ${patient.policies.minEthics}/100`}>
              <input type="range" min={60} max={100} value={patient.policies.minEthics} onChange={e => updatePolicy({ minEthics: +e.target.value })} />
            </Field>

            <label>APPROVED PURPOSES</label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
              {PURPOSES.map(p => {
                const selected = (patient.policies.approvedPurposes || []).includes(p);
                return (
                  <span key={p} onClick={() => {
                    const arr = patient.policies.approvedPurposes || [];
                    updatePolicy({ approvedPurposes: selected ? arr.filter(x => x !== p) : [...arr, p] });
                  }} style={{ fontSize: 11, padding: "4px 10px", borderRadius: 6, cursor: "pointer", background: selected ? `${C.accent}20` : C.bg, border: `1px solid ${selected ? C.accent : C.border}`, color: selected ? C.accent : C.muted, transition: "all .15s" }}>{p}</span>
                );
              })}
            </div>

            <Field label="MAX DATA RETENTION">
              <select value={patient.policies.maxDuration} onChange={e => updatePolicy({ maxDuration: e.target.value })}>
                {DURATIONS.map(d => <option key={d}>{d}</option>)}
              </select>
            </Field>
          </Card>

          <div style={{ padding: 14, background: `${C.accent}08`, borderRadius: 10, border: `1px solid ${C.accent}20` }}>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: C.accent, marginBottom: 6 }}>📋 POLICY SUMMARY</div>
            <div style={{ fontSize: 13, color: C.text, lineHeight: 1.6 }}>
              {patient.policies.enabled ? (
                <>Auto-approve is <strong style={{ color: C.green }}>ON</strong>. Requests with ethics score ≥{patient.policies.minEthics}, duration ≤{patient.policies.maxDuration}{patient.policies.approvedPurposes?.length > 0 ? `, for ${patient.policies.approvedPurposes.join(", ")}` : ""} will be automatically approved.</>
              ) : (
                <span style={{ color: C.muted }}>Auto-approve is OFF. All requests require manual review.</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ANALYTICS TAB */}
      {tab === "analytics" && (
        <div className="fu">
          <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
            <StatBox label="TOTAL EARNED" value={`${patient.tokens} RCT`} color={C.amber} icon="🪙" />
            <StatBox label="DATA ACCESSES" value={totalAccesses} color={C.green} icon="🔓" />
            <StatBox label="ACTIVE CONSENTS" value={`${activeConsents.length}/12`} color={C.accent} icon="📊" />
          </div>

          <Card style={{ marginBottom: 16 }}>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: C.muted, marginBottom: 12 }}>ACCESS BREAKDOWN BY DATA TYPE</div>
            {DATA_TYPES.filter(dt => patient.consents[dt.key]).map(dt => {
              const count = accessesByType[dt.label] || 0;
              return (
                <div key={dt.key} style={{ marginBottom: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                    <span style={{ fontSize: 12, color: C.text }}>{dt.label}</span>
                    <Mono color={C.muted} size={10}>{count} accesses · {dt.price} RCT each</Mono>
                  </div>
                  <ProgressBar value={count} max={Math.max(...Object.values(accessesByType), 1)} color={C.accent} />
                </div>
              );
            })}
            {activeConsents.length === 0 && <div style={{ color: C.muted, fontStyle: "italic", textAlign: "center", padding: 20 }}>Enable consent on data types to see analytics.</div>}
          </Card>

          {myAccesses.length > 0 && (
            <Card>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: C.muted, marginBottom: 10 }}>RECENT RESEARCHERS</div>
              {myAccesses.slice(0, 5).map(r => (
                <div key={r.id} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: `1px solid ${C.border}` }}>
                  <div>
                    <div style={{ fontSize: 13, color: C.text }}>{r.researcherName}</div>
                    <Mono color={C.muted} size={10}>{r.org}</Mono>
                  </div>
                  <Tag color={r.patientDecisions[patientId] === "approved" ? C.green : C.red}>{r.patientDecisions[patientId]}</Tag>
                </div>
              ))}
            </Card>
          )}
        </div>
      )}

      {/* CLINICAL TRIALS TAB */}
      {tab === "trials" && (
        <div className="fu">
          <div style={{ fontSize: 14, color: C.muted, marginBottom: 16 }}>
            Clinical trials matched to your conditions{patient.conditions ? `: "${patient.conditions}"` : ". Add conditions in your profile to improve matching."}
          </div>
          {matchedTrials.length === 0 ? (
            <div style={{ textAlign: "center", padding: 48, color: C.muted, fontStyle: "italic" }}>No matching trials found. Update your conditions to see results.</div>
          ) : matchedTrials.map(trial => {
            const interested = (state.trialInterests || []).some(i => i.patientId === patientId && i.trialId === trial.id);
            return (
              <Card key={trial.id} style={{ marginBottom: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 600, color: C.text, marginBottom: 4 }}>{trial.title}</div>
                    <div style={{ fontSize: 12, color: C.muted }}>{trial.institution}</div>
                  </div>
                  <Tag color={C.cyan}>{trial.phase}</Tag>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                  <Tag color={C.amber}>💰 {trial.compensation}</Tag>
                  {trial.dataReqs.map(d => <Tag key={d} color={C.muted}>{DATA_TYPES.find(dt => dt.key === d)?.label || d}</Tag>)}
                </div>
                {interested ? (
                  <Btn sm disabled variant="outline">✓ Interest Registered</Btn>
                ) : (
                  <Btn sm onClick={() => expressTrialInterest(trial)}>🧬 Express Interest</Btn>
                )}
              </Card>
            );
          })}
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
              <Tag color={req.patientDecisions[patientId] === "approved" ? C.green : C.red}>{req.patientDecisions[patientId]}</Tag>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ── RESEARCHER DASHBOARD ────────────────────────────────────────────────────
const ResearcherDashboard = ({ researcherId, state, setState, toast }) => {
  const researcher = state.researchers.find(r => r.id === researcherId);
  const [tab, setTab] = useState("new");
  const [form, setForm] = useState({ title: "", purpose: "", dataTypes: [], duration: "6 months", ethicsScore: "" });
  const [aiLoading, setAiLoading] = useState(false);
  const [aiScore, setAiScore] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  if (!researcher) return null;
  const f = k => e => setForm(p => ({ ...p, [k]: e.target.value }));
  const toggleDT = (key) => setForm(p => ({ ...p, dataTypes: p.dataTypes.includes(key) ? p.dataTypes.filter(d => d !== key) : [...p.dataTypes, key] }));
  const myRequests = state.requests.filter(r => r.researcherId === researcherId);

  // Cohort estimator
  const cohortSize = state.patients.filter(p => form.dataTypes.every(k => p.consents[k])).length;

  // Analytics
  const totalApproved = myRequests.reduce((s, r) => s + Object.values(r.patientDecisions || {}).filter(d => d === "approved").length, 0);
  const totalDenied = myRequests.reduce((s, r) => s + Object.values(r.patientDecisions || {}).filter(d => d === "denied").length, 0);
  const avgEthics = myRequests.length > 0 ? Math.round(myRequests.reduce((s, r) => s + (r.ethicsScore || 0), 0) / myRequests.length) : 0;
  const approvalRate = totalApproved + totalDenied > 0 ? Math.round((totalApproved / (totalApproved + totalDenied)) * 100) : 0;

  const aiReview = async () => {
    if (!form.title || !form.purpose) return;
    setAiLoading(true);
    try {
      const text = await callClaude(
        `You are an ethics board AI reviewing a medical data access request. Reply with ONLY a JSON object like:\n{"score": <0-100>, "verdict": "<Approved|Conditional|Rejected>", "reason": "<2 sentences max>", "concerns": "<1 sentence or none>"}\n\nRequest title: "${form.title}"\nPurpose: "${form.purpose}"\nData types: ${form.dataTypes.join(", ") || "none selected"}\nDuration: ${form.duration}\n\nScore 85-100 for clear patient benefit, solid methodology, minimal data.\nScore 60-84 for reasonable but improvable. Under 60 for vague/risky.`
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
    toast("success", "📋", "Request Submitted", `"${req.title}" sent to ${state.patients.length} patients`);
  };

  const approvedCount = (req) => Object.values(req.patientDecisions || {}).filter(d => d === "approved").length;
  const deniedCount = (req) => Object.values(req.patientDecisions || {}).filter(d => d === "denied").length;

  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: "24px 16px" }}>
      <Card glow style={{ marginBottom: 20, borderColor: `${C.amber}50` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div>
            <Tag color={C.amber}>🔬 RESEARCHER</Tag>
            <h2 style={{ fontFamily: "'Instrument Serif', serif", fontSize: 32, color: C.text, margin: "8px 0 4px" }}>{researcher.name}</h2>
            <div style={{ fontSize: 13, color: C.muted }}>{researcher.org} · {researcher.focus}</div>
          </div>
          <div style={{ display: "flex", gap: 16, textAlign: "center" }}>
            <div>
              <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 30, color: C.accent }}>{state.patients.length}</div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: C.muted }}>PATIENTS</div>
            </div>
            <div>
              <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 30, color: C.green }}>{approvalRate}%</div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: C.muted }}>APPROVAL</div>
            </div>
            <div>
              <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 30, color: C.amber }}>{avgEthics}</div>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 9, color: C.muted }}>AVG ETHICS</div>
            </div>
          </div>
        </div>
      </Card>

      <TabBar tabs={[{ key: "new", label: "New Request" }, { key: "myrequests", label: `My Requests (${myRequests.length})` }]} active={tab} onChange={setTab} color={C.amber} />

      {tab === "new" && (
        <div className="fu">
          <Field label="STUDY TITLE"><input value={form.title} onChange={f("title")} placeholder="Effect of SGLT2 inhibitors on cardiac outcomes" /></Field>
          <Field label="PURPOSE & METHODOLOGY">
            <textarea value={form.purpose} onChange={f("purpose")} rows={4} placeholder="Describe the research purpose, methods, and how patient data will be protected..." style={{ resize: "none" }} />
          </Field>
          <label style={{ marginBottom: 10, display: "block" }}>DATA TYPES NEEDED</label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 16 }}>
            {DATA_TYPES.map(dt => (
              <div key={dt.key} onClick={() => toggleDT(dt.key)} style={{
                padding: "10px 12px", background: C.bg, borderRadius: 8, cursor: "pointer",
                border: `1px solid ${form.dataTypes.includes(dt.key) ? C.accent : C.border}`, transition: "border-color .15s"
              }}>
                <div style={{ fontSize: 13, color: form.dataTypes.includes(dt.key) ? C.accent : C.text, fontWeight: 500 }}>{dt.label}</div>
                <div style={{ fontSize: 11, color: C.muted }}>{dt.sub}</div>
              </div>
            ))}
          </div>

          {/* Cohort Estimator */}
          {form.dataTypes.length > 0 && (
            <div style={{ background: `${C.cyan}10`, border: `1px solid ${C.cyan}30`, borderRadius: 10, padding: 14, marginBottom: 16 }}>
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: C.cyan, marginBottom: 4 }}>COHORT ESTIMATOR</div>
              <div style={{ fontSize: 14, color: C.text }}><strong style={{ fontSize: 24, color: C.cyan }}>{cohortSize}</strong> / {state.patients.length} patients have all selected data types consented</div>
              <ProgressBar value={cohortSize} max={Math.max(state.patients.length, 1)} color={C.cyan} height={4} />
            </div>
          )}

          <Field label="DATA ACCESS DURATION">
            <select value={form.duration} onChange={f("duration")}>{DURATIONS.map(d => <option key={d}>{d}</option>)}</select>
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
          ) : myRequests.map(req => {
            const approved = approvedCount(req);
            const denied = deniedCount(req);
            const pending = state.patients.length - Object.keys(req.patientDecisions).length;
            const total = state.patients.length || 1;
            return (
              <Card key={req.id} style={{ marginBottom: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 600, color: C.text }}>{req.title}</div>
                    <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{req.ts}</div>
                  </div>
                  <Tag color={req.ethicsScore >= 75 ? C.green : C.amber}>Ethics {req.ethicsScore}/100</Tag>
                </div>
                {/* Progress bar */}
                <div style={{ marginBottom: 12 }}>
                  <div style={{ display: "flex", height: 8, borderRadius: 4, overflow: "hidden", background: C.dim }}>
                    <div style={{ width: `${(approved / total) * 100}%`, background: C.green, transition: "width .3s" }} />
                    <div style={{ width: `${(denied / total) * 100}%`, background: C.red, transition: "width .3s" }} />
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6 }}>
                    {[["APPROVED", approved, C.green], ["DENIED", denied, C.red], ["PENDING", pending, C.muted]].map(([l, v, c]) => (
                      <Mono key={l} color={c} size={10}>{l}: {v}</Mono>
                    ))}
                  </div>
                </div>
                <div style={{ padding: "8px 10px", background: C.bg, borderRadius: 8 }}>
                  <Mono size={10} color={C.dim}>tx: {req.tx}</Mono>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ── DATA MARKETPLACE ────────────────────────────────────────────────────────
const Marketplace = ({ state }) => {
  const totalDemand = state.requests.length * 3 + 47;
  const avgEthics = state.requests.length > 0 ? Math.round(state.requests.reduce((s, r) => s + (r.ethicsScore || 0), 0) / state.requests.length) : 78;
  const topOrgs = [...new Set(state.researchers.map(r => r.org))].slice(0, 5);

  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: "24px 16px" }}>
      <Tag color={C.purple}>DATA MARKETPLACE</Tag>
      <h2 style={{ fontFamily: "'Instrument Serif', serif", fontSize: 36, color: C.text, margin: "12px 0 8px" }}>What Your Data Is Worth</h2>
      <p style={{ color: C.muted, fontSize: 14, marginBottom: 24 }}>Real-time demand and pricing across the ReConsent network. Patients earn tokens automatically when their consented data is accessed.</p>

      <div style={{ display: "flex", gap: 12, marginBottom: 24, flexWrap: "wrap" }}>
        <StatBox label="TOTAL DEMAND" value={totalDemand} color={C.purple} icon="📊" />
        <StatBox label="AVG ETHICS SCORE" value={avgEthics} color={C.green} icon="🤖" />
        <StatBox label="INSTITUTIONS" value={state.researchers.length + 12} color={C.amber} icon="🏛️" />
      </div>

      <Card style={{ marginBottom: 20 }}>
        <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: C.muted, marginBottom: 16 }}>PRICING BY DATA TYPE</div>
        {DATA_TYPES.map(dt => {
          const demand = Math.floor(Math.random() * 40) + 10;
          return (
            <div key={dt.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: `1px solid ${C.border}` }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 500, color: C.text }}>{dt.label}</div>
                <div style={{ fontSize: 11, color: C.muted }}>{dt.sub}</div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontFamily: "'Instrument Serif', serif", fontSize: 22, color: C.amber }}>{dt.price}</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: C.muted }}>RCT / ACCESS</div>
                </div>
                <div style={{ textAlign: "right", minWidth: 60 }}>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 12, color: C.accent }}>{demand}</div>
                  <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 8, color: C.muted }}>REQUESTS</div>
                </div>
              </div>
            </div>
          );
        })}
      </Card>

      {topOrgs.length > 0 && (
        <Card>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: C.muted, marginBottom: 12 }}>ACTIVE INSTITUTIONS</div>
          {topOrgs.map((org, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${C.border}` }}>
              <span style={{ fontSize: 13, color: C.text }}>{org}</span>
              <Tag color={C.green}>VERIFIED</Tag>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
};

// ── ENHANCED LEDGER ─────────────────────────────────────────────────────────
const LedgerView = ({ state }) => {
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");

  const types = ["all", "consent", "revoke", "request", "register", "redeem", "trial"];
  const filtered = state.ledger.filter(e => {
    if (filter !== "all" && e.type !== filter) return false;
    if (search && !e.detail.toLowerCase().includes(search.toLowerCase()) && !e.actor.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const typeCounts = {};
  state.ledger.forEach(e => { typeCounts[e.type] = (typeCounts[e.type] || 0) + 1; });

  return (
    <div style={{ maxWidth: 720, margin: "0 auto", padding: "24px 16px" }}>
      <Tag>IMMUTABLE CONSENT LEDGER</Tag>
      <h2 style={{ fontFamily: "'Instrument Serif', serif", fontSize: 36, color: C.text, margin: "12px 0 8px" }}>On-Chain Activity</h2>
      <p style={{ color: C.muted, fontSize: 14, marginBottom: 24 }}>Every consent grant, revocation, and access request is permanently recorded. Cannot be deleted or altered.</p>

      <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
        <StatBox label="PATIENTS" value={state.patients.length} color={C.green} />
        <StatBox label="RESEARCHERS" value={state.researchers.length} color={C.amber} />
        <StatBox label="ENTRIES" value={state.ledger.length} color={C.accent} />
        <StatBox label="CONSENTS" value={typeCounts.consent || 0} color={C.green} />
        <StatBox label="REVOCATIONS" value={typeCounts.revoke || 0} color={C.red} />
      </div>

      {/* Filters */}
      <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap", alignItems: "center" }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name or action..." style={{ flex: 1, minWidth: 200 }} />
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {types.map(t => (
            <span key={t} onClick={() => setFilter(t)} style={{
              fontSize: 11, padding: "4px 10px", borderRadius: 6, cursor: "pointer",
              background: filter === t ? `${C.accent}20` : C.panel,
              border: `1px solid ${filter === t ? C.accent : C.border}`,
              color: filter === t ? C.accent : C.muted, transition: "all .15s",
              fontFamily: "'DM Mono',monospace",
            }}>{t}{t !== "all" && typeCounts[t] ? ` (${typeCounts[t]})` : ""}</span>
          ))}
        </div>
      </div>

      <Card>
        {filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: 48, color: C.muted, fontStyle: "italic" }}>{state.ledger.length === 0 ? "No activity yet. Register patients and researchers to start." : "No matching entries."}</div>
        ) : filtered.slice(0, 50).map((entry, i) => <LedgerRow key={i} entry={entry} />)}
        {filtered.length > 50 && <div style={{ textAlign: "center", padding: 12, color: C.muted, fontSize: 12 }}>Showing 50 of {filtered.length} entries</div>}
      </Card>
    </div>
  );
};

// ── MAIN APP ─────────────────────────────────────────────────────────────────
export default function App() {
  const [view, setView] = useState("home");
  const [state, setState] = useState(defaultState);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState(null);
  const [toasts, setToasts] = useState([]);

  useEffect(() => { loadState().then(s => { setState(s); setLoading(false); }); }, []);

  const nav = (v, id = null) => { setView(v); if (id) setActiveId(id); };

  const addToast = useCallback((type, icon, title, message) => {
    const id = ++toastId;
    setToasts(prev => [...prev, { id, type, icon, title, message }]);
    setTimeout(() => {
      setToasts(prev => prev.map(t => t.id === id ? { ...t, removing: true } : t));
      setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 300);
    }, 4000);
  }, []);

  const removeToast = useCallback((id) => {
    setToasts(prev => prev.map(t => t.id === id ? { ...t, removing: true } : t));
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 300);
  }, []);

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
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <nav style={{ position: "sticky", top: 0, zIndex: 100, background: `${C.bg}e8`, backdropFilter: "blur(16px)", borderBottom: `1px solid ${C.border}`, padding: "12px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div onClick={() => nav("home")} style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 30, height: 30, borderRadius: 8, background: `${C.accent}22`, border: `1.5px solid ${C.accent}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>⟳</div>
          <span style={{ fontFamily: "'Instrument Serif', serif", fontSize: 20, color: C.text }}>Re<span style={{ color: C.accent }}>Consent</span></span>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <Tag color={C.green}>● LIVE</Tag>
          <Btn sm onClick={() => nav("marketplace")} variant="outline">Marketplace</Btn>
          <Btn sm onClick={() => nav("ledger")} variant="outline">Ledger</Btn>
          {view !== "home" && <Btn sm onClick={() => nav("home")} variant="outline">Home</Btn>}
        </div>
      </nav>

      <div style={{ paddingBottom: 80 }}>
        {view === "home" && <Landing onChoose={nav} state={state} />}
        {view === "patient-register" && <PatientRegister state={state} setState={setState} onDone={(id) => nav("patient-dashboard", id)} toast={addToast} />}
        {view === "researcher-register" && <ResearcherRegister state={state} setState={setState} onDone={(id) => nav("researcher-dashboard", id)} toast={addToast} />}

        {view === "patient-dashboard" && (
          <>
            <div style={{ padding: "16px 24px 0" }}>
              <select value={activeId || ""} onChange={e => setActiveId(e.target.value)} style={{ maxWidth: 300, background: C.panel, border: `1px solid ${C.border}`, color: C.text, padding: "8px 12px", borderRadius: 8, fontFamily: "'DM Sans',sans-serif", fontSize: 13 }}>
                <option value="">— Select Patient —</option>
                {state.patients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            {activeId && <PatientDashboard patientId={activeId} state={state} setState={setState} toast={addToast} />}
          </>
        )}

        {view === "researcher-dashboard" && (
          <>
            <div style={{ padding: "16px 24px 0" }}>
              <select value={activeId || ""} onChange={e => setActiveId(e.target.value)} style={{ maxWidth: 300, background: C.panel, border: `1px solid ${C.border}`, color: C.text, padding: "8px 12px", borderRadius: 8, fontFamily: "'DM Sans',sans-serif", fontSize: 13 }}>
                <option value="">— Select Researcher —</option>
                {state.researchers.map(r => <option key={r.id} value={r.id}>{r.name} · {r.org}</option>)}
              </select>
            </div>
            {activeId && <ResearcherDashboard researcherId={activeId} state={state} setState={setState} toast={addToast} />}
          </>
        )}

        {view === "marketplace" && <Marketplace state={state} />}
        {view === "ledger" && <LedgerView state={state} />}
      </div>
    </div>
  );
}
