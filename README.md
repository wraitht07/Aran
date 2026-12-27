# Aran (அரண்)

**A case-aware investigative co-worker that connects scattered case records, keeps evidence references visible, and keeps the Investigating Officer in control.**

Aran is a working prototype for the TN Police Cybercrime Investigation — Chat & Co-work problem. It supports an IO-facing case workspace while making the current limits of AI assistance explicit.

## Why it matters

Cybercrime investigations span CDR, IPDR, CAF, bank records, FIR folders and draft notices. An IO can spend repeated cycles:

- locating records across separate files;
- checking whether a phone, device or time window matches;
- separating likely links from proven identity;
- explaining which source supports each finding;
- preparing reviewable documents;
- recording what was attempted and why.

Aran reduces that repetitive handling by putting the active case, evidence references and controlled actions in one workflow.

## How Aran helps

```mermaid
flowchart LR
    IO["Investigating Officer"] --> A["Give instruction in active case"]
    A --> B["Load case context"]
    B --> C["Validate and retrieve evidence"]
    C --> D["Correlate shared identifiers"]
    D --> E["Produce traceable result or draft"]
    E --> F["IO clarification or review"]
```

**A typical path:** the IO asks about a phone or requests a notice draft. Aran uses the active case context, validates available records, selects a permitted local tool, and returns an answer or pending draft with source references. Ambiguity stops the workflow and asks for clarification.

## Three foundations, one application

```mermaid
flowchart LR
    subgraph APP["Aran application"]
        UI["IO and Admin case workspace"]
        CASE["Cases, permissions and review"]
    end
    subgraph EV["Evidence foundation: Samagra"]
        E1["Structured CDR, IPDR and CAF inputs"]
        E2["Schema and record validation"]
        E3["Case binding and source references"]
    end
    subgraph EX["Execution foundation: ZeroDrift"]
        X1["Intent and action planning"]
        X2["Deterministic gates"]
        X3["Case memory and activity"]
    end
    UI --> E1
    CASE --> X1
    E3 --> X2
    X2 --> UI
```

Samagra and ZeroDrift are **architectural foundations reflected in the repository**, not separate deployed services or imported integrations. Aran combines them in the FastAPI application and static frontend.

## What makes Aran different

- **Case-aware context:** evidence and memory operate within a selected case; a non-Admin IO cannot use another assigned IO's case.
- **Traceable answers:** records carry evidence IDs, source filenames and source lines. A supported claim identifies its source references.
- **Three deterministic gates:** evidence is checked, tool actions are authorized, and outputs/reference IDs are validated outside model judgement.
- **Bounded tool workflow:** only predefined tools run, with at most three action cycles and at most three retry attempts per tool. The default tool timeout is 2 seconds.
- **Case-isolated memory:** episodic summaries and evidence lookups are stored separately for each case.
- **Transparent activity:** the timeline records intent, tool selection, gate decisions, simulated execution and memory updates.
- **Human-reviewed drafts:** notice drafts are saved pending review; the notice author cannot approve their own draft, and nothing is sent.

## Technology

| Area | Implementation |
|---|---|
| Frontend | HTML, CSS and JavaScript |
| Backend | Python and FastAPI |
| Data validation | Pydantic and deterministic Python checks |
| Evidence fixtures | CDR, IPDR and CAF CSV files |
| Prototype persistence | Local JSON and CSV files |
| Tests | pytest and FastAPI TestClient |

```text
src/frontend/                  Workbench UI and clearly synthetic demo data
src/backend/main.py            API routes and application service wiring
src/backend/sanity_gate.py     Gate 1 evidence/input validation
src/backend/action_gate.py     Gate 2 tool/action authorization
src/backend/closure_gate.py    Gate 3 output/reference validation
src/backend/agent/workflow.py  Deterministic bounded workflow
src/backend/agent/tool_call.py  Simulated local tool execution
src/backend/evidence_store.py  Case binding, lookup and correlation
src/backend/agent/episodic_memory.py
                                Case-isolated memory
data/                          Synthetic evidence and local prototype state
tests/                         API, gate, memory and tool tests
```

## Quick start

Python 3.9+ is required.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Terminal 1
uvicorn src.backend.main:app --reload

# Terminal 2
python3 -m http.server 5173 -d src/frontend
```

Open `http://127.0.0.1:5173`.

To seed the backend demo credential file:

```bash
ARAN_DEMO_PASSWORD=demo python3 -m src.backend.auth data/auth.json
```

Backend demo accounts are `io.karthik` / `demo` and `admin.aran` / `demo`. The standalone UI login is also clearly demo-only.

Useful URLs:

- Swagger UI: `http://127.0.0.1:8000/docs`
- Health: `http://127.0.0.1:8000/health`

Run tests:

```bash
pytest -q
```

## Honest prototype status

**Implemented**

- case CRUD, selection and reopen;
- mock IO/Admin access and case assignment checks;
- CDR, IPDR and CAF CSV validation;
- case-bound lookup and shared-identifier correlation;
- all three deterministic gates;
- case-isolated memory and activity history;
- notice draft creation, editing and separate-user review.

**Simulated**

- intent classification and tool execution;
- browser evidence intake and file classification;
- bank statement and other document parsing shown in mock UI data;
- notice generation and review presentation.

**Not implemented**

- live LLM or genuine ReAct reasoning;
- real external tools or police-system integrations;
- backend bank parsing or PDF/OCR;
- bilingual AI processing;
- production authentication or deployment;
- live notice sending or legal validation;
- PostgreSQL or production record storage.

Shared identifiers support candidate correlation; they do not prove identity or culpability. All sample records and users are synthetic. JSON files are prototype storage, not a production database.

## Full technical documentation

See [DOCUMENTATION.md](DOCUMENTATION.md) for the architecture, all diagrams, requirement mapping, gate behaviour, memory isolation, workflows and limitations.
