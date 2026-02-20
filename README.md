# ReConsent

**Dynamic, AI-Powered, Blockchain-Based Medical Data Consent Protocol**

> 4.5 billion patient records are locked under paper consents — signed once, forgotten forever. ReConsent gives patients real-time, granular, AI-assisted control over their medical data — and compensates them every time it's used.

---

## The Problem

Every time a patient signs a consent form, they unknowingly sign away unlimited rights to their medical data — forever, with no compensation, and no way to take it back. The global patient data market is worth **$67 billion annually**, and **zero** of it flows to the patients whose bodies generated it.

## The Solution

ReConsent is a dynamic consent protocol that:

- **Gives patients granular control** — toggle consent per data type (labs, imaging, genomics, vitals, medications, diagnoses) like privacy settings on a phone
- **Uses AI to explain research requests** — no legalese, just plain-English summaries written by AI, reviewed by humans
- **Scores every request on an ethics framework** — real-time AI ethics board review (0–100 score)
- **Compensates patients with RCT tokens** — automatic, on-chain, no middleman
- **Records everything immutably** — every consent, revocation, and data access is permanently logged on-chain

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | React 19 + Vite |
| AI | Claude API (ethics scoring + patient explanations) |
| Blockchain | Simulated on-chain ledger (demo) |
| Persistence | LocalStorage-backed state |
| Design | Custom dark theme · Instrument Serif · DM Sans · DM Mono |

## Quick Start

```bash
# Install dependencies
npm install

# Start development server
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

## How It Works

```
Patient registers → Gets blockchain wallet → Toggles consent per data type
                                                       ↓
Researcher submits request → AI scores ethics (0-100) → Request reaches patients
                                                       ↓
Patient sees request → AI explains in plain English → Patient approves or denies
                                                       ↓
               If approved → Patient earns 5 RCT tokens → Logged to immutable ledger
```

## Project Structure

```
ReConsent/
├── reconsent.jsx      # Complete app (components, views, logic)
├── src/
│   └── main.jsx       # Entry point + storage polyfill
├── index.html         # HTML shell
├── vite.config.js     # Vite configuration
└── package.json       # Dependencies & scripts
```

## License

All rights reserved.
