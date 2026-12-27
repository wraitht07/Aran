# Aran (அரண்)

**Aran is a case-aware investigative co-worker that turns scattered cybercrime case records into a connected, reviewable investigation workflow.**

Built for the TN Police Cybercrime Investigation — Chat & Co-work problem statement, Aran keeps the Investigating Officer (IO) in control while reducing repetitive evidence handling and document preparation.

> Central idea: connect case context, evidence references and bounded agent actions, so answers and drafts can be traced back to source records without treating the agent as an authority.

## The problem

Investigators often work across CDR, IPDR, CAF, bank statements, FIR records and document templates. These records may be separate, inconsistently formatted or conflicting. Correlation, recipient identification and document preparation still require repeated manual checks.

Aran helps an IO work inside one active case, search and correlate case-bound evidence, ask for an explanation or draft, see the tool and source references used, and stop for clarification or review when evidence or risk requires it.

## Proposed workflow

```mermaid
flowchart LR
    IO["IO / Admin instruction"] --> UI["Investigative web UI"]
    UI --> API["FastAPI case API"]
    API --> G1["Gate 1: input and evidence"]
    G1 --> G2["Gate 2: tool and action"]
    G2 --> DATA["Case-bound CDR / IPDR / CAF"]
    DATA --> AGENT["Bounded simulated workflow"]
    AGENT --> G3["Gate 3: output and references"]
    G3 --> REVIEW["IO review / clarification"]
```

## Key differentiators

- **Case-aware work:** CDR, IPDR and CAF views are associated with a case and FIR tag.
- **Evidence-backed answers:** results carry `evidence_id`, filename and source line references.
- **Three deterministic sanity gates:** Python checks validate evidence, authorize actions and validate output references outside model judgement.
- **Bounded agent:** the prototype limits action cycles, retries and timeout; ambiguous or unauthorized actions stop.
- **Transparent timeline:** the UI/API reports intent, selected tool, execution status and evidence source references.
- **Human review:** consequential notice drafts are never sent and require IO/Admin review.
- **Isolated memory:** episodic summaries and evidence context are stored separately for each case.

## Technology and structure

| Area | Actual prototype technology |
|---|---|
| Frontend | Plain HTML, CSS and JavaScript; mock and FastAPI-bridge modes |
| Backend | Python, FastAPI, Pydantic |
| Evidence files | CSV fixtures for CDR, IPDR and CAF |
| Persistence | Local JSON files in `data/` |
| Tests | pytest and FastAPI TestClient |

```text
src/frontend/                  Static workbench UI and synthetic demo data
src/backend/main.py            FastAPI routes and service wiring
src/backend/sanity_gate.py     Gate 1: evidence/input validation
src/backend/action_gate.py     Gate 2: tool/action authorization
src/backend/closure_gate.py    Gate 3: output/source validation
src/backend/agent/workflow.py  Deterministic bounded workflow
src/backend/agent/tool_call.py  Simulated tool orchestration
src/backend/evidence_store.py   Case binding, lookup and correlation
src/backend/agent/episodic_memory.py  Case-scoped episodic summaries
data/                          Local JSON state and synthetic evidence
tests/                         pytest tests
```

## Run the prototype

Requirements: Python 3.9+.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Terminal 1: backend
uvicorn src.backend.main:app --reload

# Terminal 2: static frontend
python3 -m http.server 5173 -d src/frontend
```

Open `http://127.0.0.1:5173`.

- The standalone UI demo accepts a demo login and is explicitly labelled synthetic.
- It can optionally connect to the FastAPI backend using the UI bridge.
- To seed backend demo credentials: `ARAN_DEMO_PASSWORD=demo python3 -m src.backend.auth data/auth.json`
- Then log in with `io.karthik` / `demo` or `admin.aran` / `demo`.

Run verification: `pytest -q`

Useful pages: `http://127.0.0.1:8000/docs` and `http://127.0.0.1:8000/health`.

## Current prototype status

**Working:** case create/list/select/update/reopen, mock authentication and IO assignment, CDR/IPDR/CAF CSV validation, case-bound evidence lookup, CDR/IPDR/CAF correlation, deterministic gates, case memory, activity logging and reviewable notice drafts.

**Simulated:** agent reasoning, tool execution, browser evidence intake, bank/document parsing and all notice sending.

**Not demonstrated:** a live local language model, real ReAct reasoning, real external tools, production authentication, legally valid notice generation, backend bank parsing, bilingual processing, police-system deployment or offline guarantees.

All records and identities are synthetic. JSON files are prototype storage, not PostgreSQL or a production police record system.

## Future scope

Add approved evidence connectors, robust bank and document extraction, Tamil/English interfaces, a vetted legal knowledge base, real policy-backed tool execution and stronger identity and audit controls. Final deployment settings require responsible police organisation approval.

## Full documentation

See [DOCUMENTATION.md](DOCUMENTATION.md) for architecture, requirement mapping, evidence relationships, workflows and testing details.
