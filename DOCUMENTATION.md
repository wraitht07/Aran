# Aran — Technical Documentation

Aran is a case-aware investigative co-worker for the TN Police Cybercrime Investigation — Chat & Co-work problem. Its design objective is to connect scattered case records, preserve source references, control permitted actions and keep the Investigating Officer in charge.

This is a local prototype. The FastAPI routes, deterministic gates, case stores and document review are implemented. The workflow's intent classification and tool execution are simulated. No live language model or real external tool is integrated.

## 1. Problem and design objectives

An IO may need to search CDR, IPDR, CAF, bank and FIR records held in separate folders or formats. Repeated tasks include finding matching identifiers, checking overlapping time windows, preserving source references and preparing drafts.

The design therefore aims to:

- keep work inside a selected case;
- show where each record came from;
- distinguish observations from unsupported conclusions;
- stop rather than guess when identifiers are ambiguous;
- authorize tools by role and active case;
- prevent consequential actions from running automatically;
- retain a readable case and activity timeline.

Aran is not an autonomous investigator. Evidence associations and subscriber candidates remain candidate links for IO assessment.

## 2. Requirement-to-implementation mapping

| Requirement | Implementation | Status |
|---|---|---|
| Case management | `CaseStore` supports create, list, select, update, reopen and assigned-IO checks through `/cases` routes. | Implemented |
| File/folder intake | Static frontend has a simulated folder-selection and parse-confirmation interface. The backend has no upload/import endpoint. | Simulated |
| Evidence integrity | Gate 1 validates CDR/IPDR/CAF files and `EvidenceStore` calculates SHA-256 hashes for integrity metadata. | Implemented |
| CDR/IPDR/CAF parsing | CSV schemas validate columns, identifiers, dates, durations, ports, byte values and temporal consistency. Invalid rows retain source line and issue data. | Implemented |
| Bank parsing | Bank statements appear as synthetic frontend records. The backend has no bank parser or bank schema. | Simulated |
| Bilingual chat | The interface includes Tamil branding and a Tamil font. There is no bilingual chat or translation processing. | Partially implemented |
| Evidence analysis | The backend performs exact phone lookup and IMEI/timestamp-window correlation for case-bound CDR/IPDR/CAF records. | Implemented |
| Investigation guidance | Keyword intent detection chooses a predefined workflow and visible tool plan. | Simulated |
| Legal guidance | The notice template carries a legal-validity disclaimer. No legal knowledge base or authoritative guidance exists. | Planned |
| Episodic memory | JSON-backed workflow summaries and reference-only evidence context are stored by `case_id`. | Implemented |
| Document generation | Fixed sample notice templates, versioned drafts and review states are implemented. | Implemented |
| Audit history | A case-scoped activity log records instructions, tool/gate decisions, memory updates and document review. Sensitive keys are removed. | Implemented |
| Offline deployment | The static UI and local backend can run on a local machine. This is a prototype, not a validated police deployment. | Partially implemented |

Only these status labels are used: **Implemented**, **Simulated**, **Partially implemented**, and **Planned**.

## 3. System architecture

```mermaid
flowchart TD
    UI["Browser UI"] --> API["FastAPI application"]
    API --> G1["Gate 1: evidence and input validation"]
    G1 --> G2["Gate 2: action and tool authorization"]
    G2 --> DATA["Local evidence and JSON services"]
    DATA --> WF["Bounded simulated workflow"]
    WF --> G3["Gate 3: output and source validation"]
    G3 --> OUT["Answer, clarification or reviewable draft"]
    OUT --> IO["IO or Admin review"]
```

**Diagram 1: Runtime architecture.** The browser calls the FastAPI backend when connected. Evidence and JSON data remain local. The agent workflow and all tools are simulated.

The main application services are:

- `main.py`: routes, authentication dependencies, case access and service wiring;
- `case_store.py`: case metadata and active-case state;
- `evidence_store.py`: case binding, lookup and correlation;
- `document_store.py`: draft versions and human review;
- `episodic_memory.py` and `evidence_memory.py`: separate case context stores;
- `activity_log.py`: case-scoped event history.

## 4. Samagra, ZeroDrift and Aran responsibilities

```mermaid
flowchart LR
    subgraph ARAN["Aran application"]
        UI["Case workspace"]
        AUTH["IO and Admin permissions"]
        DOC["Draft and review interface"]
    end
    subgraph SAM["Samagra evidence foundation"]
        VAL["Gate 1 evidence validation"]
        BIND["Case binding"]
        RET["Source-aware retrieval"]
    end
    subgraph ZD["ZeroDrift execution foundation"]
        PLAN["Deterministic intent and plan"]
        AUTHG["Gate 2 authorization"]
        CLOSE["Gate 3 output validation"]
        MEM["Case memory and activity"]
    end
    UI --> BIND
    AUTH --> AUTHG
    VAL --> RET
    RET --> PLAN
    PLAN --> AUTHG
    AUTHG --> CLOSE
    CLOSE --> DOC
    CLOSE --> MEM
```

**Diagram 2: Layered design responsibilities.** Samagra, ZeroDrift and Aran describe architectural roles in this prototype. They are not separate running services, agents or directly imported third-party integrations.

- **Samagra evidence foundation:** schema validation, source references, case-bound retrieval and grounding in `sanity_gate.py`, `evidence_store.py` and `evidence_memory.py`.
- **ZeroDrift execution foundation:** bounded plans, tool authorization, output closure, memory and execution activity in `workflow.py`, `tool_call.py` and the gate modules.
- **Aran application:** the IO-facing UI, API, case permissions, JSON persistence and review workflow in `main.py` and the frontend/backend stores.

## 5. Evidence ingestion, validation, case binding and retrieval

The backend loads CDR, IPDR and CAF from:

- `data/samples/CDR.csv` or `data/CDR/cdr_sample.csv`;
- `data/samples/IPDR.csv` or `data/IPDR/ipdr_sample.csv`;
- `data/samples/CAF.csv` or `data/CAF/caf_sample.csv`.

`EvidenceStore` validates the configured sources when the application starts. Gate 1:

- checks file existence, readability and CSV suffix;
- compares required and actual headers;
- validates phone fields, required fields, dates and source-specific numbers;
- preserves invalid rows and source line numbers;
- does not repair or fabricate missing values;
- calculates a SHA-256 digest and file size for integrity metadata.

Case binding creates a list of valid evidence IDs for `case_id`. CDR rows with a different FIR/Case_Tag are filtered out when case tags match. IPDR and CAF mock CSVs have no case-tag column, so they are represented as shared sample sources in that case view. They are not independently tagged to an FIR.

Lookup distinguishes:

- `exact`: one consistent identifier match;
- `ambiguous`: masked or conflicting candidates;
- `no_match`: no exact case-bound record;
- `invalid_query`: malformed identifier or missing phone;
- `unavailable`: evidence ID is not bound to the case.

Every returned record can carry `evidence_id`, `source_file`, `source_line`, fields and validation warnings.

## 6. Three deterministic gates

```mermaid
flowchart TD
    I["Instruction or evidence input"] --> G1{"Gate 1\nEvidence and input valid?"}
    G1 -->|"No / rejected"| R1["Stop: report invalid or missing evidence"]
    G1 -->|"Yes"| G2{"Gate 2\nTool allowed and arguments valid?"}
    G2 -->|"No"| R2["Stop: block unauthorized or invalid action"]
    G2 -->|"Yes"| TOOL["Run controlled simulated local tool"]
    TOOL --> G3{"Gate 3\nOutput and source IDs valid?"}
    G3 -->|"No"| R3["Reject unsupported output"]
    G3 -->|"Yes / review required"| REVIEW["Respond or save for IO review"]
```

**Diagram 3: Three-gate safety architecture.** Gate 1 is evidence validation, Gate 2 is action authorization, and Gate 3 validates returned structure and evidence references.

### Gate 1 — evidence and input validation

`sanity_gate.py` uses source-specific schemas. It can return `passed`, `passed_with_warnings` or `rejected`. Invalid source files or missing required columns stop evidence use. Invalid rows are excluded but remain visible as preserved issues.

### Gate 2 — action and tool authorization

`action_gate.py` checks the active case, the user's role, the tool whitelist and required arguments. It permits only IO/Admin roles for the listed tools. Unknown tools and forbidden tools are blocked.

Explicitly forbidden actions include:

- `send_notice`
- `export_sensitive_data`
- `modify_official_record`
- `delete_evidence`
- `access_cross_case_memory`

Low-risk and medium-risk tools can be authorized. `generate_notice_draft` is high-risk, consequential and marked for IO review.

### Gate 3 — output and reference validation

`closure_gate.py` requires fixed fields including case ID, intent, status, selected tool, summary, claims, source refs and execution history. Every source ID must belong to the active case.

Supported claims require source IDs. Unsupported claims, cross-case IDs or malformed execution markers are rejected. A clarification or missing-information result is returned as incomplete rather than as a factual completion.

## 7. Bounded workflow and tool lifecycle

```mermaid
sequenceDiagram
    actor IO
    participant WF as Bounded workflow
    participant G2 as Gate 2
    participant Tool as Simulated tool
    participant G3 as Gate 3
    participant Mem as Memory and activity

    IO->>WF: Instruction and optional phone/candidate
    WF->>WF: Keyword intent classification
    WF->>WF: Build visible action plan
    WF->>G2: Active case, role, tool and arguments
    alt Unauthorized or invalid
        G2-->>WF: Blocked
        WF-->>IO: Stop and explain
    else Authorized
        G2-->>WF: Authorized
        WF->>Tool: Run local simulated function
        Tool-->>G3: Result and source refs
        G3-->>WF: Passed, incomplete or rejected
        WF->>Mem: Completed case summary and activity
        WF-->>IO: Answer, clarification or pending draft
    end
```

**Diagram 4: Agent/tool execution sequence.** The implementation uses deterministic keyword routing and local functions. It is not a live LLM or genuine ReAct loop.

The workflow supports these intent routes:

| Instruction intent | Planned tools |
|---|---|
| Draft/notice/letter/template | `search_case_evidence`, then `generate_notice_draft` |
| Correlate/link/compare/overlap | `correlate_cdr_ipdr` |
| Subscriber/CAF/operator/holder | `find_subscriber_details` |
| Memory/previous/history/summary/recall | `retrieve_case_memory` |
| Search/evidence/CDR/IPDR/phone lookup | `search_case_evidence` |

### Actual limits and lifecycle

- default `max_action_cycles`: **3**;
- default `max_attempts_per_tool`: **3**;
- default `tool_timeout_seconds`: **2.0**;
- session TTL: **28,800 seconds / 8 hours**;
- environment overrides exist for action cycles, attempts and timeout.

The orchestrator first records the tool as planned. Evidence tools pass through Gate 1. It then forces the active case and calls Gate 2. Authorized tools may retry only transient simulated failures or a timeout. Malformed or non-retryable errors stop immediately.

### Stop conditions

The workflow stops or requests clarification for:

- unknown instruction;
- missing or multiple phone identifiers;
- masked, invalid or no-match identifiers;
- ambiguous CAF or conflicting IPDR/ISP candidates;
- active-case mismatch or unauthorized role/tool;
- Gate 1 rejected evidence;
- retry limit or timeout;
- invalid output or cross-case source reference;
- consequential action approval requirement.

## 8. CDR, IPDR and CAF relationships

```mermaid
flowchart LR
    CDR["CDR evidence"] <-->|"Phone identifier"| IPDR["IPDR evidence"]
    CDR <-->|"IMEI"| IPDR
    CDR <-->|"Call time near session"| IPDR
    CDR <-->|"Phone identifier"| CAF["CAF candidate"]
    IPDR <-->|"Phone identifier"| CAF
    CDR --> REF["Evidence ID / file / line"]
    IPDR --> REF
    CAF --> REF
```

**Diagram 5: Evidence relationship map.** Shared identifiers create candidate links. They do not prove subscriber identity or person-to-person involvement.

The correlation implementation uses:

- CDR caller/called number, IPDR MSISDN and CAF mobile number;
- CDR/IPDR IMEI;
- CDR call timestamp and IPDR session start/end;
- a 30-minute window on each side of the CDR/IPDR timing comparison.

CDR and IPDR rows with the same IMEI are expanded into additional candidate CDR/IPDR links. CAF rows link to matched CDR/IPDR rows through the phone identifier.

The CAF lookup may produce multiple candidates if subscriber name/operator/status differs. It also marks ambiguity for conflicting IPDR ISP values. Ambiguity is resolved only by an IO-selected `candidate_id`; the software does not determine identity.

IPDR and CAF rows in the supplied sources do not carry FIR tags. Case binding represents them as shared sample sources and does not claim independent case assignment.

## 9. Case-scoped episodic memory and isolation

```mermaid
flowchart TB
    subgraph C1["Case A"]
        M1["Workflow summary slices"]
        E1["Evidence lookup references"]
        A1["Case activity"]
    end
    subgraph C2["Case B"]
        M2["Workflow summary slices"]
        E2["Evidence lookup references"]
        A2["Case activity"]
    end
    X["Cross-case memory request"] -. "Blocked" .-> C1
    X -. "Blocked" .-> C2
```

**Diagram 6: Case memory isolation.** Retrieval is filtered by `case_id`; the memory stores do not combine case contexts.

`episodic_memory.py` stores short deterministic summaries in `data/memory/agent_memory.json`. Evidence lookup context in `evidence_memory.py` stores the query, match status and evidence IDs rather than duplicating raw CSV rows.

The workflow updates memory after completed or incomplete workflows, not after Gate 3 rejection. Memory claims are marked deterministic and do not become evidence claims on their own.

This is prototype JSON memory, with strict in-code case filtering, not a vector database or learned memory system.

## 10. IO/Admin permissions, document drafts and human review

```mermaid
sequenceDiagram
    actor IO as Authoring IO
    participant API
    participant Draft as JSON document store
    actor Reviewer as Different IO or Admin

    IO->>API: Request notice draft
    API->>Draft: Save sample draft as pending
    Draft-->>IO: awaiting_io_review
    IO->>Draft: Optional edit
    Reviewer->>Draft: Approve or reject
    Draft-->>Reviewer: Update status and review record
    Note over Draft: notice_sent=false
    Note over Draft: legally_valid=false
```

**Diagram 7: Human-review sequence.** Approval or rejection changes only the prototype review status. No notice is sent.

Mock authentication uses `auth.json` hashed credentials and in-memory bearer sessions. Sessions last eight hours by default and disappear on backend restart.

- **IO:** can access only assigned cases and run permitted tools.
- **Admin:** can list and access all demo cases.
- `require_case_access` also blocks a non-Admin IO from a different assigned case.
- A document author cannot approve or reject their own draft.
- A different IO or Admin can approve or reject.
- The document remains marked `legally_valid: false` and `sent: false`.

This authentication and role model is for local demonstration. It is not production-grade police authentication or authorization.

## 11. Audit and activity history

`activity_log.py` writes append-style event records to `data/activity.json` using atomic JSON writes. Event examples include:

- case creation, selection and reopen;
- evidence validation and lookup;
- tool selection and gate decisions;
- simulated execution result or retry;
- memory updates;
- document creation, edit and review.

Records include event ID, case ID, user ID, type, timestamp and sanitized details. Password, token, secret and authorization keys are removed by the sanitizer. Activity lists are case-filtered, and the API requires assigned-IO or Admin access.

The audit log is a prototype trail, not a tamper-evident or externally verified chain of custody.

## 12. Bounded failure and stop flow

```mermaid
flowchart TD
    START["Workflow input"] --> I1{"Instruction and phone valid?"}
    I1 -->|"No"| C["Ask for clarification"]
    I1 -->|"Yes"| E{"Gate 1 evidence valid?"}
    E -->|"No"| E1["Stop: invalid evidence"]
    E -->|"Yes"| A{"Gate 2 tool authorized?"}
    A -->|"No"| A1["Stop: blocked tool"]
    A -->|"Yes"| T["Simulated tool execution"]
    T --> TF{"Transient failure?"}
    TF -->|"Yes, attempts remain"| TR["Retry"]
    TR --> T
    TF -->|"No attempts remain"| F["Stop: retry limit"]
    T --> O{"Gate 3 output valid?"}
    O -->|"No"| O1["Reject invalid output or refs"]
    O -->|"Approval required"| P["Save pending human review"]
    O -->|"Complete"| S["Return grounded result"]
```

**Diagram 8: Failure and stop flow.** The workflow is designed to stop with an explicit cause instead of silently fabricating or extending an action.

## 13. Deployment and runtime view

```mermaid
flowchart LR
    subgraph Browser["Browser runtime"]
        UI["Static HTML/CSS/JS UI"]
        MOCK["Synthetic mock state"]
        BRIDGE["Optional FastAPI bridge"]
    end
    subgraph Server["Local Python runtime"]
        API["FastAPI main.py"]
        GATES["Three deterministic gate modules"]
        WF["Workflow and simulated tools"]
    end
    subgraph Local["Local prototype persistence"]
        CSV["Synthetic CDR/IPDR/CAF CSV"]
        JSON["Cases, auth, memory, activity, documents"]
    end
    UI --> MOCK
    UI --> BRIDGE
    BRIDGE --> API
    API --> GATES
    GATES --> WF
    WF --> JSON
    WF --> CSV
```

**Diagram 9: Deployment/runtime view.** The static frontend and optional backend both use local demo data. JSON is prototype state; there is no PostgreSQL or external deployment.

Setup:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn src.backend.main:app --reload
python3 -m http.server 5173 -d src/frontend
```

Backend demo credentials can be seeded with:

```bash
ARAN_DEMO_PASSWORD=demo python3 -m src.backend.auth data/auth.json
```

Run verification:

```bash
pytest -q
```

The repository currently has 40 pytest tests covering the gates, evidence links, memory isolation, tool retry/timeout behavior, document review and JSON persistence.

## 14. Testing and demonstration walkthrough

1. Start FastAPI on port 8000 and the static frontend on port 5173.
2. Open the UI and state clearly that the login and evidence are synthetic.
3. Open `CASE-FIR-104-2026`.
4. Inspect CDR, IPDR and CAF source lines and validation status.
5. In backend mode, try `Search evidence for 9000022222`.
6. Try `Draft a notice for the operator associated with 9000022222`.
7. Inspect the action plan, Gate 1/2/3 states and source references.
8. Edit the resulting sample draft.
9. Approve or reject it with a different demo IO or Admin account.
10. Confirm `sent=false` and `legally_valid=false`.

The tests use fictional temporary datasets rather than real police records. Restart-persistence tests recreate a FastAPI app and verify that JSON state survives.

## 15. Known limitations

- There is no live local model or LLM.
- Intent classification is keyword-based.
- Tool functions operate on local CSV/JSON state only.
- The browser's folder intake and bank parsing are UI simulations.
- No PDF/OCR or general bank parsing is implemented.
- The UI has some Tamil branding, but no bilingual AI chat.
- Mock users and in-memory sessions are not production security.
- JSON stores are not encrypted, replicated or production audited.
- No notice is sent and no legal advice is generated.
- No accuracy, speed or operational productivity has been measured.
- No real police-system or external integration is demonstrated.

## 16. Future scope

Future work must remain clearly separated from current functionality:

- approved and authenticated evidence ingestion;
- validated bank and PDF/OCR extraction;
- source and schema quality tooling;
- a reviewed Tamil/English interface;
- optional live model integration behind all existing gates;
- vetted legal research with authoritative citations;
- external tool adapters only for authorized low-risk or review-required actions;
- PostgreSQL/object storage and deployment-level access controls;
- tamper-evident audit and retention controls;
- controlled offline deployment and synchronization evaluation.

Real deployment requires department-approved controls, legal review and independent validation. None of these future items should be represented as current prototype capability.
