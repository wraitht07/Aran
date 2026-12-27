# Aran — Technical Documentation

Aran is a case-aware investigative co-worker designed to reduce repetitive evidence-handling work through connected case context, evidence-backed retrieval and bounded, reviewable agent workflows — while keeping the Investigating Officer in control.

The repository is a local prototype. The frontend, FastAPI backend and deterministic checks are working parts of the demonstration. The agent's reasoning and tools are simulated; no live language model or real external tool integration is present.

## 1. Problem background

Cybercrime investigations combine records from CDR, IPDR, CAF, bank statements and FIR case files. An IO may repeatedly search separate extracts, reconcile identifiers, identify conflicts and prepare notice or trace-request drafts.

Main challenges include:

- scattered evidence across folders and formats;
- ambiguous or masked identifiers;
- conflicting CAF or ISP details;
- difficulty showing exactly which record supports a statement;
- risk of an assistant presenting a guess or draft as an official conclusion;
- repetitive document preparation and review.

Aran addresses this as a connected case workspace, not as an automatic decision-maker.

## 2. Why a case-aware co-worker

A general chatbot cannot reliably preserve the active FIR, evidence scope and IO permissions. Aran binds questions and actions to a case and applies fixed checks:

- every evidence lookup is associated with `case_id`;
- CDR rows are filtered by FIR/tag where available;
- cross-case memory and tools are denied;
- ambiguous identifiers ask for clarification;
- factual claims must cite valid bound source IDs;
- consequential actions produce drafts only.

This is a **co-worker** model: it prepares work and shows its trail, while the IO verifies evidence and approves reviewable outputs.

## 3. Problem-statement requirement mapping

| Requirement | How Aran addresses it | Current status |
|---|---|---|
| Case management | Create, update, select and reopen cases through `src/backend/case_store.py` and `/cases` routes. IO assignment is checked for access. | Implemented |
| File intake | The frontend has simulated folder selection and parse confirmation. The backend has no file-upload or import endpoint. | Simulated |
| Evidence integrity | Gate 1 calculates SHA-256 hashes for CDR, IPDR and CAF and records metadata in JSON. Browser-only inventory hashing is simulated separately. | Implemented |
| CDR/IPDR/CAF parsing | Gate 1 validates required columns, identifiers, dates, durations, ports, bytes and timestamps. Valid/invalid rows retain source line references. | Implemented |
| Bank parsing | Synthetic bank records appear in the frontend mock data and browser-only analysis. No backend bank CSV parser or bank Gate 1 schema exists. | Simulated |
| Bilingual chat | The UI includes Tamil branding and Noto Sans Tamil. Chat and agent outputs are English-only; no translation model is integrated. | Partially implemented |
| Investigation analysis | FastAPI lookup and correlation use phone, IMEI and timestamp windows. The frontend also shows synthetic analysis and associations. | Implemented |
| Investigation guidance | The deterministic workflow chooses one of five predefined tools and shows its plan. It does not provide live legal or investigative advice. | Simulated |
| Legal guidance | Notice text contains a disclaimer and review workflow. There is no legal knowledge base or authoritative law retrieval. | Planned |
| Episodic memory | JSON-backed workflow summaries and evidence lookup context are stored by `case_id`. Retrieval is deterministic and case-isolated. | Implemented |
| Document generation | Notice drafts use a fixed local template, are versioned and held for separate-IO review. | Implemented |
| Audit trail | A local activity log records case access, tool selection, gates, memory updates and document review. Sensitive keys are removed. | Implemented |
| Offline deployment | The frontend can run from a static local server and the backend uses local JSON and CSV data. This is not a verified police offline deployment. | Partially implemented |

## 4. Overall architecture

```mermaid
flowchart TD
    UI["Frontend<br/>HTML / CSS / JavaScript"] --> API["FastAPI backend"]
    API --> G1["Gate 1<br/>Evidence and input validation"]
    G1 --> G2["Gate 2<br/>Action and tool authorization"]
    G2 --> DATA["Case data<br/>CDR / IPDR / CAF / JSON"]
    DATA --> AGENT["Simulated bounded agent"]
    AGENT --> G3["Gate 3<br/>Output and source validation"]
    G3 --> RESULT["Draft, answer or clarification"]
    RESULT --> REVIEW["IO / Admin human review"]
```

The browser has two modes: a standalone mock workbench populated by `src/frontend/mock-data.js`, and an optional bridge to FastAPI routes in `src/backend/main.py`. In connected mode, the UI synchronizes cases, evidence, memory and documents from the backend.

## 5. Application, evidence and orchestration layers

```mermaid
flowchart LR
    subgraph APP["Application layer"]
        A1["Case management"]
        A2["IO / Admin routes"]
        A3["Document review"]
        A4["Static frontend"]
    end
    subgraph SAM["Evidence layer"]
        S1["Evidence extraction"]
        S2["Gate 1 validation"]
        S3["Case binding"]
        S4["Retrieval and source references"]
    end
    subgraph ZD["Determinstic Gates"]
        Z1["Intent detection"]
        Z2["Gate 2 authorization"]
        Z3["Bounded ReAct-style plan"]
        Z4["Gate 3 closure"]
        Z5["Episodic memory"]
    end
    APP --> SAM
    SAM --> ZD
    ZD --> APP
```

Evidence responsibilities are represented by `sanity_gate.py`, `evidence_store.py` and `evidence_memory.py`. This prototype validates and retrieves evidence; it does not include production extraction or a vector-index service.

Deterministic gates & Orchestration responsibilities are represented by `workflow.py`, `tool_call.py`, `action_gate.py`, `closure_gate.py` and `episodic_memory.py`. It uses deterministic intent patterns and predefined local functions, not a real framework or live model.

## 6. Three deterministic sanity gates

### Evidence/input validation — Gate 1

`src/backend/sanity_gate.py` validates CDR, IPDR and CAF CSV files. It checks file readability, required headers, 10-digit or masked phone identifiers, source-specific fields, dates, durations, ports and temporal consistency.

Invalid rows are preserved with source line numbers and issues; they are not repaired or filled by inference. `evidence_store.py` also computes and compares SHA-256 file hashes.

### Action/tool authorization — Gate 2

`src/backend/action_gate.py` uses a whitelist and role policy. It verifies active case, role, tool, arguments and approval requirements. Forbidden tools include sending notices, exporting sensitive data, modifying official records, deleting evidence and accessing cross-case memory.

Consequential tools can only create reviewable drafts.

### Result/output validation — Gate 3

`src/backend/closure_gate.py` requires a fixed output shape, validates the case ID and status and compares every source ID against IDs valid for the active case.

A claim marked `supported: true` must have valid source IDs. Unsupported or malformed claims reject the workflow output. Tool history entries must carry `simulated: true`.

## 7. Bounded ReAct and simulated tool calling

`src/backend/agent/workflow.py` is deterministic, not genuine reasoning:

1. classify an instruction using keywords;
2. extract at most one exact phone or use the case focus phone;
3. build a visible action plan;
4. execute at most `max_action_cycles` tools;
5. stop on ambiguity, authorization failure or tool failure.

`src/backend/agent/tool_call.py` simulates `search_case_evidence`, `find_subscriber_details`, `correlate_cdr_ipdr`, `retrieve_case_memory` and `generate_notice_draft`.

The functions return local JSON and evidence records. They do not call external APIs or send notices. Defaults are three attempts, three action cycles and a 2-second timeout from `src/backend/config.py`.

## 8. CDR, IPDR and CAF relationships

```mermaid
flowchart LR
    CDR["CDR<br/>phone / IMEI / call time"] <-->|"phone or IMEI"| IPDR["IPDR<br/>MSISDN / IMEI / session"]
    CDR <-->|"phone identifier"| CAF["CAF<br/>subscriber candidate"]
    IPDR <-->|"phone identifier"| CAF
    CDR --> CASE["Case / FIR tag"]
```

Shared identifiers include phone number, CDR/IPDR IMEI and CDR call/IPDR session timing. CDR/IPDR correlation searches related rows through the same IMEI and a timestamp window of 30 minutes around each session boundary. CAF links use the phone identifier.

These links show shared attributes; they do not prove identity or conduct. Every record has an evidence ID such as `CDR-0004`, filename and source line. Gate 3 permits only IDs bound to the active case.

## 9. Case-aware context and episodic memory

`CaseStore` holds active-case metadata and assigned IO. `EpisodicMemory` stores short workflow summaries under `case_id`. `EvidenceMemory` stores queries and source IDs, not duplicated CSV rows.

The workflow may use the active case and focus phone for follow-up instructions. Missing or conflicting details trigger clarification instead of guessing.

Memory is deterministic JSON persistence; it is not a vector store or learned model memory. It is not encrypted, replicated or production audited.

## 10. IO/Admin roles and human review

`src/backend/auth.py` contains demo users with hashed passwords and in-memory session tokens. This is mock authentication only.

- **IO:** can access assigned cases and run permitted tools.
- **Admin:** can access all demo cases and review drafts.
- **Cross-assignment:** a non-Admin IO is denied another assigned case.

Notice drafts are saved as `awaiting_io_review`. Editing is allowed before review. The draft author cannot approve their own draft. No notice is sent, and approval does not make the draft legally valid.

## 11. Main user workflows

### Evidence search and clarification

```mermaid
sequenceDiagram
    actor IO
    participant UI
    participant API
    participant G1 as Gate 1
    participant G2 as Gate 2
    participant Store as Evidence store
    participant G3 as Gate 3

    IO->>UI: Search a phone
    UI->>API: POST /cases/{case_id}/chat
    API->>G1: Validate case-bound evidence
    G1-->>API: Passed / warnings
    API->>G2: Authorize search tool
    G2-->>API: Authorized
    API->>Store: Lookup exact phone
    Store-->>API: Ambiguous or exact records
    API->>G3: Validate summary and source refs
    G3-->>UI: Incomplete with clarification or completed
```

### Notice draft and human review

```mermaid
sequenceDiagram
    actor IO
    participant API
    participant Evidence as Evidence store
    participant Gates as Gates 1 to 3
    participant Draft as Document store
    actor Admin

    IO->>API: Draft notice for phone
    API->>Evidence: Resolve one CAF candidate
    Evidence-->>API: Exact case-bound candidate
    API->>Gates: Validate input, tool and output
    Gates-->>API: Approved; review required
    API->>Draft: Create simulated draft
    Draft-->>IO: Awaiting IO review
    IO->>Draft: Edit
    Admin->>Draft: Approve or reject
    Draft-->>Admin: Status updated; notice_sent=false
```

## 12. Repository structure

| Path | Responsibility |
|---|---|
| `src/frontend/index.html` | Static application shell and demo login |
| `src/frontend/app.js` | Frontend state, mock behaviour and FastAPI bridge |
| `src/frontend/mock-data.js` | Synthetic cases, records and documents |
| `src/backend/main.py` | FastAPI application, routes and service wiring |
| `src/backend/sanity_gate.py` | Gate 1 schemas and CDR/IPDR/CAF validation |
| `src/backend/action_gate.py` | Gate 2 whitelist and role/argument policy |
| `src/backend/closure_gate.py` | Gate 3 output/source validation |
| `src/backend/agent/workflow.py` | Deterministic intent and bounded workflow |
| `src/backend/agent/tool_call.py` | Simulated tool execution and retry/timeout control |
| `src/backend/evidence_store.py` | Evidence binding, lookup and correlation |
| `src/backend/evidence_memory.py` | Case reference-only evidence context |
| `src/backend/agent/episodic_memory.py` | Case-isolated workflow summaries |
| `src/backend/document_store.py` | Draft, version and review storage |
| `src/backend/case_store.py`, `auth.py`, `activity_log.py` | Cases, demo users and audit events |
| `src/backend/json_store.py` | Atomic JSON reads/writes constrained by configured roots |
| `data/` | Synthetic evidence, JSON state and integrity/binding records |
| `tests/` | Sanity, tool, memory and end-to-end API tests |

## 13. Prototype status and limitations

**Demonstrated now:** local FastAPI routes and static frontend; mock IO/Admin login; case CRUD and assignment; CDR/IPDR/CAF validation and source references; exact/ambiguous lookup; correlation; three Python gates; deterministic tool timeline; case memory and activity; simulated notice drafts and separate-reviewer approval; JSON persistence across restarts.

**Not demonstrated:** real agent/LLM reasoning or ReAct loops; live tool execution or network calls; production evidence ingestion; backend bank parsing; PDF/OCR intake; live bilingual processing; legal research or verified guidance; notice sending or official record updates; cryptographic chain of custody; production identity, encryption or deployment security.

All identity and case data are synthetic. JSON files are demonstration state, not a production database.

## 14. USPs and differentiation

- **Bounded ReAct-style workflow:** predefined plans, cycle limits and stop conditions keep the prototype predictable.
- **Case-isolated episodic memory:** summaries and evidence lookups remain in separate case slices.
- **Evidence-backed retrieval:** records include source file and line references.
- **Three deterministic gates:** evidence, authorization and output correctness are checked by fixed code.
- **Transparent action timeline:** responses report intent, tool selection, status, retries and source references.
- **Risk-based autonomy:** low-risk searches and correlation are permitted for authorized users; drafts require review and consequential actions are not executed.
- **Case-aware instructions:** the active case and focus phone provide context; missing or conflicting details trigger clarification.

These choices reduce repeated lookup and drafting work while retaining the IO's final judgement.

## 15. Future scope and integration roadmap

1. Replace CSV fixtures with approved, authenticated evidence ingestion.
2. Add bank, PDF/OCR and telecom extract parsers with schema-specific validation.
3. Add a vetted Tamil/English interface and translation/review process.
4. Integrate a live model only behind existing gates and configurable tool policies.
5. Add a versioned legal research corpus with citations and legal reviewer approval.
6. Replace JSON storage with an access-controlled database and audited object storage.
7. Add secure case assignment, MFA/SSO, tamper-evident audit records and retention controls.
8. Evaluate offline packaging and synchronization in a controlled police environment.

The responsible department must approve scope and controls before real evidence or consequential actions are connected.

## 16. Testing and demonstration walkthrough

The repository has 40 pytest tests covering the gates, evidence links, memory isolation, tools and JSON persistence.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pytest -q
```

Backend: `uvicorn src.backend.main:app --reload`

Static frontend: `python3 -m http.server 5173 -d src/frontend`

Demonstration steps:

1. Open `http://127.0.0.1:5173` and use a clearly synthetic demo account.
2. Open `CASE-FIR-104-2026`.
3. Inspect CDR, IPDR and CAF source references.
4. In backend mode, send: “Search evidence for 9000022222”.
5. Send: “Draft a notice for the operator associated with 9000022222”.
6. Inspect Gate 1, Gate 2, Gate 3 and the execution timeline.
7. Edit the draft and approve/reject it with a different demo user.
8. Confirm the draft remains unsent and not legally valid.

To seed backend demo credentials:

```bash
ARAN_DEMO_PASSWORD=demo python3 -m src.backend.auth data/auth.json
```

Then use `/docs` at `http://127.0.0.1:8000/docs` with `io.karthik` / `demo` or `admin.aran` / `demo`.
