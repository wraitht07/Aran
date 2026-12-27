"""Aran backend — FastAPI application over local JSON persistence.

Simulated bounded agent; no LLM, no real tool execution, no production auth.
"""

from __future__ import annotations

from typing import Any, Literal, Optional

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from .action_gate import ActionGate
from .activity_log import ActivityLog
from .agent.episodic_memory import EpisodicMemory
from .agent.tool_call import ToolOrchestrator
from .agent.workflow import BoundedWorkflow
from .auth import AuthError, AuthStore, DemoUser, InvalidCredentials, Unauthorized
from .case_store import CaseError, CaseNotFound, CaseStore
from .closure_gate import REQUIRED_OUTPUT_FIELDS
from .config import BackendConfig
from .document_store import AmbiguousRecipient, DocumentError, DocumentNotFound, DocumentStore
from .evidence_memory import EvidenceMemory
from .evidence_store import EvidenceStore
from .json_store import JsonStoreError
from .sanity_gate import SCHEMAS, validate_evidence_file


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=100)
    password: str = Field(..., min_length=1, max_length=200)


class CreateCaseRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    fir_number: Optional[str] = None
    description: Optional[str] = None
    assigned_io: str = Field(default="USR-IO-01", min_length=1, max_length=100)
    folder_ref: Optional[str] = None
    focus_phone: Optional[str] = None
    case_tags: list[str] = Field(default_factory=list)


class UpdateCaseRequest(BaseModel):
    title: Optional[str] = None
    fir_number: Optional[str] = None
    description: Optional[str] = None
    assigned_io: Optional[str] = None
    folder_ref: Optional[str] = None
    focus_phone: Optional[str] = None
    status: Optional[str] = None
    case_tags: Optional[list[str]] = None


class ReopenCaseRequest(BaseModel):
    reason: Optional[str] = None


class ChatRequest(BaseModel):
    instruction: str = Field(..., min_length=1, max_length=1000)
    phone: Optional[str] = None
    candidate_id: Optional[str] = None
    requested_tool: Optional[str] = Field(
        default=None,
        description="Optional tool name requested by the IO; still subject to Gate 2 authorization.",
    )


class CreateDocumentRequest(BaseModel):
    phone: str = Field(..., min_length=10, max_length=10)
    candidate_id: Optional[str] = None


class EditDocumentRequest(BaseModel):
    new_body: str = Field(..., min_length=1, max_length=5000)


class ReviewDocumentRequest(BaseModel):
    decision: Literal["approve", "reject"]
    notes: Optional[str] = None


def _error_response(code: str, message: str, details: Any = None, status_code: int = 400) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error": {"code": code, "message": message, "details": details}},
    )


def create_app(config: BackendConfig | None = None) -> FastAPI:
    config = config or BackendConfig.from_env()
    app = FastAPI(
        title="Aran Backend Prototype",
        description=(
            "Local FastAPI prototype for a case-scoped cybercrime investigation workflow. "
            "Three deterministic sanity gates and a simulated bounded agent; no LLM inference "
            "and no real tool or notice execution."
        ),
        version="0.1.0",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(config.cors_origins),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Initialize CaseStore first so evidence bindings inherit case tags.
    case_store = CaseStore(config)
    auth_store = AuthStore(config)
    evidence_store = EvidenceStore(config)
    evidence_memory = EvidenceMemory(config)
    episodic_memory = EpisodicMemory(config)
    document_store = DocumentStore(config)
    activity_log = ActivityLog(config)
    action_gate = ActionGate(config, case_store)
    orchestrator = ToolOrchestrator(
        config,
        case_store=case_store,
        evidence_store=evidence_store,
        action_gate=action_gate,
        episodic_memory=episodic_memory,
        document_store=document_store,
        evidence_memory=evidence_memory,
        activity_log=activity_log,
    )
    workflow = BoundedWorkflow(
        config,
        case_store=case_store,
        orchestrator=orchestrator,
        evidence_store=evidence_store,
        episodic_memory=episodic_memory,
        activity_log=activity_log,
    )
    app.state.services = {
        "config": config,
        "case_store": case_store,
        "auth_store": auth_store,
        "evidence_store": evidence_store,
        "evidence_memory": evidence_memory,
        "episodic_memory": episodic_memory,
        "document_store": document_store,
        "activity_log": activity_log,
        "action_gate": action_gate,
        "orchestrator": orchestrator,
        "workflow": workflow,
    }

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(request: Request, exc: RequestValidationError):
        return _error_response("validation_error", "Request validation failed", exc.errors(), 422)

    @app.exception_handler(InvalidCredentials)
    async def invalid_credentials_handler(request: Request, exc: InvalidCredentials):
        return _error_response("invalid_credentials", str(exc), status_code=401)

    @app.exception_handler(Unauthorized)
    async def unauthorized_handler(request: Request, exc: Unauthorized):
        return _error_response("unauthorized", str(exc), status_code=403 if "Role" in str(exc) else 401)

    @app.exception_handler(CaseNotFound)
    async def case_not_found_handler(request: Request, exc: CaseNotFound):
        return _error_response("case_not_found", str(exc), status_code=404)

    @app.exception_handler(DocumentNotFound)
    async def document_not_found_handler(request: Request, exc: DocumentNotFound):
        return _error_response("document_not_found", str(exc), status_code=404)

    @app.exception_handler(AmbiguousRecipient)
    async def ambiguous_recipient_handler(request: Request, exc: AmbiguousRecipient):
        return _error_response("ambiguous_recipient", str(exc), status_code=409)

    async def domain_error_handler(request: Request, exc: Exception):
        return _error_response("bad_request", str(exc), status_code=400)

    for _exc_class in (CaseError, DocumentError, AuthError, JsonStoreError, ValueError):
        app.add_exception_handler(_exc_class, domain_error_handler)

    @app.exception_handler(HTTPException)
    async def http_error_handler(request: Request, exc: HTTPException):
        return _error_response("http_error", str(exc.detail), status_code=exc.status_code)

    def get_current_user(request: Request) -> DemoUser:
        header = request.headers.get("authorization", "")
        token = header[7:].strip() if header.lower().startswith("bearer ") else request.headers.get("x-session-token", "")
        if not token:
            raise Unauthorized("Missing session token; call POST /auth/login")
        return app.state.services["auth_store"].resolve_token(token)

    def require_case_access(user: DemoUser, case_id: str) -> dict[str, Any]:
        case = app.state.services["case_store"].get_case(case_id)
        assigned = case.get("assigned_io")
        if user.role != "Admin" and assigned not in (user.user_id, user.username):
            raise Unauthorized("User is not the assigned IO for this case")
        return case

    def log_event(event_type: str, outcome: str, user: DemoUser, case_id: str | None = None, details: dict[str, Any] | None = None) -> None:
        app.state.services["activity_log"].log(
            event_type=event_type, outcome=outcome,
            user_id=user.user_id, case_id=case_id, details=details,
        )

    @app.get("/health")
    def health() -> dict[str, Any]:
        return {
            "status": "ok",
            "service": "aran-backend",
            "simulated_agent": True,
            "persistence": "local_json",
            "gates": ["gate_1_sanity", "gate_2_action", "gate_3_closure"],
        }

    @app.post("/auth/login")
    def login(payload: LoginRequest) -> dict[str, Any]:
        result = app.state.services["auth_store"].login(payload.username, payload.password)
        app.state.services["activity_log"].log(
            event_type="login", outcome="success", user_id=result["user"]["user_id"],
            details={"username": payload.username, "role": result["user"]["role"]},
        )
        return result

    @app.get("/auth/me")
    def me(user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        return {"user": {"user_id": user.user_id, "username": user.username, "role": user.role, "display_name": user.display_name}}

    @app.get("/cases")
    def list_cases(user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        cases = app.state.services["case_store"].list_cases()
        if user.role != "Admin":
            cases = [
                c for c in cases
                if c.get("assigned_io") in (user.user_id, user.username)
            ]
        return {"cases": cases}

    @app.post("/cases", status_code=201)
    def create_case(payload: CreateCaseRequest, user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        case = app.state.services["case_store"].create_case(
            title=payload.title,
            assigned_io=payload.assigned_io,
            fir_number=payload.fir_number,
            description=payload.description,
            folder_ref=payload.folder_ref,
            focus_phone=payload.focus_phone,
            case_tags=payload.case_tags,
            created_by=user.user_id,
        )
        # Bind a case-scoped evidence view at creation time.
        app.state.services["evidence_store"].bind_case(case["case_id"], case.get("case_tags", []))
        log_event("case_creation", "created", user, case["case_id"], {"title": case["title"]})
        return {"case": case}

    @app.get("/cases/{case_id}")
    def get_case(case_id: str, user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        case = require_case_access(user, case_id)
        log_event("case_access", "opened", user, case_id)
        return {"case": case}

    @app.patch("/cases/{case_id}")
    def update_case(case_id: str, payload: UpdateCaseRequest, user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        require_case_access(user, case_id)
        case = app.state.services["case_store"].update_metadata(
            case_id,
            title=payload.title,
            fir_number=payload.fir_number,
            description=payload.description,
            assigned_io=payload.assigned_io,
            folder_ref=payload.folder_ref,
            focus_phone=payload.focus_phone,
            status=payload.status,
            case_tags=payload.case_tags,
        )
        log_event("case_update", "updated", user, case_id)
        return {"case": case}

    @app.post("/cases/{case_id}/select")
    def select_case(case_id: str, user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        require_case_access(user, case_id)
        case = app.state.services["case_store"].select_active_case(case_id)
        log_event("case_selection", "active", user, case_id)
        return {"active_case": case}

    @app.post("/cases/{case_id}/reopen")
    def reopen_case(case_id: str, payload: Optional[ReopenCaseRequest] = None, user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        require_case_access(user, case_id)
        case = app.state.services["case_store"].reopen_case(
            case_id, user_id=user.user_id, reason=(payload.reason if payload else "") or ""
        )
        log_event("case_reopen", "reopened", user, case_id, {"reason": (payload.reason if payload else None)})
        return {"case": case}

    @app.get("/cases/{case_id}/evidence")
    def get_evidence(case_id: str, source_type: Optional[str] = None, user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        require_case_access(user, case_id)
        result = app.state.services["evidence_store"].list_evidence(case_id, source_type=source_type)
        log_event("evidence_validation", result["gate_1"]["status"], user, case_id, {"source_type": source_type})
        return result

    @app.get("/cases/{case_id}/evidence/search")
    def search_evidence(
        case_id: str,
        phone: Optional[str] = None,
        evidence_id: Optional[str] = None,
        source_type: Optional[str] = None,
        candidate_id: Optional[str] = None,
        user: DemoUser = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_case_access(user, case_id)
        result = app.state.services["evidence_store"].lookup(
            case_id, phone=phone, evidence_id=evidence_id,
            source_type=source_type, candidate_id=candidate_id,
        )
        log_event("evidence_lookup", result["match_status"], user, case_id, {"phone": phone, "evidence_id": evidence_id})
        return result

    @app.get("/cases/{case_id}/evidence/integrity")
    def evidence_integrity(case_id: str, user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        require_case_access(user, case_id)
        return {"case_id": case_id, "files": app.state.services["evidence_store"].integrity_for_case(case_id)}

    @app.get("/cases/{case_id}/memory")
    def get_memory(case_id: str, limit: Optional[int] = None, user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        require_case_access(user, case_id)
        slices = app.state.services["episodic_memory"].get_case_memory(case_id, limit=limit)
        log_event("memory_retrieval", "completed", user, case_id, {"slice_count": len(slices)})
        return {
            "case_id": case_id,
            "case_summary": app.state.services["episodic_memory"].case_summary(case_id),
            "slices": slices,
            "evidence_context": app.state.services["evidence_memory"].get_case_context(case_id),
            "deterministic_only": True,
            "case_isolated": True,
        }

    @app.post("/cases/{case_id}/chat")
    def chat(case_id: str, payload: ChatRequest, user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        require_case_access(user, case_id)
        # Keep the global "active case" consistent with the case being worked on.
        app.state.services["case_store"].select_active_case(case_id)
        return app.state.services["workflow"].run(
            case_id=case_id,
            user=user,
            instruction=payload.instruction,
            phone=payload.phone,
            candidate_id=payload.candidate_id,
            requested_tool=payload.requested_tool,
        )

    @app.get("/cases/{case_id}/activity")
    def get_activity(case_id: str, limit: int = 100, user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        require_case_access(user, case_id)
        return {
            "case_id": case_id,
            "events": app.state.services["activity_log"].for_case(case_id, limit=limit),
            "case_isolated": True,
        }

    @app.get("/cases/{case_id}/documents")
    def get_documents(case_id: str, user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        require_case_access(user, case_id)
        return {"case_id": case_id, "documents": app.state.services["document_store"].list_for_case(case_id)}

    @app.post("/cases/{case_id}/documents", status_code=201)
    def create_document(case_id: str, payload: CreateDocumentRequest, user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        case = require_case_access(user, case_id)
        lookup = app.state.services["evidence_store"].lookup(
            case_id, phone=payload.phone, candidate_id=payload.candidate_id
        )
        draft = app.state.services["document_store"].create_draft(
            case_id=case_id, phone=payload.phone, lookup=lookup,
            created_by=user.user_id, fir_number=case.get("fir_number"),
        )
        log_event("document_creation", "awaiting_io_review", user, case_id, {"document_id": draft["document_id"]})
        return {
            "document": draft,
            "gate_1": lookup["gate_1"],
            "gate_3": {
                "gate": "gate_3_closure",
                "passed": bool(draft["source_ids"]) and bool(draft["recipient_candidate"]["source_ids"]),
                "status": "passed" if draft["source_ids"] else "rejected",
                "source_refs_valid": bool(draft["source_ids"]),
                "note": "Draft fields and evidence references checked; not legally valid and not sent.",
            },
        }

    @app.patch("/documents/{document_id}")
    def edit_document(document_id: str, payload: EditDocumentRequest, user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        document = app.state.services["document_store"].get(document_id)
        require_case_access(user, document["case_id"])
        updated = app.state.services["document_store"].edit_draft(
            document_id, new_body=payload.new_body, edited_by=user.user_id
        )
        log_event("document_edit", f"version_{updated['version']}", user, document["case_id"], {"document_id": document_id})
        return {"document": updated}

    @app.get("/documents/{document_id}")
    def get_document(document_id: str, user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        document = app.state.services["document_store"].get(document_id)
        require_case_access(user, document["case_id"])
        return {"document": document}

    @app.post("/documents/{document_id}/review")
    def review_document(document_id: str, payload: ReviewDocumentRequest, user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        document = app.state.services["document_store"].get(document_id)
        require_case_access(user, document["case_id"])
        reviewed = app.state.services["document_store"].review_draft(
            document_id, decision=payload.decision, reviewer_id=user.user_id, notes=payload.notes
        )
        log_event("document_review", reviewed["status"], user, document["case_id"], {"document_id": document_id})
        return {"document": reviewed}

    @app.get("/gates")
    def gate_catalog(user: DemoUser = Depends(get_current_user)) -> dict[str, Any]:
        return {
            "gate_1_sanity": {"description": "Evidence file, schema and record validation", "schemas": {k: v["expected_columns"] for k, v in SCHEMAS.items()}},
            "gate_2_action": {"tools": app.state.services["action_gate"].list_tools()},
            "gate_3_closure": {"required_output_fields": REQUIRED_OUTPUT_FIELDS},
            "note": "Deterministic Python gates; the simulated agent cannot override them.",
        }

    return app


app = create_app()

if __name__ == "__main__":
    import uvicorn

    uvicorn.run("src.backend.main:app", host="127.0.0.1", port=8000, reload=False)
