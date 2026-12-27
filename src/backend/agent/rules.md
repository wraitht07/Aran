# Aran Simulated Bounded Agent — Rules (ZeroDrift-inspired, deterministic)

This is **not** an LLM or an AI reasoning system. No Ollama, llama.cpp, MLX,
OpenAI or external inference API is used. Every decision below is ordinary,
inspectable Python code.

## 1. Intent recognition (predefined patterns only)

| Intent | Example instruction phrases | Selected tool |
| --- | --- | --- |
| `search_evidence` | "search", "evidence", "CDR", "IPDR", "lookup", phone number | `search_case_evidence` |
| `subscriber_details` | "subscriber", "CAF", "operator", "who owns" | `find_subscriber_details` |
| `correlate` | "correlate", "link", "compare CDR and IPDR" | `correlate_cdr_ipdr` |
| `recall_memory` | "memory", "history", "summary", "previous" | `retrieve_case_memory` |
| `draft_notice` | "draft", "notice", "letter" | `generate_notice_draft` |

Unrecognised instructions return a **clarification request**; the agent never guesses.

## 2. Visible action plan

Each response includes an action plan with the identified intent, selected tool,
reason for selection, information used, active case and required approvals.

## 3. Gate order (deterministic, no overrides)

1. Gate 1 (`sanity_gate.py`) validates evidence files/records whenever evidence
   input is involved.
2. Gate 2 (`action_gate.py`) authorizes tool execution against active case,
   user role, tool whitelist, validated arguments and risk classification.
3. Simulated execution uses only local sample evidence functions.
4. Gate 3 (`closure_gate.py`) validates output structure, source references
   and unsupported claims before returning.

## 4. Bounded execution limits (configurable, independent)

- `max_attempts_per_tool = 3` (includes initial attempt).
- `max_action_cycles = 3` tool-action cycles per user request.
- `tool_timeout_seconds = 2.0` per simulated tool execution.
- No retry on invalid input, authorization denial or ambiguity.
- Stop immediately on authorization failure, repeated tool failure or ambiguity.

## 5. Clarification and safety rules

- If multiple CAF candidates or conflicting ISP/operator records match a phone
  number, ask the IO to choose a `candidate_id`; do not pick one automatically.
- Masked numbers (e.g. `98409XXXXX`) are never exact-match identifiers.
- Never invent recipients, subscriber names, phone numbers or legal details.
- `generate_notice_draft` only populates a sample template with evidence-backed
  source references; it saves a draft with status `awaiting_io_review`.
- Sending notices, exporting sensitive data and modifying official records are
  explicitly forbidden tools and can never execute automatically.

## 6. Honest labelling

Every tool execution in the API response is marked `simulated: true` and uses
only the controlled local functions in `tool_call.py`. Memory summaries are
deterministic string templates, not LLM summaries.
