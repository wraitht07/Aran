/* ARAN — Investigative Workbench frontend prototype.
 * Plain HTML/CSS/JS. Mock data lives in mock-data.js; simulation lives in SIM;
 * optional real FastAPI endpoints are accessed only through BACKEND below.
 */
(function () {
  "use strict";

  const M = window.ARAN_MOCK;
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const uid = (p) => p + "-" + Math.random().toString(36).slice(2, 8).toUpperCase();
  const fmtBytes = (n) => (n > 1024 ? (n / 1024).toFixed(1) + " KB" : n + " B");
  const mask = (v) => (v && /^\d{10}$/.test(v) ? v.slice(0, 5) + "••" + v.slice(-3) : (v || "—"));
  const istNow = () => {
    const parts = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
    }).format(new Date());
    return parts + " IST";
  };
  const stamp = () => {
    const d = new Date();
    const p = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
    }).formatToParts(d).reduce((a, x) => (a[x.type] = x.value, a), {});
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}+05:30`;
  };
  const statusChip = (s) => `<span class="status-tag ${esc(s)}">${esc(s.toUpperCase())}</span>`;
  const kindChip = (k) => {
    const cls = k === "Observed record" || k === "IO-reviewed finding" ? "ok" : k === "Possible association" ? "warn" : "info";
    return `<span class="chip ${cls}">${esc(k)}</span>`;
  };
  const GATE_LABEL = {
    idle: "Not run", simulated_pass: "Simulated pass", simulated_warn: "Simulated pass · warnings",
    simulated_fail: "Simulated failure", awaiting_review: "Awaiting review", blocked: "Blocked",
    passed: "Passed (deterministic check)", incomplete: "Incomplete (backend check)",
    rejected: "Rejected (backend check)"
  };
  const GATE_CLASS = {
    idle: "idle", simulated_pass: "pass", simulated_warn: "warn", simulated_fail: "fail",
    awaiting_review: "await", blocked: "fail", passed: "pass", incomplete: "warn", rejected: "fail"
  };

  /* ---------------- STATE (demo data in memory; only UI prefs in localStorage) ---------------- */
  const S = {
    user: null, mode: "io", activeCaseId: null, activeTab: "overview",
    cases: clone(M.CASES),
    files: {}, records: {}, documents: {},
    activity: clone(M.ACTIVITY),
    notifications: clone(M.NOTIFICATIONS),
    memory: clone(M.MEMORY),
    agentByCase: {},
    intake: { active: false, step: 1, folderLabel: "", candidates: [], selected: [], result: null, simulated: false },
    evidenceView: "files", evidenceFilter: { q: "", category: "all", status: "all" },
    activityFilter: "all", adminSection: "users", adminFilter: "",
    groupsOpen: { ongoing: true, pending: true, completed: true }, statusFilter: "all",
    theme: localStorage.getItem("aran-theme") === "light" ? "light" : "dark",
    leftCollapsed: localStorage.getItem("aran-left-collapsed") === "1",
    rightCollapsed: localStorage.getItem("aran-right-collapsed") === "1",
    mobile: "workspace",
    backend: { connected: false, url: "http://127.0.0.1:8000", token: null, user: null, health: null, gateStates: {} },
    lastTrigger: null
  };

  function ioName(id) { return (M.USERS_BY_ID[id] && M.USERS_BY_ID[id].name) || id; }
  function filesOf(caseId) { return S.files[caseId] || (S.files[caseId] = []); }
  function recordsOf(caseId) { return S.records[caseId] || (S.records[caseId] = []); }
  function docsOf(caseId) { return S.documents[caseId] || (S.documents[caseId] = clone(M.DOCUMENTS[caseId] || [])); }
  function activeCase() { return S.cases.find((c) => c.case_id === S.activeCaseId) || null; }
  function agentOf(caseId) {
    const id = caseId || S.activeCaseId;
    if (!S.agentByCase[id]) S.agentByCase[id] = {
      status: "Ready", messages: [], flow: null, trace: null,
      gates: { gate_1_sanity: "idle", gate_2_action: "idle", gate_3_closure: "idle" },
      note: { stage: null, purpose: "", phone: "", candidates: [], documentId: null }
    };
    return S.agentByCase[id];
  }

  /* ---------------- SMALL UI HELPERS ---------------- */
  let toastTimer = null;
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
  }
  function openDialog(id, trigger) {
    S.lastTrigger = trigger || document.activeElement;
    const dlg = $("#" + id);
    if (dlg && !dlg.open) dlg.showModal();
  }
  function closeDialog(id) {
    const dlg = $("#" + id);
    if (dlg && dlg.open) dlg.close();
    if (S.lastTrigger && S.lastTrigger.nodeType === 1 && document.contains(S.lastTrigger)) S.lastTrigger.focus();
  }
  function logEvent(action, outcome, details, caseId) {
    S.activity.unshift({
      event_id: uid("EVT"), case_id: caseId || S.activeCaseId || "—",
      actor: S.user ? `${S.user.name} (${S.user.id})` : "System",
      timestamp: stamp(), action: action, outcome: outcome, details: details || ""
    });
  }
  function addNotification(text, caseId) {
    S.notifications.unshift({ id: uid("N"), time: istNow().replace(" IST", "") + " IST", text, case_id: caseId || S.activeCaseId, unread: true });
    $("#notifBadge").textContent = String(S.notifications.filter((n) => n.unread).length);
  }
  function gateChips(gates) {
    return `<div class="gate-row" role="group" aria-label="Three deterministic gates">` +
      ["gate_1_sanity", "gate_2_action", "gate_3_closure"].map((g) => {
        const st = (gates && gates[g]) || "idle";
        return `<button type="button" class="gate ${GATE_CLASS[st] || "idle"}" data-gate="${g}" data-gate-state="${esc(st)}" title="Inspect ${esc(M.GATES[g].label)} checks">${esc(M.GATES[g].short)} · ${esc(GATE_LABEL[st] || st)}</button>`;
      }).join("") + `</div>`;
  }
  function gateStrip(title, gates, note) {
    return `<div class="gate-strip">` + ["gate_1_sanity", "gate_2_action", "gate_3_closure"].map((g) => {
      const st = (gates && gates[g]) || "idle";
      return `<button type="button" class="gate-card ${GATE_CLASS[st] || "idle"}" data-gate="${g}" data-gate-state="${esc(st)}">
        <span class="g-name">${esc(M.GATES[g].label)} <span>${esc(st === "simulated_pass" ? "SIM" : "")}</span></span>
        <span class="g-state">${esc(GATE_LABEL[st] || st)}</span>
      </button>`;
    }).join("") + `</div>` + (note ? `<p class="hint">${esc(note)}</p>` : "");
  }
  function srcRefs(ids) {
    if (!ids || !ids.length) return `<span class="hint">No case-bound source references</span>`;
    return `<div class="ref-list">` + ids.slice(0, 10).map((id) =>
      `<button type="button" class="src-btn" data-source="${esc(id)}">${esc(id)}</button>`).join("") + `</div>`;
  }
  function findRecord(caseId, id) { return recordsOf(caseId).find((r) => r.evidence_id === id); }
  function downloadSample(name, obj) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("Sample export downloaded — synthetic demo data only");
  }

  /* ---------------- OPTIONAL REAL BACKEND BRIDGE (endpoints from src/backend/main.py only) ---------------- */
  const BACKEND = {
    async health() {
      const r = await fetch(this.url + "/health", { signal: AbortSignal.timeout(900) });
      if (!r.ok) throw new Error("health " + r.status);
      return r.json();
    },
    async req(path, opts) {
      const o = Object.assign({ headers: { "Content-Type": "application/json" } }, opts || {});
      if (S.backend.token) o.headers.Authorization = "Bearer " + S.backend.token;
      const r = await fetch(this.url + path, o);
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((body.error && body.error.message) || ("HTTP " + r.status));
      return body;
    },
    async login(username, password) {
      const res = await this.req("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) });
      S.backend.token = res.access_token;
      S.backend.user = res.user;
      S.backend.connected = true;
      await this.syncAll();
      return res.user;
    },
    disconnect() {
      S.backend.token = null; S.backend.user = null; S.backend.connected = false; S.backend.gateStates = {};
      S.cases = clone(M.CASES); S.activity = clone(M.ACTIVITY);
      S.files = {}; S.records = {}; S.documents = {};
      S.activeCaseId = S.cases[0].case_id;
      renderAll();
    },
    async syncAll() {
      const data = await this.req("/cases");
      S.cases = (data.cases || []).map((c) => ({
        case_id: c.case_id, title: c.title,
        status: c.status === "open" ? "ongoing" : c.status,
        assigned_io: c.assigned_io, fir_number: c.fir_number || "—",
        folder_ref: c.folder_ref || "—", focus_phone: c.focus_phone || "9444012345",
        case_tags: c.case_tags || [], created_at: c.created_at, updated_at: c.updated_at,
        description: c.description || "", last_activity: c.updated_at, pending_actions: 0,
        related_cases: [], folder_assigned: Boolean(c.folder_ref), parsed_confirmed: true,
        intake_note: "Loaded from local FastAPI backend (case-bound deterministic evidence view)."
      }));
      if (!S.cases.some((c) => c.case_id === S.activeCaseId)) S.activeCaseId = S.cases[0] && S.cases[0].case_id;
      if (S.activeCaseId) await this.select(S.activeCaseId);
    },
    async select(caseId) {
      S.activeCaseId = caseId;
      await this.req(`/cases/${encodeURIComponent(caseId)}/select`, { method: "POST" });
      const [ev, act, mem, docs] = await Promise.all([
        this.req(`/cases/${encodeURIComponent(caseId)}/evidence`),
        this.req(`/cases/${encodeURIComponent(caseId)}/activity`),
        this.req(`/cases/${encodeURIComponent(caseId)}/memory`),
        this.req(`/cases/${encodeURIComponent(caseId)}/documents`)
      ]);
      S.records[caseId] = (ev.records || []).concat(ev.excluded_invalid_records || []).map((r) => ({
        evidence_id: r.evidence_id, category: r.source_type,
        source_file: r.source_file, source_line: r.source_line,
        status: r.validation_status === "invalid" ? "rejected" : (r.warnings && r.warnings.length ? "warning" : "valid"),
        fields: r.fields || {}, warnings: r.warnings || [], issues: r.issues || []
      }));
      S.files[caseId] = Object.keys(ev.gate_1.sources || {}).map((k) => {
        const src = ev.gate_1.sources[k];
        return {
          file_id: "BF-" + k, name: src.file, path: src.file, category: k,
          size: 0, imported_at: ev.binding.bound_at, import_status: "Backend inventory",
          integrity_status: "Computed by backend Gate 1", processing_status: src.status,
          sha256: "See /cases/{id}/evidence/integrity", source_ref: src.file,
          preview: (S.records[caseId] || []).filter((r) => r.category === k).slice(0, 8).map((r) =>
            `L${r.source_line}: ${Object.entries(r.fields).map(([a, b]) => a + "=" + (b || "")).join(",")}`),
          detected_by: "backend Gate 1 schema"
        };
      });
      S.activity = (act.events || []).slice().reverse().map((e) => ({
        event_id: e.event_id, case_id: e.case_id, actor: e.user_id || "backend",
        timestamp: e.timestamp, action: e.event_type, outcome: e.outcome,
        details: JSON.stringify(e.details || {})
      }));
      const slices = (mem.slices || []).map((s) => ({
        id: s.memory_id, type: s.memory_type, time: s.created_at,
        content: s.content, sources: s.source_ids || []
      }));
      S.memory[caseId] = { summary: mem.case_summary || "", slices, last_updated: slices.length ? slices[slices.length - 1].time : stamp() };
      S.documents[caseId] = (docs.documents || []).map((d) => ({
        document_id: d.document_id, document_type: d.document_type, title: d.title,
        status: d.status, version: d.version, created_at: d.created_at, updated_at: d.updated_at,
        created_by: d.created_by, source_ids: d.source_ids || [], recipient: d.recipient_candidate,
        body: d.body, versions: d.versions || [], sent: false, legally_valid: false, simulated: false
      }));
      // Genuine deterministic gate results from the Python backend.
      const g1 = ev.gate_1 && ev.gate_1.status;
      S.backend.gateStates[caseId] = {
        gate_1_sanity: g1 === "passed" ? "passed" : (g1 ? "incomplete" : "idle"),
        gate_2_action: "idle", gate_3_closure: "idle"
      };
    },
    async chat(caseId, instruction, opts) {
      const body = { instruction };
      if (opts && opts.phone) body.phone = opts.phone;
      if (opts && opts.candidate_id) body.candidate_id = opts.candidate_id;
      return this.req(`/cases/${encodeURIComponent(caseId)}/chat`, { method: "POST", body: JSON.stringify(body) });
    }
  };

  /* ---------------- SIMULATION LAYER (local prototype; no real tools) ---------------- */
  const SIM = {
    defaultGates(mode, risk, approval) {
      const g2 = mode === "blocked" ? "blocked" : approval ? "awaiting_review" : "simulated_pass";
      return { gate_1_sanity: mode === "blocked" ? "blocked" : "simulated_pass", gate_2_action: g2, gate_3_closure: "idle" };
    },
    detectTool(text, forcedMode) {
      const t = (text || "").toLowerCase();
      if (/(send\s+notice|transmit|delete\s+evidence|modify\s+official|export\s+sensitive|send\s+email|access\s+cross)/i.test(t))
        return { tool: "FORBIDDEN", risk: "high", approval: true, reason: "Explicitly forbidden by Gate 2 policy; consequential transmission or evidence alteration is never executed." };
      if (forcedMode === "notice" || /\b(notice|draft|letter)\b/.test(t))
        return { tool: "generate_notice_draft", risk: "high", approval: true, reason: "Drafting a consequential notice requires evidence retrieval and explicit IO approval; never sends." };
      if (/correlat|link|overlap|imei|cdr.*ipdr/i.test(t))
        return { tool: "correlate_cdr_ipdr", risk: "low", approval: false, reason: "Low-risk read-only correlation across case-bound shared identifiers." };
      if (/subscriber|caf|holder|owner|kyc/i.test(t))
        return { tool: "find_subscriber_details", risk: "medium", approval: true, reason: "CAF candidate retrieval is medium risk: IO approval required and identity is never inferred from a number alone." };
      if (/memory|previous|history|recall/i.test(t))
        return { tool: "retrieve_case_memory", risk: "low", approval: false, reason: "Read-only access to case-isolated episodic memory slices." };
      return { tool: "search_case_evidence", risk: "low", approval: false, reason: "Low-risk lookup of case-bound evidence records; source references are retained." };
    },
    phones(text) {
      return (String(text || "").match(/(?:^|[^\d])([6-9]\d{9})(?!\d)/g) || []).map((s) => s.replace(/[^\d]/g, ""));
    },
    candidatesFor(caseId, phone) {
      return recordsOf(caseId).filter((r) => r.category === "CAF" && r.fields.Mobile_Number === phone && r.status !== "rejected");
    },
    createTrace(caseId, request, decision, phone, note) {
      return {
        id: uid("WF"), caseId, request, status: "Preparing requested action",
        selectedTool: decision.tool, selectionReason: decision.reason,
        risk: decision.risk, approvalRequired: decision.approval,
        gates: this.defaultGates(decision.tool === "FORBIDDEN" ? "blocked" : "normal", decision.risk, decision.approval),
        params: { case_id: caseId, phone: phone ? mask(phone) : "not specified", mode: "simulated" },
        steps: ["Preparing requested action", "Retrieving case evidence", "Checking permissions", "Simulated execution", "Result gate"],
        claims: [], sourceRefs: [], result: null, nextStep: "", note: note || ""
      };
    },
    runTool(caseId, trace, phone) {
      const tool = trace.selectedTool;
      const recs = recordsOf(caseId);
      let claims = [], refs = [], result = null, next = "IO may inspect source references or request another bounded action.";
      if (tool === "FORBIDDEN") {
        trace.status = "Stopped"; trace.gates.gate_2_action = "blocked"; trace.gates.gate_3_closure = "blocked";
        trace.result = "Blocked by Gate 2 forbidden-tool list. No action was simulated.";
        trace.nextStep = "Select a permitted low, medium or high-risk review action.";
        return { blocked: true };
      }
      if (tool === "search_case_evidence") {
        const matches = recs.filter((r) => r.status !== "rejected" && Object.values(r.fields).some((v) => v === phone));
        const masked = recs.filter((r) => Object.values(r.fields).some((v) => /^\d{5}X{5}$/.test(v || "")));
        refs = matches.map((r) => r.evidence_id);
        claims = [
          { text: `Found ${matches.length} case-bound record(s) referencing ${mask(phone)} in ${caseId}.`, kind: "Observed record", src: refs },
          { text: `Masked identifier rows (${masked.length}) were not treated as exact matches.`, kind: "Unverified lead", src: masked.map((r) => r.evidence_id) }
        ];
        result = `Observed ${matches.length} record(s) across ${[...new Set(matches.map((r) => r.category))].join(", ") || "no categories"}. A matching phone number does not establish identity.`;
        trace.gates.gate_3_closure = "simulated_pass";
      } else if (tool === "correlate_cdr_ipdr") {
        const cdr = recs.filter((r) => r.category === "CDR" && r.status !== "rejected");
        const ipdr = recs.filter((r) => r.category === "IPDR" && r.status !== "rejected");
        const imeis = new Set([...cdr, ...ipdr].filter((r) => Object.values(r.fields).some((v) => v === phone)).map((r) => r.fields.IMEI || r.fields.IMEI).filter(Boolean));
        const links = [];
        ipdr.forEach((i) => cdr.forEach((c) => {
          if (i.fields.IMEI && i.fields.IMEI === c.fields.IMEI && (imeis.has(i.fields.IMEI) || phone == null)) {
            const key = c.evidence_id + " ↔ " + i.evidence_id;
            if (!links.includes(key)) links.push(key);
          }
        }));
        refs = [...new Set(links.join(", ").split(", ").map((s) => s.trim()).filter(Boolean))];
        if (!refs.length) refs = cdr.filter((r) => Object.values(r.fields).some((v) => v === phone)).slice(0, 2).map((r) => r.evidence_id);
        claims = [
          { text: `Observed ${links.length} shared-identifier link(s) between CDR and IPDR sample rows.`, kind: "Possible association", src: refs },
          { text: "Shared IMEI / timestamp windows are associations only; they are not proof of identity or wrongdoing.", kind: "Unverified lead", src: [] }
        ];
        result = links.length ? links.slice(0, 5).join("; ") : "No shared-identifier link found in case-bound rows.";
        trace.gates.gate_3_closure = "simulated_pass";
      } else if (tool === "find_subscriber_details") {
        const cands = this.candidatesFor(caseId, phone);
        if (cands.length > 1 || cands.length === 0) {
          trace.status = "Awaiting IO clarification";
          trace.gates.gate_2_action = "awaiting_review"; trace.gates.gate_3_closure = "incomplete";
          trace.nextStep = cands.length ? "Select one recipient / candidate below." : "Provide an exact 10-digit identifier present in CAF records.";
          return { clarification: true, candidates: cands };
        }
        refs = [cands[0].evidence_id];
        claims = [{ text: `CAF record ${cands[0].evidence_id} lists subscriber '${cands[0].fields.Subscriber_Name}' (${cands[0].fields.Operator}); identity is not established by the phone number alone.`, kind: "Observed record", src: refs }];
        result = `${cands[0].fields.Subscriber_Name} · ${cands[0].fields.Operator} · ${cands[0].fields.Status}`;
        trace.gates.gate_3_closure = "simulated_pass";
      } else if (tool === "retrieve_case_memory") {
        const mem = S.memory[caseId] || { slices: [], summary: "" };
        claims = [{ text: mem.summary, kind: "Observed record", src: [] }];
        refs = mem.slices.flatMap((s) => s.sources || []).slice(0, 6);
        result = `${mem.slices.length} case-isolated memory slice(s) for ${caseId}.`;
        trace.gates.gate_3_closure = "simulated_pass";
      } else if (tool === "generate_notice_draft") {
        trace.status = "Awaiting IO review";
        trace.gates.gate_2_action = "awaiting_review"; trace.gates.gate_3_closure = "awaiting_review";
        trace.result = "Sample notice draft prepared for IO review. Not sent; not legally valid.";
        trace.nextStep = "Review, edit, approve or reject the sample draft below.";
        return { notice: true };
      }
      trace.status = "Completed in simulation";
      if (trace.risk === "medium" && !trace.approved) { trace.status = "Awaiting IO approval"; trace.gates.gate_3_closure = "awaiting_review"; }
      trace.claims = claims; trace.sourceRefs = refs; trace.result = result; trace.nextStep = next;
      return { ok: true };
    },
    addMessage(caseId, who, text, gates, refs) {
      const a = agentOf(caseId);
      a.messages.push({ who, text, time: istNow(), gates: gates ? clone(gates) : null, refs: refs || [] });
    },
    updateMemory(caseId, trace) {
      const mem = S.memory[caseId] || { summary: "", slices: [], last_updated: stamp() };
      mem.slices.push({
        id: uid("MEM"), type: "workflow_summary", time: istNow().replace(" IST", "") + " IST",
        content: `Simulated workflow ${trace.id}: ${trace.selectedTool} · ${trace.status} · case=${caseId}; source_refs=${trace.sourceRefs.length}`,
        sources: trace.sourceRefs.slice(0, 6)
      });
      mem.summary = `Case ${caseId} has ${mem.slices.length} case-isolated memory slice(s). Latest: ${trace.selectedTool} (${trace.status}).`;
      mem.last_updated = stamp();
      S.memory[caseId] = mem;
    },
    intakeClassify(name) {
      const n = (name || "").toLowerCase();
      if (n.includes("cdr")) return "CDR";
      if (n.includes("ipdr")) return "IPDR";
      if (n.includes("caf")) return "CAF";
      if (n.includes("bank") || n.includes("statement")) return "Bank statement";
      if (n.endsWith(".pdf")) return "Scanned PDF (unsupported)";
      if (n.endsWith(".csv")) return "Unclassified CSV";
      return "Unsupported";
    },
    parseIntake(caseId, selectedFiles) {
      const cats = selectedFiles.map((f) => f.category);
      const supported = selectedFiles.filter((f) => f.category !== "Scanned PDF (unsupported)" && f.category !== "Unsupported");
      const sampleMap = { CDR: 2, IPDR: 2, CAF: 2, "Bank statement": 2, "Unclassified CSV": 1 };
      const added = [], rejected = [], warnings = [];
      supported.forEach((f) => {
        const existing = filesOf(caseId);
        const fileId = uid("F");
        existing.push({
          file_id: fileId, name: f.name, path: f.path || f.name, category: f.category,
          size: f.size || 0, imported_at: stamp(), import_status: "Inventory recorded (IO-confirmed)",
          integrity_status: "Hash recorded · not independently verified",
          processing_status: "Parsed (IO-confirmed, simulated)", sha256: "not computed in browser",
          source_ref: f.path || f.name, preview: (M.FILES["CASE-FIR-104-2026"] || [])[0] ? (M.FILES["CASE-FIR-104-2026"].find((x) => x.category === f.category) || { preview: ["[Sample preview unavailable for this file]"] }).preview : ["[Sample preview unavailable]"],
          detected_by: f.detected_by || "filename heuristic"
        });
        const count = sampleMap[f.category] || 1;
        for (let i = 0; i < count; i++) {
          const line = 100 + added.length;
          const id = (f.category === "Bank statement" ? "BANK" : f.category.replace("Unclassified ", "").replace(" ", "")) + "-" + String(line).padStart(4, "0");
          const row = {
            evidence_id: id, category: f.category, source_file: f.name, source_line: line,
            status: "valid", fields: { Imported_File: f.name, Note: "Simulated parse result from IO-confirmed selection" },
            warnings: [], issues: []
          };
          if (i === count - 1) {
            row.status = "rejected";
            row.issues = ["simulated_invalid_row_in_demo_parser"];
            rejected.push(row.evidence_id);
          } else {
            row.warnings = ["simulated_parse_no_real_file_content_read"];
            warnings.push(row.evidence_id);
            added.push(row.evidence_id);
          }
          recordsOf(caseId).push(row);
        }
      });
      const caseObj = activeCase();
      if (caseObj) { caseObj.parsed_confirmed = true; caseObj.folder_assigned = true; caseObj.updated_at = stamp(); }
      return {
        files: supported.length, skipped: selectedFiles.length - supported.length,
        accepted: added.length, rejected: rejected.length, rejectedIds: rejected,
        warnings: warnings.length, categories: [...new Set(cats)]
      };
    }
  };

  /* ---------------- HEADER / LAYOUT ---------------- */
  function renderHeader() {
    const u = S.user;
    if (!u) return;
    $("#avatarInit").textContent = u.initials;
    $("#roleInd").textContent = u.role === "Admin" ? "ADMIN" : "IO";
    $("#menuUser").textContent = u.name;
    $("#menuRole").textContent = `${u.title} · ${u.id}`;
    $("#istClock").textContent = istNow();
    const pill = $(".status-pill");
    const modeText = S.backend.connected
      ? (S.mode === "admin" ? "Local demo · Admin" : "Backend connected · deterministic gates")
      : "Local · Offline-ready";
    pill.innerHTML = `<span class="dot ok"></span> ${esc(modeText)}${S.backend.connected ? "" : ` <span class="sim-tag">SIM</span>`}`;
    $("#notifBadge").textContent = String(S.notifications.filter((n) => n.unread).length);
  }
  function renderLayout() {
    const layout = $("#layout");
    layout.classList.toggle("left-collapsed", S.leftCollapsed);
    layout.classList.toggle("right-collapsed", S.rightCollapsed);
    layout.classList.toggle("admin-mode", S.mode === "admin");
    layout.classList.toggle("show-cases", S.mobile === "cases");
    layout.classList.toggle("show-agent", S.mobile === "agent");
    $$(".mobile-nav button").forEach((b) => b.classList.toggle("active", b.dataset.mobile === S.mobile));
    $("#collapseLeft2").textContent = S.leftCollapsed ? "»" : "«";
    $("#collapseLeft").setAttribute("aria-expanded", String(!S.leftCollapsed));
    $("#collapseRight").textContent = S.rightCollapsed ? "«" : "»";
    $("#collapseRight").setAttribute("aria-expanded", String(!S.rightCollapsed));
  }
  function renderNotifications() {
    const panel = $("#notifPanel");
    panel.innerHTML = `<h3>Notifications <span class="sim-tag">DEMO</span></h3><ul>` +
      (S.notifications.length ? S.notifications.map((n) => `<li>
        <div>${esc(n.text)}</div><time>${esc(n.time)} · ${esc(n.case_id)}</time>
      </li>`).join("") : `<li class="hint">No notifications.</li>`) + `</ul>` +
      `<div class="dialog-actions"><button class="btn btn-sm btn-outline" data-act="clear-notifs">Mark all read</button></div>`;
  }

  /* ---------------- LEFT PANE ---------------- */
  function renderLeft() {
    const q = ($("#caseSearch").value || "").trim().toLowerCase();
    const groups = { ongoing: "ONGOING CASES", pending: "PENDING CASES", completed: "COMPLETED CASES" };
    $("#caseEmpty").hidden = false;
    let html = "";
    $("#caseStatusFilter").hidden = S.mode === "admin";
    if (S.mode === "admin") {
      $("#caseSearch").placeholder = "Filter accounts / audit…";
      $("#createCaseBtn").textContent = "+ Add Mock IO";
      $("#createCaseBtn").hidden = false;
      const items = [
        ["users", "Users & Roles", M.ADMIN.users.length + " mock accounts"],
        ["audit", "Audit History", S.activity.length + " events"],
        ["config", "System Configuration", "Simulated placeholders"]
      ].filter((x) => !q || x[1].toLowerCase().includes(q));
      html = `<div class="case-group"><div class="case-group">` + items.map(([key, name, meta]) =>
        `<button type="button" class="case-item ${S.adminSection === key ? "active" : ""}" data-admin-section="${key}">
          <span class="ttl">${esc(name)}</span><span class="meta">${esc(meta)}</span>
        </button>`).join("") + `</div></div>`;
      $("#caseEmpty").hidden = items.length > 0;
    } else {
      $("#caseSearch").placeholder = "Search cases… (ID, title, IO)";
      $("#createCaseBtn").textContent = "+ Create Case";
      $("#createCaseBtn").hidden = false;
      let matches = 0;
      Object.entries(groups).forEach(([status, label]) => {
        if (S.statusFilter !== "all" && S.statusFilter !== status) return;
        const items = S.cases.filter((c) => c.status === status).filter((c) => {
          if (!q) return true;
          const io = ioName(c.assigned_io);
          return [c.case_id, c.title, c.fir_number, io].join(" ").toLowerCase().includes(q);
        });
        if (!items.length) return;
        matches += items.length;
        html += `<div class="case-group">
          <button type="button" class="group-toggle" data-group="${status}" aria-expanded="${S.groupsOpen[status]}">
            <span>${label}</span><span class="caret" aria-hidden="true">▾</span><span class="mono">${items.length}</span>
          </button>`;
        if (S.groupsOpen[status]) html += items.map((c) => {
          const io = ioName(c.assigned_io);
          return `<button type="button" class="case-item ${c.case_id === S.activeCaseId ? "active" : ""}" data-case="${esc(c.case_id)}" aria-current="${c.case_id === S.activeCaseId ? "true" : "false"}">
            <span class="cid">${esc(c.case_id)} ${statusChip(c.status)}</span><br>
            <span class="ttl">${esc(c.title)}</span><br>
            <span class="meta">${esc(io)} · ${esc(c.last_activity.slice(5, 16).replace("T", " "))}</span>
          </button>`;
        }).join("");
        html += `</div>`;
      });
      $("#caseEmpty").hidden = matches > 0;
    }
    $("#caseGroups").innerHTML = html;
  }

  /* ---------------- CENTRE: HEADER + TABS ---------------- */
  function renderCentreHead() {
    if (S.mode === "admin") {
      $("#centreHead").innerHTML = `<h1>Admin Console</h1><div class="case-meta"><span class="chip gold">ADMIN-ONLY</span><span>Account administration &amp; audit visibility · no investigative agent or evidence parsing</span></div>`;
      return;
    }
    const c = activeCase();
    if (!c) {
      $("#centreHead").innerHTML = `<h1>No case selected</h1><p class="hint">Select a case from CASE WORKSPACE to open its investigative workspace.</p>`;
      return;
    }
    const io = ioName(c.assigned_io);
    $("#centreHead").innerHTML = `<h1>${esc(c.title)}</h1>
      <div class="case-meta"><span class="inline-code">${esc(c.case_id)}</span>${statusChip(c.status)}
        <span>FIR: <b class="mono">${esc(c.fir_number)}</b></span><span>Assigned IO: <b>${esc(io)}</b></span>
        <span>Folder: <b class="mono">${esc(c.folder_ref)}</b></span><span>Updated: <b class="mono">${esc(c.last_activity.slice(0, 16).replace("T", " "))}</b></span>
      </div>`;
  }
  function selectTab(tab, focus) {
    S.activeTab = tab;
    $$('[role="tab"]').forEach((t) => {
      const on = t.dataset.tab === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    });
    $$('[role="tabpanel"]').forEach((p) => { p.hidden = p.id !== "panel-" + tab; });
    renderActivePanel();
  }
  function renderActivePanel() {
    if (S.mode === "admin") return renderAdmin();
    if (!$("#panel-" + S.activeTab)) return;
    ({
      overview: renderOverview, evidence: renderEvidence, analysis: renderAnalysis,
      documents: renderDocuments, activity: renderActivity
    }[S.activeTab] || renderOverview)();
  }
  function renderAll() {
    document.documentElement.setAttribute("data-theme", S.theme);
    renderHeader(); renderLayout(); renderLeft(); renderCentreHead();
    $("#adminView").hidden = S.mode !== "admin";
    $(".tab-panels").hidden = S.mode === "admin";
    if (S.mode === "admin") renderAdmin(); else selectTab(S.activeTab);
    renderAgent(); renderNotifications();
  }

  /* ---------------- TAB A: OVERVIEW ---------------- */
  function renderOverview() {
    const c = activeCase();
    if (!c) { $("#panel-overview").innerHTML = `<div class="data-empty">No case selected.</div>`; return; }
    const files = filesOf(c.case_id), recs = recordsOf(c.case_id);
    const parsed = recs.filter((r) => r.status !== "rejected").length;
    const rejected = recs.filter((r) => r.status === "rejected").length;
    const recent = S.activity.filter((e) => e.case_id === c.case_id).slice(0, 5);
    const io = ioName(c.assigned_io);
    $("#panel-overview").innerHTML = `
      <div class="stat-grid">
        <div class="stat-cell"><div class="stat-num">${files.length}</div><div class="stat-lbl">Evidence files</div></div>
        <div class="stat-cell"><div class="stat-num">${parsed}</div><div class="stat-lbl">Parsed records (${rejected} rejected)</div></div>
        <div class="stat-cell"><div class="stat-num">${c.pending_actions}</div><div class="stat-lbl">Pending IO actions</div></div>
        <div class="stat-cell"><div class="stat-num">${recent.length}</div><div class="stat-lbl">Recent activity entries</div></div>
      </div>
      <div class="grid2">
        <section class="panel-sec"><div class="section-head"><h3>Case information</h3>${statusChip(c.status)}</div>
          <dl class="kv"><dt>Case ID</dt><dd class="mono">${esc(c.case_id)}</dd>
            <dt>FIR reference</dt><dd class="mono">${esc(c.fir_number)}</dd>
            <dt>Assigned IO</dt><dd>${esc(io)} (${esc(c.assigned_io)})</dd>
            <dt>Case folder</dt><dd class="mono">${esc(c.folder_ref)}</dd>
            <dt>Focus phone</dt><dd class="mono">${esc(c.focus_phone || "not set")}</dd>
            <dt>Case tags</dt><dd class="mono">${esc((c.case_tags || []).join(", ") || "—")}</dd>
            <dt>Intake state</dt><dd>${esc(c.parsed_confirmed ? "IO-confirmed simulated parse" : "Awaiting IO folder confirmation")}</dd>
          </dl><p class="sub-note">${esc(c.description)}</p>
          <p class="sub-note">${esc(c.intake_note || "")}</p>
          <div class="doc-actions"><button class="btn btn-sm btn-outline" data-act="goto-evidence">Inspect evidence</button>
            <button class="btn btn-sm btn-outline" data-act="show-agent">Work with ARAN agent</button></div>
        </section>
        <section class="panel-sec"><div class="section-head"><h3>Recent case activity</h3><button class="btn btn-sm btn-outline" data-act="goto-activity">Full history</button></div>
          <ul class="timeline">${recent.length ? recent.map((e) => `<li><div><strong>${esc(e.action)}</strong> · <span class="chip ${e.outcome === "blocked" ? "err" : "info"}">${esc(e.outcome)}</span></div>
            <div class="hint mono">${esc(e.timestamp.slice(5, 16).replace("T", " "))} · ${esc(e.actor)}</div>
            <div class="hint">${esc(e.details)}</div></li>`).join("") : `<li class="hint">No activity recorded.</li>`}</ul>
        </section>
      </div>
      <section class="panel-sec"><div class="section-head"><h3>Related cases</h3><span class="hint">Shared identifiers or tags — not a finding</span></div>
        <div class="tag-row">${(c.related_cases || []).length ? c.related_cases.map((id) => {
          const rc = S.cases.find((x) => x.case_id === id);
          return `<button type="button" class="chip info" data-case="${esc(id)}">${esc(id)}${rc ? " · " + esc(rc.title) : ""}</button>`;
        }).join("") : `<span class="hint">No related cases recorded.</span>`}</div>
        <div class="evidence-note" style="margin:10px 0 0"><strong>Evidence before conclusions.</strong> ${esc(M.meta.disclaimer)}</div>
      </section>`;
  }

  /* ---------------- TAB B: EVIDENCE ---------------- */
  function renderEvidence() {
    const c = activeCase();
    if (!c) { $("#panel-evidence").innerHTML = `<div class="data-empty">No case selected.</div>`; return; }
    const files = filesOf(c.case_id);
    const recs = recordsOf(c.case_id);
    const f = S.evidenceFilter;
    const gates = S.backend.connected ? S.backend.gateStates[c.case_id] : agentOf(c.case_id).gates;
    const g1 = (gates && gates.gate_1_sanity !== "idle") ? gates.gate_1_sanity
      : (!recs.length ? "idle" : (recs.some((r) => r.status === "rejected") ? "simulated_warn" : "simulated_pass"));
    const shownFiles = files.filter((x) => (!f.q || (x.name + " " + x.category + " " + x.path).toLowerCase().includes(f.q.toLowerCase())) && (f.category === "all" || x.category === f.category));
    const shownRecs = recs.filter((x) =>
      (!f.q || (x.evidence_id + " " + x.source_file + " " + Object.values(x.fields).join(" ")).toLowerCase().includes(f.q.toLowerCase())) &&
      (f.category === "all" || x.category === f.category) &&
      (f.status === "all" || x.status === f.status));

    let intakeHtml = "";
    if (S.intake.active) intakeHtml = renderIntake(c);
    $("#panel-evidence").innerHTML = `
      <div class="section-head"><h3>Evidence · ${esc(c.case_id)}</h3>
        <div class="btn-group"><button class="btn btn-sm btn-gold" data-act="start-intake">+ Add Evidence</button></div></div>
      ${gateStrip("Gate 1 must run before evidence is processed.", { gate_1_sanity: g1, gate_2_action: "idle", gate_3_closure: "idle" },
        M.meta.policyNote + " A recorded SHA-256 digest is not an independent verification.")}
      <div class="evidence-note"><strong>Original files are read-only.</strong> Every processed record links to its source file and line. Nothing is uploaded to an external service or modified.</div>
      ${intakeHtml}
      <div class="toolbar">
        <div class="view-toggle" role="group" aria-label="Evidence view">
          <button type="button" data-ev-view="files" aria-pressed="${S.evidenceView === "files"}">Original files (${files.length})</button>
          <button type="button" data-ev-view="records" aria-pressed="${S.evidenceView === "records"}">Processed records (${recs.length})</button>
        </div>
        <input id="evSearch" type="search" placeholder="Search ${S.evidenceView === "files" ? "files" : "records"}…" value="${esc(f.q)}" aria-label="Search evidence">
        <select id="evCategory" aria-label="Filter by category">
          <option value="all">All categories</option>
          ${["CDR", "IPDR", "CAF", "Bank statement", "Scanned PDF (unsupported)"].map((x) => `<option value="${esc(x)}" ${f.category === x ? "selected" : ""}>${esc(x)}</option>`).join("")}
        </select>
        ${S.evidenceView === "records" ? `<select id="evStatus" aria-label="Filter by record status">
          <option value="all">All statuses</option><option value="valid" ${f.status === "valid" ? "selected" : ""}>Valid</option>
          <option value="warning" ${f.status === "warning" ? "selected" : ""}>Warning</option><option value="rejected" ${f.status === "rejected" ? "selected" : ""}>Rejected</option>
        </select>` : ""}
      </div>
      ${S.evidenceView === "files" ? renderFileTable(shownFiles) : renderRecordTable(shownRecs, recs)}
    `;
  }
  function renderFileTable(files) {
    if (!files.length) return `<div class="data-empty">No files match the current filters. Try Add Evidence to inventory a case folder.</div>`;
    return `<div style="overflow-x:auto"><table><thead><tr>
      <th>File</th><th>Category</th><th class="mono">Size</th><th>Import status</th><th>Integrity status</th><th>Processing status</th><th>Source reference</th><th>Preview</th>
    </tr></thead><tbody>${files.map((x) => `<tr>
      <td><strong>${esc(x.name)}</strong><div class="hint mono">${esc(x.path)}</div></td>
      <td><span class="chip info">${esc(x.category)}</span><div class="hint">${esc(x.detected_by || "heuristic")}</div></td>
      <td class="mono">${fmtBytes(x.size)}</td>
      <td>${esc(x.import_status)}</td>
      <td>${esc(x.integrity_status)}<div class="hint mono">${esc(x.sha256)}</div></td>
      <td>${esc(x.processing_status)}</td>
      <td class="mono">${esc(x.source_ref)}</td>
      <td><button class="src-btn" data-preview-file="${esc(x.file_id)}">View original</button></td>
    </tr>`).join("")}</tbody></table></div>`;
  }
  function renderRecordTable(recs, all) {
    const rejected = all.filter((r) => r.status === "rejected");
    const head = `<div class="evidence-note"><strong>Rejected records (${rejected.length}).</strong> Rejected rows are preserved with their original source line and issues; they are never silently repaired or used to support claims.
      ${rejected.length ? `<div class="ref-list">${rejected.map((r) => `<button class="src-btn" data-source="${esc(r.evidence_id)}">${esc(r.evidence_id)}</button>`).join("")}</div>` : ""}</div>`;
    if (!recs.length) return head + `<div class="data-empty">No parsed records match. Confirm a folder in Add Evidence to run the simulated parser.</div>`;
    return head + `<div style="overflow-x:auto"><table><thead><tr>
      <th>Record ID</th><th>Category</th><th>Source file : line</th><th>Key fields (observed, not editable)</th><th>Status</th><th>Source</th>
    </tr></thead><tbody>${recs.map((r) => {
      const keys = Object.entries(r.fields).slice(0, 4).map(([k, v]) => `<span class="mono">${esc(k)}=${esc(v == "" ? "(empty)" : v)}</span>`).join("<br>");
      const chip = r.status === "valid" ? `<span class="chip ok">✓ Valid</span>` : r.status === "warning" ? `<span class="chip warn">⚠ Warning</span>` : `<span class="chip err">✕ Rejected</span>`;
      const note = (r.warnings.concat(r.issues)).slice(0, 2).join(" · ");
      return `<tr><td class="mono">${esc(r.evidence_id)}</td><td>${esc(r.category)}</td>
        <td class="mono">${esc(r.source_file)}:${esc(r.source_line)}</td><td>${keys}${note ? `<div class="hint">${esc(note)}</div>` : ""}</td>
        <td>${chip}</td><td><button class="src-btn" data-source="${esc(r.evidence_id)}">Inspect</button></td></tr>`;
    }).join("")}</tbody></table></div>`;
  }
  function renderIntake(c) {
    const I = S.intake;
    let common = `<div class="section-head"><h3>Add Evidence · folder intake workflow</h3><button class="btn btn-sm btn-outline" data-act="cancel-intake">Cancel</button></div>
      <div class="intake">
        <div class="intake-step ${I.step >= 1 ? "done" : "current"}"><div class="step-title"><b>1</b> Active case &amp; folder selection</div>
          <p class="hint">Case: <span class="inline-code">${esc(c.case_id)}</span> · Folder: <span class="inline-code">${esc(c.folder_ref)}</span></p>
          <div class="doc-actions">
            <button class="btn btn-sm btn-outline" data-act="pick-folder">Select case folder (native picker)</button>
            <button class="btn btn-sm btn-outline" data-act="sim-folder">Use simulated case folder <span class="sim-tag">SIM</span></button>
          </div>
          ${I.folderLabel ? `<p class="sub-note">Selected: <strong>${esc(I.folderLabel)}</strong> · ${I.candidates.length} file(s) inventoried. ${I.simulated ? "Simulated folder selection." : "File names and sizes only; contents are not uploaded."}</p>` : `<p class="hint">Nothing is parsed until you review the inventory and confirm the selection.</p>`}
        </div>`;
    if (I.step >= 2 && I.candidates.length) {
      common += `<div class="intake-step ${I.step >= 3 ? "done" : "current"}"><div class="step-title"><b>2</b> Review inventory &amp; select files to parse</div>
        <div style="overflow-x:auto"><table><thead><tr><th class="checkbox-cell">Parse</th><th>File</th><th>Detected type</th><th class="mono">Size</th><th>Gate 1 before confirmation</th></tr></thead><tbody>
        ${I.candidates.map((f, idx) => `<tr><td class="checkbox-cell"><input type="checkbox" data-intake-file="${idx}" ${I.selected.includes(idx) ? "checked" : ""} aria-label="Parse ${esc(f.name)}"></td>
          <td><strong>${esc(f.name)}</strong><div class="hint mono">${esc(f.path)}</div></td>
          <td><span class="chip ${f.category === "Unsupported" || f.category.startsWith("Scanned") ? "warn" : "info"}">${esc(f.category)}</span><div class="hint">${esc(f.detected_by)}</div></td>
          <td class="mono">${fmtBytes(f.size || 0)}</td><td class="hint">Not run · awaiting IO confirmation</td></tr>`).join("")}
        </tbody></table></div>
        <div class="doc-actions"><button class="btn btn-gold btn-sm" data-act="confirm-intake" ${I.selected.length ? "" : "disabled"}>Confirm ${I.selected.length} selected file(s) · simulated parse</button></div>
      </div>`;
    }
    if (I.result) {
      const r = I.result;
      common += `<div class="intake-step current"><div class="step-title"><b>3</b> Simulated parsing result</div>
        <div class="badge-row"><span class="chip ok">Accepted records: ${r.accepted}</span><span class="chip err">Rejected records: ${r.rejected}</span>
          <span class="chip warn">Warnings: ${r.warnings}</span><span class="chip">Skipped files: ${r.skipped}</span></div>
        <p class="sub-note">Gate 1 (Evidence): <strong>Simulated pass with warnings</strong>. Cases: ${esc(r.categories.join(", "))}. Rejected IDs: ${esc(r.rejectedIds.join(", ") || "none")}.</p>
        <p class="hint">${esc(M.meta.policyNote)} Parsing is simulated; original file contents were not read or altered.</p>
      </div>`;
    }
    return common + `</div>`;
  }

  /* ---------------- TAB C: ANALYSIS ---------------- */
  function renderAnalysis() {
    const c = activeCase();
    if (!c) { $("#panel-analysis").innerHTML = `<div class="data-empty">No case selected.</div>`; return; }
    const a = S.backend.connected ? M.genericAnalysis(c.case_id) : (M.ANALYSIS[c.case_id] || M.genericAnalysis(c.case_id));
    const disclaimer = `<div class="evidence-note"><strong>Interpretation boundary.</strong> Observed records, possible associations and unverified leads are kept distinct. A shared phone number, IMEI or timestamp does <em>not</em> prove identity or wrongdoing; conclusions require IO assessment.</div>`;
    const sec = (title, body) => `<section class="panel-sec"><div class="section-head"><h3>${title}</h3></div>${body}</section>`;
    $("#panel-analysis").innerHTML = disclaimer + `
      ${sec("Number profiles", `<div style="overflow-x:auto"><table><thead><tr><th>Identifier</th><th>Observed role</th><th>Classification</th><th>Source refs</th><th>Note</th></tr></thead><tbody>
        ${a.profiles.map((p) => `<tr><td class="mono">${esc(p.identifier)}</td><td>${esc(p.role)}</td><td>${kindChip(p.classification)}</td>
          <td class="mono">${esc(p.sources)}</td><td>${esc(p.note)}</td></tr>`).join("")}</tbody></table></div>`)}
      <div class="grid2">
        ${sec("Contact rankings", `<table><thead><tr><th>Number</th><th>Calls</th><th>Duration</th><th>Share</th><th>Status</th></tr></thead><tbody>
          ${a.rankings.map((r) => `<tr><td class="mono">${esc(r.identifier)}</td><td>${esc(r.calls)}</td><td class="mono">${esc(r.duration)}</td>
            <td><div class="bar-row" style="grid-template-columns:1fr 32px;margin:0"><div class="bar"><i style="width:${Math.min(100, r.share)}%"></i></div><span class="mono">${r.share}%</span></div></td>
            <td>${kindChip(r.kind)}<div class="hint mono">${esc(r.src)}</div></td></tr>`).join("")}</tbody></table>
          <p class="hint">Share reflects sample CDR rows in this case view only; not an inference of criminality.</p>`)}
        ${sec("Call patterns", `<ul class="timeline">${a.patterns.map((p) => `<li><div><strong>${esc(p.label)}</strong> · <span class="mono">${esc(p.count)}</span></div>
          <div class="hint">${esc(p.detail)}</div><div class="badge-row" style="margin-top:4px">${kindChip(p.kind)}<span class="inline-code">${esc(p.src)}</span></div></li>`).join("")}</ul>`)}
      </div>
      ${sec("Timeline", `<ul class="timeline">${a.timeline.map((t) => `<li><div class="mono">${esc(t.time)}</div><div>${esc(t.event)}</div>
        <div class="badge-row" style="margin-top:4px">${kindChip(t.kind)}<button class="src-btn" data-source="${esc(t.src.split(",")[0].trim())}">${esc(t.src)}</button></div></li>`).join("")}</ul>`)}
      <div class="grid2">
        ${sec("IPDR correlations", `<table><thead><tr><th>Pair</th><th>Basis</th><th>Classification</th></tr></thead><tbody>
          ${a.ipdr.map((x) => `<tr><td class="mono">${esc(x.pair)}</td><td>${esc(x.basis)}<div class="hint">${esc(x.detail)}</div></td><td>${kindChip(x.kind)}</td></tr>`).join("")}</tbody></table>`)}
        ${sec("Financial transaction indicators", `<table><thead><tr><th>Indicator</th><th class="mono">Amount</th><th>Classification</th></tr></thead><tbody>
          ${a.financial.map((x) => `<tr><td>${esc(x.indicator)}<div class="hint mono">${esc(x.src)}</div></td><td class="mono">${esc(x.amount)}</td><td>${kindChip(x.kind)}</td></tr>`).join("")}</tbody></table>`)}
      </div>
      ${sec("Cross-record relationships", `<table><thead><tr><th>From</th><th>To</th><th>Observed basis</th><th>Classification</th></tr></thead><tbody>
        ${a.relationships.map((x) => `<tr><td class="mono">${esc(x.from)}</td><td class="mono">${esc(x.to)}</td><td>${esc(x.basis)}<div class="hint mono">${esc(x.src)}</div></td><td>${kindChip(x.kind)}</td></tr>`).join("")}</tbody></table>`)}
    `;
  }

  /* ---------------- TAB D: DOCUMENTS ---------------- */
  function renderDocuments() {
    const c = activeCase();
    if (!c) { $("#panel-documents").innerHTML = `<div class="data-empty">No case selected.</div>`; return; }
    const docs = docsOf(c.case_id);
    const gates = S.backend.connected ? S.backend.gateStates[c.case_id] : agentOf(c.case_id).gates;
    $("#panel-documents").innerHTML = `
      ${gateStrip("Gate 3 checks structure, source references, claim support and audit event before a result is accepted.",
        { gate_1_sanity: gates.gate_1_sanity || "simulated_pass", gate_2_action: gates.gate_2_action || "awaiting_review", gate_3_closure: gates.gate_3_closure || "awaiting_review" },
        "All generated documents below are samples. Approval records IO review only — no notice or email has been transmitted and legal validity is not established.")}
      <section class="panel-sec"><div class="section-head"><h3>Document templates</h3><span class="hint">SAMPLE TEMPLATES</span></div>
        <div class="grid2">${M.DOCUMENT_TEMPLATES.map((t) => `<div class="doc-card"><h4>${esc(t.name)}</h4>
          <div class="doc-meta"><span>${esc(t.type)}</span><span>${esc(t.source_hint)}</span><span class="chip warn">SAMPLE</span></div>
          <p class="hint">${esc(t.desc)}</p>
          <button class="btn btn-sm btn-outline" data-template="${esc(t.id)}">Prepare draft via ARAN agent</button></div>`).join("")}</div>
      </section>
      <section class="panel-sec"><div class="section-head"><h3>Generated documents &amp; drafts (${docs.length})</h3><span class="chip warn">NOT SENT</span></div>
        ${docs.length ? docs.map((d) => `<div class="doc-card" id="doc-${esc(d.document_id)}">
          <div class="section-head" style="margin-bottom:6px"><h4>${esc(d.title)}</h4><span class="status-tag ${/approved/.test(d.status) ? "completed" : /rejected/.test(d.status) ? "rejected" : "pending"}">${esc(d.status)}</span></div>
          <div class="doc-meta"><span class="mono">${esc(d.document_id)}</span><span>${esc(d.document_type)}</span><span>v${esc(d.version)}</span><span>${esc(d.updated_at.slice(0, 16).replace("T", " "))}</span><span>${esc(d.created_by)}</span><span class="chip warn">SAMPLE · NOT LEGALLY VALID · NOT SENT</span></div>
          ${d.recipient ? `<p class="hint">Recipient candidate: <strong>${esc(d.recipient.subscriber_name || "")}</strong> · ${esc(d.recipient.operator || "")} (${esc(d.recipient.candidate_id || "")})</p>` : ""}
          <div class="draft-box"><textarea readonly aria-label="Sample document body ${esc(d.document_id)}">${esc(d.body)}</textarea></div>
          <div class="doc-actions">${d.status === "awaiting_io_review" ? `
            <button class="btn btn-sm btn-outline" data-doc-edit="${esc(d.document_id)}">Edit draft</button>
            <button class="btn btn-sm btn-gold" data-doc-review="approve" data-doc-id="${esc(d.document_id)}">Approve sample</button>
            <button class="btn btn-sm btn-outline" data-doc-review="reject" data-doc-id="${esc(d.document_id)}">Reject</button>` : ""}
            <button class="btn btn-sm btn-outline" data-doc-versions="${esc(d.document_id)}" aria-expanded="false">Version history (${(d.versions || []).length})</button>
            <button class="btn btn-sm btn-outline" data-preview-doc="${esc(d.document_id)}">Source-backed preview</button></div>
          <div class="ref-list">${srcRefs(d.source_ids)}</div>
          <div id="vers-${esc(d.document_id)}" hidden><ul class="version-list">${(d.versions || []).map((v) =>
            `<li><span class="mono">v${v.version}</span> · ${esc(v.status)} · ${esc(v.edited_by)} · ${esc(v.edited_at.slice(0, 16).replace("T", " "))} · ${esc(v.note || "")}</li>`).join("")}</ul></div>
        </div>`).join("") : `<div class="data-empty">No documents for this case. Request a sample draft from the ARAN agent or a template above.</div>`}
      </section>`;
  }

  /* ---------------- TAB E: ACTIVITY ---------------- */
  function renderActivity() {
    const c = activeCase();
    if (!c) { $("#panel-activity").innerHTML = `<div class="data-empty">No case selected.</div>`; return; }
    const events = S.activity.filter((e) => e.case_id === c.case_id)
      .filter((e) => S.activityFilter === "all" || e.action === S.activityFilter)
      .slice().reverse();
    const types = [...new Set(S.activity.filter((e) => e.case_id === c.case_id).map((e) => e.action))];
    $("#panel-activity").innerHTML = `
      <div class="section-head"><h3>Case activity · ${esc(c.case_id)}</h3>
        <button class="btn btn-sm btn-outline" data-act="export-activity">Export sample activity (JSON)</button></div>
      <div class="filter-row"><label>Event type <select id="actFilter"><option value="all">All events</option>
        ${types.map((t) => `<option value="${esc(t)}" ${S.activityFilter === t ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
        <span class="hint">Chronological · newest first · actor, timestamp, action and outcome</span></div>
      ${events.length ? `<div style="overflow-x:auto"><table><thead><tr><th class="mono">Timestamp (IST)</th><th>Actor</th><th>Action</th><th>Outcome</th><th>Details</th></tr></thead><tbody>
        ${events.map((e) => `<tr><td class="mono">${esc(e.timestamp.slice(0, 19).replace("T", " "))}</td><td>${esc(e.actor)}</td>
          <td class="mono">${esc(e.action)}</td><td><span class="chip ${/blocked|rejected|failed/.test(e.outcome) ? "err" : /await/.test(e.outcome) ? "warn" : "ok"}">${esc(e.outcome)}</span></td>
          <td>${esc(e.details)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="data-empty">No activity matches this filter.</div>`}
    `;
  }

  /* ---------------- RIGHT PANE: ARAN AGENT ---------------- */
  function renderAgent() {
    const c = activeCase();
    if (S.mode === "admin") return;
    const a = c ? agentOf(c.case_id) : null;
    $("#agentCtx").innerHTML = c
      ? `<strong>${esc(c.case_id)}</strong> · Active case · <span class="hint">${esc(c.title)}</span><br><span class="hint">Status: ${esc(a.status)} · simulated · case-isolated</span>`
      : `No case selected · select a case before instructing ARAN`;
    $("#agentFlow").innerHTML = c ? renderFlow(c, a) : `<div class="flow"><p class="hint">Select a case to enable the bounded agent.</p></div>`;
    $("#chatLog").innerHTML = a ? a.messages.map((m) => `<div class="msg ${m.who}">
      <div class="who">${m.who === "user" ? "IO REQUEST" : "ARAN AGENT · SIMULATED"} · ${esc(m.time)}</div>
      <div>${esc(m.text)}</div>
      ${m.gates ? gateChips(m.gates) : ""}
      ${m.refs && m.refs.length ? `<div class="ref-list">${m.refs.map((id) => `<button class="src-btn" data-source="${esc(id)}">${esc(id)}</button>`).join("")}</div>` : ""}
    </div>`).join("") : "";
    $("#traceWrap").innerHTML = a && a.trace ? renderTrace(a.trace) : `<details><summary>Action trace · Not run</summary><p class="hint">No simulated action has been executed for this case. Every execution produces a bounded, source-backed trace here.</p></details>`;
    $("#memoryCase").textContent = c ? c.case_id + " · case-isolated" : "case-isolated";
    const mem = c ? S.memory[c.case_id] : null;
    $("#memoryBody").innerHTML = mem ? `<p>${esc(mem.summary)}</p>
      <p class="hint">Last updated: ${esc(mem.last_updated.slice(0, 16).replace("T", " "))} · deterministic summaries only</p>
      ${mem.slices.length ? `<ul class="act-list">${mem.slices.slice(-4).map((s) => `<li><span class="inline-code">${esc(s.id)}</span> · ${esc(s.type)} · <span class="hint mono">${esc(s.time)}</span>
        <div>${esc(s.content)}</div>${s.sources && s.sources.length ? srcRefs(s.sources) : ""}</li>`).join("")}</ul>` : `<p class="hint">No memory slices recorded yet for this case.</p>`}
      <p class="hint">Memory never crosses case boundaries and is never exposed as raw JSON to the IO.</p>` : `<p class="hint">Select a case to view its case-isolated memory summary.</p>`;
    $$(".qa").forEach((b) => b.classList.toggle("active", Boolean(a && a.flow && a.flow.action === b.dataset.action)));
  }
  function renderFlow(c, a) {
    const flow = a.flow;
    if (!flow) return `<div class="flow"><h4>Ready · ${esc(c.case_id)}</h4>
      <p class="hint">Choose one of the three bounded actions above or ask a free-form question. Low-risk lookups run in simulation; medium and high-risk actions require IO approval. Nothing is sent.</p>
      ${gateChips(a.gates)}</div>`;
    const g = flow.gates || a.gates;
    let body = `<div class="flow"><h4>${esc(flow.heading)}</h4><p>${esc(flow.text)}</p>`;
    if (flow.kind === "prompt") {
      body += `<div class="candidate-list">${flow.options.map((o) => `<button type="button" class="candidate" data-flow-opt="${esc(o.value)}" data-flow-key="${esc(flow.action)}"><strong>${esc(o.label)}</strong><span class="hint">${esc(o.hint || "")}</span></button>`).join("")}</div>
        <p class="hint">Or type your instruction in the message box below.</p>${gateChips(g)}</div>`;
      return body;
    }
    if (flow.kind === "decision") {
      body += `<div class="decision-box"><h4>Proposed action · ${esc(flow.tool)}</h4>
        <dl class="kv"><dt>Active case</dt><dd class="mono">${esc(c.case_id)}</dd>
          <dt>Why this tool</dt><dd>${esc(flow.reason)}</dd>
          <dt>Risk class</dt><dd><span class="chip ${flow.risk === "low" ? "ok" : flow.risk === "medium" ? "warn" : "err"}">${esc(flow.risk.toUpperCase())}</span></dd>
          <dt>Approval</dt><dd>${esc(flow.approval ? "Required before execution" : "Not required (low-risk read-only)")}</dd>
          <dt>Timeout / retries</dt><dd class="mono">2.0 s · 3 attempts · 3 cycles (simulated)</dd></dl>
        ${gateChips(g)}
        <div class="doc-actions">
          ${flow.approval ? `<button class="btn btn-sm btn-gold" data-flow-approve="1">Approve simulated action</button>` : `<button class="btn btn-sm btn-gold" data-flow-run="1">Run simulated action</button>`}
          <button class="btn btn-sm btn-outline" data-flow-stop="1">Stop</button>
        </div></div></div>`;
      return body;
    }
    if (flow.kind === "clarify") {
      body += `<div class="candidate-list">${(flow.candidates || []).map((x) => `<button type="button" class="candidate" data-candidate="${esc(x.id)}"><strong>${esc(x.id)} · ${esc(x.name || "")}</strong>
        <span class="hint">${esc(x.detail || "")}</span></button>`).join("")}</div>
        ${!flow.candidates || !flow.candidates.length ? `<p class="hint">Provide an exact 10-digit phone identifier in the message box below.</p>` : ""}
        <div class="doc-actions"><button class="btn btn-sm btn-outline" data-flow-stop="1">Stop</button></div>${gateChips(g)}</div>`;
      return body;
    }
    if (flow.kind === "draft") {
      body += `${gateChips(g)}<div class="draft-box" style="margin:8px 0"><textarea id="flowDraftText" aria-label="Sample notice draft">${esc(flow.body)}</textarea></div>
        <p class="hint">Sample draft · evidence-linked · approval does not transmit anything and does not establish legal validity.</p>
        <div class="doc-actions"><button class="btn btn-sm btn-outline" data-draft-save="1">Save edited version</button>
          <button class="btn btn-sm btn-gold" data-draft-review="approve">Approve sample</button>
          <button class="btn btn-sm btn-outline" data-draft-review="reject">Reject</button></div></div>`;
      return body;
    }
    if (flow.kind === "result") {
      body += `<ul class="flow-steps">${(flow.steps || []).map((s) => `<li class="${s.state === "done" ? "done" : s.state === "stopped" ? "stopped" : ""}"><span class="step-state">${esc(s.state.toUpperCase())}</span><span>${esc(s.text)}</span></li>`).join("")}</ul>
        ${flow.result ? `<p>${esc(flow.result)}</p>` : ""}
        ${flow.claims ? flow.claims.map((cl) => `<div class="claim ${cl.kind === "Possible association" ? "possible" : cl.kind === "Unverified lead" ? "unverified" : "supported"}">
          <span class="claim-tag">${esc(cl.kind)}</span>${esc(cl.text)}</div>`).join("") : ""}
        <div class="ref-list">${srcRefs(flow.refs || [])}</div>
        ${gateChips(g)}<p class="hint">Next step: ${esc(flow.next || "Inspect source references or issue another bounded instruction.")}</p></div>`;
      return body;
    }
    return body + gateChips(g) + `</div>`;
  }
  function renderTrace(t) {
    return `<details ${t.status === "Completed in simulation" || t.status === "Stopped" ? "open" : ""}>
      <summary>Action trace · ${esc(t.status)} <span class="mono hint">${esc(t.id)}</span></summary>
      <div class="trace-line"><strong>User request:</strong> ${esc(t.request)}</div>
      <div class="trace-line"><strong>Active case context:</strong> <span class="mono">${esc(t.caseId)}</span> · ${esc(t.status)}</div>
      <div class="trace-line"><strong>Agent action summary:</strong> ${esc(t.selectionReason)}</div>
      <div class="trace-line"><strong>Selected tool:</strong> <span class="inline-code">${esc(t.selectedTool)}</span></div>
      <div class="trace-line"><strong>Why selected:</strong> ${esc(t.selectionReason)}</div>
      <div class="trace-line"><strong>Parameters (sensitive values masked):</strong> <span class="mono">${esc(JSON.stringify(t.params))}</span></div>
      <div class="trace-line"><strong>Gate status:</strong> ${gateChips(t.gates)}</div>
      <div class="trace-line"><strong>Simulated result:</strong> ${esc(typeof t.result === "string" ? t.result : JSON.stringify(t.result || "—"))}</div>
      <div class="trace-line"><strong>Evidence references:</strong> ${srcRefs(t.sourceRefs)}</div>
      <div class="trace-line"><strong>Next step:</strong> ${esc(t.nextStep || "—")}</div>
      <p class="hint">Operational trace only. No private chain-of-thought is generated or displayed; all tool calling is simulated.</p>
    </details>`;
  }

  /* ---------------- ADMIN VIEW ---------------- */
  function renderAdmin() {
    const el = $("#adminView");
    const q = S.adminFilter.trim().toLowerCase();
    let body = "";
    if (S.adminSection === "users") {
      const users = M.ADMIN.users.filter((u) => !q || (u.name + " " + u.id + " " + u.role).toLowerCase().includes(q));
      body = `<section class="panel-sec admin-block"><div class="section-head"><h3>Users &amp; Roles</h3><button class="btn btn-sm btn-gold" data-act="add-mock-io">+ Add Mock IO</button></div>
        <p>Accounts are Admin-controlled in this prototype. No public sign-up exists; passwords are not stored in the frontend. Real authentication and role enforcement must be performed by the server (see src/backend/auth.py).</p>
        <div style="overflow-x:auto"><table><thead><tr><th>User ID</th><th>Name</th><th>Demo account</th><th>Role</th><th>Status</th><th>Notes</th></tr></thead><tbody>
        ${users.map((u) => `<tr><td class="mono">${esc(u.id)}</td><td><strong>${esc(u.name)}</strong></td><td class="mono">${esc(u.username)}</td>
          <td><span class="chip ${u.role === "Admin" ? "gold" : "info"}">${esc(u.role)}</span></td><td>${esc(u.status)}</td><td class="hint">${esc(u.note)}</td></tr>`).join("")}
        </tbody></table></div></section>`;
    } else if (S.adminSection === "audit") {
      const ev = S.activity.filter((e) => !q || (e.action + " " + e.actor + " " + e.case_id).toLowerCase().includes(q)).slice().reverse();
      body = `<section class="panel-sec admin-block"><div class="section-head"><h3>Audit History</h3><button class="btn btn-sm btn-outline" data-act="export-audit">Export sample audit log (JSON)</button></div>
        <p>Append-only demonstration events. No passwords, tokens or raw evidence dumps are recorded.</p>
        <div style="overflow-x:auto"><table><thead><tr><th class="mono">Timestamp (IST)</th><th>Actor</th><th class="mono">Case</th><th>Event</th><th>Outcome</th><th>Details</th></tr></thead><tbody>
        ${ev.map((e) => `<tr><td class="mono">${esc(e.timestamp.slice(0, 19).replace("T", " "))}</td><td>${esc(e.actor)}</td><td class="mono">${esc(e.case_id)}</td>
          <td class="mono">${esc(e.action)}</td><td>${esc(e.outcome)}</td><td class="hint">${esc(e.details)}</td></tr>`).join("")}</tbody></table></div></section>`;
    } else {
      body = `<section class="panel-sec admin-block"><div class="section-head"><h3>System &amp; Model Configuration</h3><span class="chip warn">PLACEHOLDERS</span></div>
        <p>These entries describe the intended architecture. No local model, external police system or outbound communication is connected.</p>
        <dl class="kv kv-wide">${M.ADMIN.config.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
        <div class="doc-actions"><button class="btn btn-sm btn-outline" data-act="check-health">Check local FastAPI /health</button></div>
        <p class="hint" id="healthResult"></p></section>`;
    }
    el.innerHTML = `<h2>Administration · ${esc(S.user ? S.user.name : "")}</h2>
      <div class="evidence-note"><strong>Role boundary.</strong> Admin can manage mock accounts, view audit history and configuration placeholders. Admin cannot use IO chat, parse evidence or generate investigative documents.</div>
      <div class="filter-row"><label>Filter <input id="adminFilter" type="search" value="${esc(S.adminFilter)}" placeholder="Filter accounts or audit events…"></label></div>${body}`;
  }

  /* ---------------- DIALOGS ---------------- */
  function openGateDialog(gate, state, trigger) {
    const g = M.GATES[gate];
    if (!g) return;
    S.lastTrigger = trigger;
    const heading = GATE_LABEL[state] || "Not run";
    const checks = g.checks.map(([name, result, kind]) => {
      const cls = kind === "simulated_pass" ? "ok" : kind === "awaiting_review" ? "warn" : kind === "simulated_fail" ? "err" : "idle";
      const label = kind === "simulated_pass" ? "Simulated pass" : kind === "awaiting_review" ? "Awaiting review" : kind === "simulated_fail" ? "Simulated failure" : "Not run";
      return `<li><span>${esc(name)}<div class="hint">${esc(result)}</div></span><span class="${cls}">${esc(label)}</span></li>`;
    }).join("");
    const contextual = state === "blocked" ? `<li><span><strong>Blocked</strong></span><span class="err">Blocked</span></li>` : "";
    $("#gateTitle").textContent = g.label + " — " + heading;
    $("#gateBody").innerHTML = `<p class="hint">${esc(g.description)}</p>
      <p class="hint"><strong>Current state:</strong> ${esc(heading)} · ${esc(S.activeCaseId || "no case")}</p>
      <ul class="gate-list">${checks}${contextual}</ul>
      <div class="evidence-note" style="margin-top:10px"><strong>Honesty note.</strong> ${esc(M.meta.policyNote)} This prototype does not claim genuine SHA-256 verification or real enforcement by the Python backend unless a backend session is explicitly connected in Settings.</div>`;
    openDialog("gateDialog", trigger);
  }
  function openSourcePreview(id, trigger) {
    const c = activeCase();
    const r = c ? findRecord(c.case_id, id) : null;
    const file = c && r ? filesOf(c.case_id).find((f) => f.name === r.source_file) : null;
    $("#previewTitle").textContent = "Source reference · " + id;
    $("#previewBody").innerHTML = r ? `<p class="hint">Traceable to <span class="inline-code">${esc(r.source_file)}:${esc(r.source_line)}</span> · category ${esc(r.category)} · status ${esc(r.status)}. Original files are read-only.</p>
      <dl class="kv"><dt>Record ID</dt><dd class="mono">${esc(r.evidence_id)}</dd><dt>Status</dt><dd>${esc(r.status)}</dd>
        <dt>Warnings</dt><dd>${esc(r.warnings.join("; ") || "none")}</dd><dt>Issues</dt><dd>${esc(r.issues.join("; ") || "none")}</dd></dl>
      <h4>Observed fields</h4><pre class="preview">${esc(JSON.stringify(r.fields, null, 2))}</pre>
      <h4>Original file excerpt (read-only)</h4><pre class="preview">${esc((file && file.preview || []).join("\n"))}</pre>` : `<div class="data-empty">Record '${esc(id)}' is not bound to the active case ${esc(c ? c.case_id : "—")}.</div>`;
    openDialog("previewDialog", trigger);
  }
  function openProfileDialog(trigger) {
    const u = S.user;
    $("#profileTitle").textContent = "Profile & Settings";
    $("#profileBody").innerHTML = `
      <dl class="kv"><dt>Signed in as</dt><dd><strong>${esc(u.name)}</strong> · ${esc(u.title)} (${esc(u.id)})</dd>
        <dt>Demo account</dt><dd class="mono">${esc($("#loginAccount").value)} · password not stored</dd>
        <dt>Data mode</dt><dd>${S.backend.connected ? "Local FastAPI backend connected (" + esc(S.backend.url) + ")" : "Local simulated prototype (mock-data.js)"}</dd>
        <dt>Three gates</dt><dd>Evidence → Action → Result (simulated in UI)</dd></dl>
      <h4>Appearance &amp; layout</h4>
      <div class="doc-actions">
        <button class="btn btn-sm btn-outline" data-act="toggle-theme">Switch to ${S.theme === "dark" ? "light" : "dark"} theme</button>
        <button class="btn btn-sm btn-outline" data-act="toggle-left">${S.leftCollapsed ? "Expand" : "Collapse"} case navigation</button>
        <button class="btn btn-sm btn-outline" data-act="toggle-right">${S.rightCollapsed ? "Expand" : "Collapse"} agent panel</button>
      </div>
      <h4>Optional local FastAPI backend</h4>
      <p class="hint">The repository provides src/backend/main.py with real deterministic Python gates. Its demo accounts in data/auth.json are separate from the UI demo accounts, so connect explicitly with backend credentials if uvicorn is running. Required endpoints that do not exist in the backend (folder parsing, analysis, admin) remain clearly labelled local simulation.</p>
      <div class="prof-row"><input id="backendUser" placeholder="Backend username (e.g. io.karthik)" value="io.karthik" aria-label="Backend username">
        <input id="backendPass" type="password" placeholder="Backend demo password" aria-label="Backend password"></div>
      <div class="doc-actions">
        <button class="btn btn-sm btn-outline" data-act="check-health">Check /health</button>
        <button class="btn btn-sm btn-outline" data-act="backend-connect">Connect backend</button>
        ${S.backend.connected ? `<button class="btn btn-sm btn-outline" data-act="backend-disconnect">Disconnect</button>` : ""}
      </div>
      <p class="hint" id="healthResult"></p>
      <h4>Prototype notice</h4><p class="hint">${esc(M.meta.disclaimer)}</p>`;
    openDialog("profileDialog", trigger);
  }

  /* ---------------- AGENT WORKFLOWS ---------------- */
  function promptAction(action) {
    const c = activeCase();
    if (S.mode === "admin" || !c) { toast(S.mode === "admin" ? "Agent actions are restricted to IO role" : "Select a case first"); return; }
    if (S.backend.connected) { backendInstruction(modeToInstruction(action)); return; }
    const a = agentOf(c.case_id);
    a.status = "Awaiting IO clarification";
    if (action === "execute") {
      a.flow = { action, kind: "prompt", heading: "Execute a task · " + c.case_id, text: "What task should ARAN perform in this case? Select an example below or type an instruction. The proposed tool, risk class and gate status will be shown before execution.",
        options: [
          { value: `Search case evidence for ${c.focus_phone}`, label: "Search case evidence", hint: "Low risk · read-only lookup" },
          { value: "Correlate CDR and IPDR using shared identifiers", label: "Correlate CDR / IPDR", hint: "Low risk · shared identifiers only" },
          { value: "Find subscriber details for 9840911223", label: "Find CAF subscriber candidates", hint: "Medium risk · IO approval required" },
          { value: "Send notice to operator", label: "Attempt forbidden action (Gate 2 demo)", hint: "Blocked by Action Gate" }
        ] };
    } else if (action === "notice") {
      a.flow = { action, kind: "prompt", heading: "Draft a notice · " + c.case_id, text: "ARAN will retrieve case evidence, identify the intended recipient, ask for clarification if candidates conflict, and prepare a sample draft for your review. Nothing is sent.",
        options: [
          { value: "Operator record verification notice for 9840911223", label: "Operator record verification", hint: "Target: 9840911223 · conflicting CAF candidates" },
          { value: "Bank UTR trace notice for 9444012345", label: "Bank UTR trace request", hint: "Target: 9444012345 · UTR HDFC0004928173" },
          { value: "Subscriber KYC clarification notice", label: "Subscriber KYC clarification", hint: "Requires IO candidate selection" }
        ] };
      a.note = { stage: "purpose", purpose: "", phone: c.focus_phone || "9840911223", candidates: [], documentId: null };
    } else if (action === "summarise") {
      a.flow = { action, kind: "prompt", heading: "Summarise / find related evidence · " + c.case_id, text: "What should ARAN summarise or locate in this case? Supported findings are separated from possible associations and unverified leads.",
        options: [
          { value: "Who called 9444012345 most?", label: "Who called 9444012345 most?", hint: "Sample CDR contact ranking" },
          { value: "Summarise related evidence for 9840911223", label: "Evidence linked to 9840911223", hint: "CDR · IPDR · CAF · Bank" },
          { value: "Summarise case memory", label: "Case memory summary", hint: "Case-isolated slices only" }
        ] };
    }
    renderAgent();
  }
  function modeToInstruction(action) {
    if (action === "notice") return "Draft a notice for the case focus phone";
    if (action === "summarise") return "Search case evidence for the focus phone";
    return "Correlate CDR and IPDR using shared identifiers";
  }
  function startInstruction(text, action) {
    const c = activeCase();
    if (S.mode === "admin" || !c) { toast("Select an IO case first"); return; }
    const a = agentOf(c.case_id);
    a.status = "Preparing requested action";
    SIM.addMessage(c.case_id, "user", text);
    if (S.backend.connected) { backendInstruction(text); return; }
    const forced = action === "summarise" ? "search_case_evidence" : action === "notice" ? "generate_notice_draft" : null;
    let decision = SIM.detectTool(text, action === "notice" ? "notice" : null);
    if (forced === "search_case_evidence" && decision.tool !== "FORBIDDEN") decision = SIM.detectTool("search evidence", null);
    const phones = SIM.phones(text);
    if (phones.length > 1) {
      a.status = "Awaiting IO clarification";
      a.flow = { action: action || "execute", kind: "clarify", heading: "Awaiting IO clarification · " + c.case_id,
        text: `Multiple phone identifiers were found (${phones.join(", ")}). Specify which one to use.`,
        candidates: phones.map((p, i) => ({ id: "PHONE-" + (i + 1) + " · " + p, name: "Use this identifier", detail: "Exact 10-digit match" })),
        gates: { gate_1_sanity: "simulated_pass", gate_2_action: "awaiting_review", gate_3_closure: "incomplete" } };
      renderAgent(); return;
    }
    const phone = phones[0] || c.focus_phone || "9444012345";
    if (action === "notice" || decision.tool === "generate_notice_draft") {
      a.note = { stage: text && !a.flow ? "purpose" : "candidate", purpose: text || "Operator record verification", phone, candidates: [], documentId: null };
      // First ask for purpose when triggered by quick action without text.
      if (action === "notice" && (!text || a.flow && a.flow.action === "notice")) {
        a.note.stage = "purpose";
        a.flow = { action: "notice", kind: "prompt", heading: "Draft a notice · " + c.case_id,
          text: "State the notice purpose (e.g. operator record verification, bank UTR trace, subscriber KYC clarification) or select an option.",
          options: [
            { value: "Operator record verification for " + phone, label: "Operator record verification", hint: "Target: " + mask(phone) },
            { value: "Bank UTR trace request for " + phone, label: "Bank UTR trace request", hint: "Target: " + mask(phone) },
            { value: "Subscriber KYC clarification for " + phone, label: "Subscriber KYC clarification", hint: "Target: " + mask(phone) }
          ] };
        renderAgent(); return;
      }
      noticeStage(c, a);
      return;
    }
    const trace = SIM.createTrace(c.case_id, text, decision, phone);
    a.trace = trace;
    a.gates = clone(trace.gates);
    a.flow = {
      action: action || "execute", kind: "decision",
      heading: decision.tool === "FORBIDDEN" ? "Stopped · Gate 2 policy" : decision.approval ? "Awaiting IO approval · " + c.case_id : "Checking permissions · " + c.case_id,
      text: decision.tool === "FORBIDDEN" ? "Gate 2 policy blocks this operation." : `Proposed bounded action in ${c.case_id}: ${decision.tool}.`,
      tool: decision.tool, reason: decision.reason, risk: decision.risk, approval: decision.approval,
      gates: clone(trace.gates), phone, instruction: text, mode: action || "execute"
    };
    a.status = decision.tool === "FORBIDDEN" ? "Stopped" : decision.approval ? "Awaiting IO approval" : "Preparing requested action";
    if (decision.tool === "FORBIDDEN" || action === "summarise") { runDecision(); return; }
    renderAgent();
  }
  function runDecision() {
    const c = activeCase(); if (!c) return;
    const a = agentOf(c.case_id); const f = a.flow; const trace = a.trace;
    if (!f || !trace) return;
    if (f.approval) trace.approved = true;
    a.status = "Retrieving case evidence";
    const out = SIM.runTool(c.case_id, trace, f.phone);
    const steps = [
      { state: "done", text: "Active case context confirmed: " + c.case_id },
      { state: "done", text: "Gate 1 (Evidence): " + GATE_LABEL[trace.gates.gate_1_sanity] },
      { state: out.blocked ? "stopped" : "done", text: "Gate 2 (Action): " + GATE_LABEL[trace.gates.gate_2_action] },
      { state: out.clarification || out.notice ? "stopped" : "done", text: "Simulated tool execution: " + trace.selectedTool }
    ];
    if (out.clarification) {
      a.status = "Awaiting IO clarification";
      a.flow = { action: f.action, kind: "clarify", heading: "Awaiting IO clarification · " + c.case_id,
        text: "Multiple or missing CAF candidates match this identifier. Select one candidate to continue.",
        candidates: out.candidates.map((r, i) => ({
          id: "CAF-CAND-" + (i + 1), name: r.evidence_id + " · " + r.fields.Subscriber_Name,
          detail: r.fields.Operator + " · " + r.fields.Status
        })), gates: clone(trace.gates) };
      a.gates = clone(trace.gates);
      logEvent("agent_action", "clarification_requested", trace.selectedTool + " · " + c.case_id);
      renderAgent(); return;
    }
    if (out.notice) { noticeStage(c, a); return; }
    a.status = trace.status;
    a.gates = clone(trace.gates);
    a.flow = { action: f.action, kind: "result", heading: trace.status + " · " + c.case_id,
      text: "Selected tool: " + trace.selectedTool + " (" + trace.risk + " risk).",
      steps, result: trace.result, claims: trace.claims, refs: trace.sourceRefs,
      next: trace.nextStep, gates: clone(trace.gates) };
    SIM.addMessage(c.case_id, "agent", (trace.result || "Completed in simulation") + " [SIMULATED · " + trace.selectedTool + "]", trace.gates, trace.sourceRefs);
    logEvent(out.blocked ? "agent_action_blocked" : "agent_action", out.blocked ? "blocked" : "completed in simulation",
      trace.selectedTool + " · " + trace.id + " · sources=" + trace.sourceRefs.length);
    if (!out.blocked) SIM.updateMemory(c.case_id, trace);
    renderAll();
  }
  function noticeStage(c, a) {
    const n = a.note;
    if (n.stage === "purpose") {
      const m = (n.purpose || "").match(/(?:^|[^\d])([6-9]\d{9})(?!\d)/);
      n.phone = m ? m[1] : (n.phone || c.focus_phone || "9840911223");
      n.stage = "candidate";
    }
    if (n.stage === "candidate") {
      const cands = SIM.candidatesFor(c.case_id, n.phone);
      a.gates = { gate_1_sanity: "simulated_pass", gate_2_action: "awaiting_review", gate_3_closure: "incomplete" };
      a.trace = SIM.createTrace(c.case_id, "Draft a notice for " + mask(n.phone), { tool: "generate_notice_draft", risk: "high", approval: true, reason: "Evidence retrieval precedes recipient identification; consequential draft requires IO approval and is never sent." }, n.phone);
      a.status = "Awaiting IO clarification";
      if (cands.length !== 1) {
        a.flow = { action: "notice", kind: "clarify", heading: "Awaiting IO clarification · recipient candidates",
          text: cands.length > 1
            ? `Multiple conflicting CAF records match ${mask(n.phone)}. Select the intended recipient candidate before drafting.`
            : `No unambiguous CAF recipient candidate found for ${mask(n.phone)}. Provide an exact 10-digit phone or select a candidate.`,
          candidates: cands.map((r, i) => ({
            id: "CAF-CAND-" + (i + 1), name: r.evidence_id + " · " + r.fields.Subscriber_Name,
            detail: `${r.fields.Operator} · ${r.fields.Status} · ${r.fields.Address || "address unavailable"}`
          })), gates: clone(a.gates) };
        renderAgent(); return;
      }
      n.selected = cands[0];
      n.stage = "draft";
    }
    if (n.stage === "draft") {
      const cand = n.selected;
      const refs = recordsOf(c.case_id).filter((r) => r.status !== "rejected" && Object.values(r.fields).some((v) => v === n.phone || v === cand.fields.Subscriber_Name)).slice(0, 6).map((r) => r.evidence_id);
      if (!refs.includes(cand.evidence_id)) refs.unshift(cand.evidence_id);
      const body = `DRAFT NOTICE — SIMULATED TEMPLATE (NOT LEGALLY VALID, NOT SENT)\n\nCase reference: ${c.case_id}\nFIR reference: ${c.fir_number}\nPurpose: ${n.purpose || "Operator record verification"}\nPrepared for IO review by: ${S.user.name} (${S.user.id})\nRecipient candidate (from CAF record ${cand.evidence_id}):\n  Subscriber name: ${cand.fields.Subscriber_Name}\n  Operator: ${cand.fields.Operator}\n  Status: ${cand.fields.Status}\n\nSubject: Request for records associated with identifier ${mask(n.phone)}\n\nThis is a locally generated sample notice based on the case-bound source references below. It has NOT been sent to any operator or person, its recipient is a candidate only, and its legal validity has NOT been established.\n\nSource evidence references:\n  - ${refs.join("\n  - ")}`;
      const docId = uid("DOC");
      docsOf(c.case_id).unshift({
        document_id: docId, document_type: "Notice draft", title: "Sample notice draft for " + mask(n.phone),
        status: "awaiting_io_review", version: 1, created_at: stamp(), updated_at: stamp(),
        created_by: S.user.id, source_ids: refs,
        recipient: { candidate_id: "CAF-CAND-1", subscriber_name: cand.fields.Subscriber_Name, operator: cand.fields.Operator },
        body, versions: [{ version: 1, status: "awaiting_io_review", edited_by: S.user.id, edited_at: stamp(), note: "Initial sample draft" }],
        sent: false, legally_valid: false, simulated: true
      });
      n.documentId = docId; n.stage = "review"; n.body = body;
      a.status = "Awaiting IO approval";
      a.gates = { gate_1_sanity: "simulated_pass", gate_2_action: "awaiting_review", gate_3_closure: "awaiting_review" };
      a.flow = { action: "notice", kind: "draft", heading: "Sample draft awaiting IO review · " + c.case_id,
        text: "Review and edit the sample draft below. Approval records IO review only; nothing is transmitted.", body, refs, gates: clone(a.gates), documentId: docId };
      a.trace.sourceRefs = refs;
      a.trace.result = "Sample draft " + docId + " saved with status awaiting_io_review; sent=false; legally_valid=false.";
      a.trace.status = "Awaiting IO approval";
      SIM.addMessage(c.case_id, "agent", "Prepared sample notice draft " + docId + " for " + (cand.fields.Subscriber_Name || "candidate") + ". Evidence references included; NOT SENT.", a.gates, refs);
      logEvent("document_creation", "awaiting_io_review", docId + " · recipient " + cand.evidence_id);
      renderAll();
    }
  }
  async function backendInstruction(text) {
    const c = activeCase(); if (!c) return;
    const a = agentOf(c.case_id);
    try {
      a.status = "Retrieving case evidence";
      const out = await BACKEND.chat(c.case_id, text);
      const gs = out.gates || {};
      a.gates = {
        gate_1_sanity: gs.gate_1_sanity ? (gs.gate_1_sanity.status === "passed" || gs.gate_1_sanity.status === "passed_with_warnings" ? "passed" : "incomplete") : "idle",
        gate_2_action: gs.gate_2_action ? (gs.gate_2_action.allowed ? "passed" : "blocked") : "idle",
        gate_3_closure: gs.gate_3_closure ? (gs.gate_3_closure.passed ? (gs.gate_3_closure.status === "passed" ? "passed" : "incomplete") : "rejected") : "idle"
      };
      a.trace = {
        id: out.workflow_id, caseId: out.case_id, request: text, status: "Backend workflow " + out.status,
        selectedTool: out.selected_tool || "—", selectionReason: out.selection_reason || "",
        risk: (out.gates && out.gates.gate_2_action && out.gates.gate_2_action.risk_classification) || "—",
        approvalRequired: Boolean(out.approval_required),
        gates: clone(a.gates), params: out.information_used || {},
        result: out.summary, claims: (out.claims || []).map((x) => ({ text: x.statement, kind: x.supported ? "Observed record" : "Unverified lead", src: x.source_ids || [] })),
        sourceRefs: (out.source_refs || []).map((r) => r.evidence_id),
        nextStep: out.clarification_requested ? "IO clarification required." : "Inspect source references and activity history."
      };
      a.status = out.clarification_requested ? "Awaiting IO clarification" : "Completed (backend deterministic workflow)";
      a.flow = { action: "execute", kind: "result", heading: "Backend workflow · " + out.status,
        text: "Deterministic Python gates evaluated by local FastAPI backend.",
        steps: [{ state: out.status === "blocked" ? "stopped" : "done", text: out.summary }],
        result: out.summary, claims: a.trace.claims, refs: a.trace.sourceRefs, next: a.trace.nextStep, gates: clone(a.gates) };
      SIM.addMessage(c.case_id, "agent", out.summary + " [BACKEND DETERMINISTIC SIMULATION]", a.gates, a.trace.sourceRefs);
      logEvent("agent_action", out.status, out.selected_tool || "none · " + out.workflow_id);
      renderAll();
    } catch (err) {
      a.status = "Failed";
      toast("Backend error: " + err.message);
      renderAll();
    }
  }

  /* ---------------- EVENT WIRING ---------------- */
  function wire() {
    $("#loginForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const key = $("#loginAccount").value;
      const u = M.USERS[key];
      if (!u) return;
      S.user = u; S.mode = u.role === "Admin" ? "admin" : "io";
      S.activeCaseId = S.activeCaseId || S.cases[0].case_id;
      $("#loginScreen").hidden = true; $("#app").hidden = false;
      logEvent("login", "success", `${u.name} (${u.id}) signed in · mock account`);
      addNotification(`${u.name} signed in (${u.role}).`);
      renderAll();
      toast(`Signed in as ${u.name} · ${u.role}`);
    });
    [$("#collapseLeft"), $("#collapseLeft2")].forEach((b) => b.addEventListener("click", () => {
      S.leftCollapsed = !S.leftCollapsed;
      localStorage.setItem("aran-left-collapsed", S.leftCollapsed ? "1" : "0");
      renderLayout();
    }));
    $("#collapseRight").addEventListener("click", () => {
      S.rightCollapsed = !S.rightCollapsed;
      localStorage.setItem("aran-right-collapsed", S.rightCollapsed ? "1" : "0");
      renderLayout();
    });
    $("#themeBtn").addEventListener("click", () => {
      S.theme = S.theme === "dark" ? "light" : "dark";
      localStorage.setItem("aran-theme", S.theme);
      document.documentElement.setAttribute("data-theme", S.theme);
      toast(S.theme === "dark" ? "Dark theme" : "Light theme");
    });
    $("#profileBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      const m = $("#profileMenu");
      m.hidden = !m.hidden;
      $("#profileBtn").setAttribute("aria-expanded", String(!m.hidden));
    });
    $("#notifBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      const p = $("#notifPanel");
      p.hidden = !p.hidden;
      $("#profileMenu").hidden = true;
      if (!p.hidden) S.notifications.forEach((n) => (n.unread = false));
      renderHeader();
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".profile-wrap")) { $("#profileMenu").hidden = true; $("#profileBtn").setAttribute("aria-expanded", "false"); }
      if (!e.target.closest(".notif-panel") && !e.target.closest("#notifBtn")) $("#notifPanel").hidden = true;
    });
    $$("#profileMenu [data-menu]").forEach((b) => b.addEventListener("click", () => {
      $("#profileMenu").hidden = true;
      if (b.dataset.menu === "logout") {
        S.user = null; BACKEND.disconnect();
        $("#app").hidden = true; $("#loginScreen").hidden = false;
        renderHeader(); toast("Signed out"); return;
      }
      openProfileDialog(b);
    }));
    $("#caseSearch").addEventListener("input", renderLeft);
    $("#caseStatusFilter").addEventListener("change", (e) => { S.statusFilter = e.target.value; renderLeft(); });
    $("#createCaseBtn").addEventListener("click", (e) => {
      if (S.mode === "admin") { openProfileDialog(e); toast("Use Add Mock IO below to create an account"); return; }
      openDialog("createDialog", e);
    });
    $("#createForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const title = $("#newCaseTitle").value.trim();
      if (!title) return;
      const type = $("#newCaseType").value, ioName = $("#newCaseIO").value;
      const ioId = ioName.includes("IO-02") ? "IO-02" : "IO-01";
      if (S.backend.connected) {
        try {
          const res = await BACKEND.req("/cases", { method: "POST", body: JSON.stringify({ title, assigned_io: ioId, description: type, folder_ref: "", case_tags: [] }) });
          await BACKEND.syncAll();
          S.activeCaseId = res.case.case_id;
          toast("Case created on local backend");
        } catch (err) { toast("Backend case creation failed: " + err.message); return; }
      } else {
        const id = "CASE-FIR-" + String(110 + S.cases.length) + "-2026";
        const c = {
          case_id: id, title, status: "ongoing", assigned_io: ioId, fir_number: "FIR_" + (110 + S.cases.length) + "_2026",
          folder_ref: "NOT_ASSIGNED", focus_phone: "", case_tags: [], created_at: stamp(), updated_at: stamp(),
          description: type + " · newly created demonstration case.", last_activity: stamp(), pending_actions: 1,
          related_cases: [], folder_assigned: false, parsed_confirmed: false,
          intake_note: "Awaiting IO folder selection and explicit parse confirmation."
        };
        S.cases.unshift(c);
        S.activeCaseId = id;
        logEvent("case_creation", "created", `${id} · ${title} · assigned ${ioId}`, id);
      }
      $("#createForm").reset();
      closeDialog("createDialog");
      renderAll();
      selectTab("evidence");
      toast("Case created — select a folder in Add Evidence before parsing");
    });
    [$("#createDialog"), $("#previewDialog"), $("#gateDialog"), $("#profileDialog")].forEach((d) => {
      d.addEventListener("close", () => { if (S.lastTrigger && S.lastTrigger.nodeType === 1 && document.contains(S.lastTrigger)) S.lastTrigger.focus(); });
    });
    $$("dialog [value=cancel]").forEach((b) => b.addEventListener("click", () => closeDialog(b.closest("dialog").id)));
    $$('[role="tab"]').forEach((t) => {
      t.addEventListener("click", () => selectTab(t.dataset.tab));
      t.addEventListener("keydown", (e) => {
        const tabs = $$('[role="tab"]'); const i = tabs.indexOf(t);
        let next = null;
        if (e.key === "ArrowRight") next = tabs[(i + 1) % tabs.length];
        else if (e.key === "ArrowLeft") next = tabs[(i - 1 + tabs.length) % tabs.length];
        else if (e.key === "Home") next = tabs[0];
        else if (e.key === "End") next = tabs[tabs.length - 1];
        if (next) { e.preventDefault(); selectTab(next.dataset.tab, true); }
      });
    });
    $$(".qa").forEach((b) => b.addEventListener("click", () => promptAction(b.dataset.action)));
    $("#chatForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const text = $("#chatInput").value.trim();
      if (!text) return;
      $("#chatInput").value = "";
      const a = S.mode === "io" && S.activeCaseId ? agentOf(S.activeCaseId) : null;
      const action = a && a.flow ? a.flow.action : null;
      startInstruction(text, action);
    });
    $$(".mobile-nav button").forEach((b) => b.addEventListener("click", () => {
      S.mobile = b.dataset.mobile; renderLayout();
    }));
    $("#folderInput").addEventListener("change", (e) => inventoryFolder(Array.from(e.target.files || []), false));

    /* Delegated clicks for dynamic content */
    document.addEventListener("click", async (e) => {
      const t = e.target.closest("[data-case],[data-group],[data-act],[data-ev-view],[data-gate],[data-source],[data-preview-file],[data-template],[data-doc-edit],[data-doc-review],[data-doc-versions],[data-preview-doc],[data-flow-opt],[data-flow-approve],[data-flow-run],[data-flow-stop],[data-candidate],[data-draft-save],[data-draft-review],[data-admin-section]");
      if (!t) return;
      const gate = t.dataset.gate;
      if (gate) { openGateDialog(gate, t.dataset.gateState || "idle", t); return; }
      const src = t.dataset.source;
      if (src) { openSourcePreview(src, t); return; }
      if (t.dataset.previewFile) {
        const f = activeCase() && filesOf(activeCase().case_id).find((x) => x.file_id === t.dataset.previewFile);
        if (f) {
          $("#previewTitle").textContent = "Original file (read-only) · " + f.name;
          $("#previewBody").innerHTML = `<p class="hint">${esc(f.path)} · ${esc(f.category)} · ${fmtBytes(f.size)} · ${esc(f.integrity_status)}</p>
            <p class="hint">${esc(M.meta.policyNote)}</p><pre class="preview">${esc((f.preview || []).join("\n"))}</pre>`;
          openDialog("previewDialog", t);
        }
        return;
      }
      if (t.dataset.adminSection) { S.adminSection = t.dataset.adminSection; renderAdmin(); return; }
      const caseId = t.dataset.case;
      if (caseId) {
        if (S.cases.some((c) => c.case_id === caseId)) {
          S.activeCaseId = caseId; S.intake.active = false;
          logEvent("case_access", "opened", caseId, caseId);
          if (S.backend.connected) { await BACKEND.select(caseId); }
          if (window.innerWidth <= 900) S.mobile = "workspace";
          renderAll();
        }
        return;
      }
      if (t.dataset.group) { S.groupsOpen[t.dataset.group] = !S.groupsOpen[t.dataset.group]; renderLeft(); return; }
      if (t.dataset.evView) { S.evidenceView = t.dataset.evView; renderEvidence(); return; }
      if (t.dataset.flowOpt) {
        const a = agentOf(S.activeCaseId);
        if (t.dataset.flowKey === "notice") {
          const m = t.dataset.flowOpt.match(/(?:^|[^\d])([6-9]\d{9})(?!\d)/);
          if (m) a.note.phone = m[1];
          a.note.purpose = t.dataset.flowOpt; a.note.stage = "candidate"; noticeStage(activeCase(), a);
        }
        else startInstruction(t.dataset.flowOpt, t.dataset.flowKey);
        return;
      }
      if (t.dataset.flowApprove || t.dataset.flowRun) { runDecision(); return; }
      if (t.dataset.flowStop) {
        const a = agentOf(S.activeCaseId);
        a.status = "Stopped"; a.flow = null;
        if (a.trace) a.trace.status = "Stopped";
        logEvent("agent_action", "stopped", "IO stopped simulated workflow");
        renderAll(); toast("Simulated workflow stopped"); return;
      }
      if (t.dataset.candidate) {
        const a = agentOf(S.activeCaseId); const c = activeCase();
        if (a.flow && a.flow.action === "notice") {
          const idx = parseInt(t.dataset.candidate.match(/CAF-CAND-(\d+)/)[1], 10) - 1;
          const cands = SIM.candidatesFor(c.case_id, a.note.phone);
          if (cands[idx]) { a.note.selected = cands[idx]; a.note.stage = "draft"; noticeStage(c, a); }
          return;
        }
        // Candidate selection from medium-risk subscriber workflow.
        a.status = "Awaiting IO approval";
        a.trace.approved = true;
        const r = SIM.runTool(c.case_id, a.trace, a.flow.phone);
        a.flow = { action: "execute", kind: "result", heading: "Completed in simulation · " + c.case_id,
          text: "IO selected " + t.dataset.candidate + ".",
          steps: [{ state: "done", text: "IO clarification received" }, { state: "done", text: "Gate 2 (Action): Simulated pass" }],
          result: r.result, claims: r.clarification ? [] : a.trace.claims, refs: a.trace.sourceRefs,
          next: "Inspect source references.", gates: clone(a.trace.gates) };
        if (!r.clarification) SIM.addMessage(c.case_id, "agent", a.trace.result, a.trace.gates, a.trace.sourceRefs);
        logEvent("io_approval", "approved sample", t.dataset.candidate);
        renderAll(); return;
      }
      if (t.dataset.draftSave || t.dataset.draftReview) {
        const a = agentOf(S.activeCaseId); const c = activeCase();
        const doc = docsOf(c.case_id).find((d) => d.document_id === (a.flow && a.flow.documentId));
        if (!doc) return;
        const textarea = $("#flowDraftText");
        if (t.dataset.draftSave) {
          if (!textarea || !textarea.value.trim()) { toast("Draft cannot be empty"); return; }
          doc.body = textarea.value.trim();
          doc.version += 1; doc.updated_at = stamp();
          doc.versions.push({ version: doc.version, status: doc.status, edited_by: S.user.id, edited_at: stamp(), note: "IO edited sample draft" });
          logEvent("document_edit", "version_" + doc.version, doc.document_id);
          toast("Saved sample draft v" + doc.version);
          renderAll(); return;
        }
        doc.status = t.dataset.draftReview === "approve" ? "approved (IO-reviewed sample)" : "rejected";
        doc.updated_at = stamp();
        doc.versions.push({ version: doc.version, status: doc.status, edited_by: S.user.id, edited_at: stamp(), note: "IO " + t.dataset.draftReview + " — not sent" });
        a.gates.gate_3_closure = t.dataset.draftReview === "approve" ? "simulated_pass" : "simulated_fail";
        if (a.trace) a.trace.gates.gate_3_closure = a.gates.gate_3_closure;
        a.status = "Completed in simulation";
        a.flow = { action: "notice", kind: "result", heading: "IO " + t.dataset.draftReview + " sample draft · " + c.case_id,
          text: t.dataset.draftReview === "approve" ? "IO approval recorded. Notice was NOT sent and is NOT legally valid." : "IO rejected the sample draft. Nothing was sent.",
          steps: [{ state: "done", text: "Evidence retrieved" }, { state: "done", text: "Gate 2 (Action): Awaiting IO approval" }, { state: t.dataset.draftReview === "approve" ? "done" : "stopped", text: "Gate 3 (Result): " + GATE_LABEL[a.gates.gate_3_closure] }],
          refs: doc.source_ids, gates: clone(a.gates), next: "Review the document in Documents tab." };
        logEvent("io_approval", doc.status, doc.document_id + " · notice_sent=false · legally_valid=false");
        renderAll();
        toast(t.dataset.draftReview === "approve" ? "Sample draft approved — not sent" : "Sample draft rejected — not sent");
        return;
      }
      if (t.dataset.template) {
        const tpl = M.DOCUMENT_TEMPLATES.find((x) => x.id === t.dataset.template);
        if (tpl) { selectTab("documents"); promptAction("notice"); toast("Selected " + tpl.name + " — complete recipient details in ARAN agent"); }
        return;
      }
      if (t.dataset.docEdit) {
        const d = docsOf(activeCase().case_id).find((x) => x.document_id === t.dataset.docEdit);
        if (!d) return;
        openDialog("previewDialog", t);
        $("#previewTitle").textContent = "Edit sample draft · " + d.document_id;
        $("#previewBody").innerHTML = `<p class="hint">Editing creates a new version in demo state. Sample only — never sent.</p>
          <div class="draft-box"><textarea id="docEditText" aria-label="Edit sample draft">${esc(d.body)}</textarea></div>
          <div class="dialog-actions"><button class="btn btn-gold" id="docEditSave">Save version</button></div>`;
        $("#docEditSave").addEventListener("click", async () => {
          const body = $("#docEditText").value.trim();
          if (!body) return;
          if (S.backend.connected) {
            try { await BACKEND.req("/documents/" + encodeURIComponent(d.document_id), { method: "PATCH", body: JSON.stringify({ new_body: body }) }); }
            catch (err) { toast("Backend edit failed: " + err.message); return; }
          }
          d.body = body; d.version += 1; d.updated_at = stamp();
          d.versions.push({ version: d.version, status: d.status, edited_by: S.user.id, edited_at: stamp(), note: "IO edited in Documents tab" });
          logEvent("document_edit", "version_" + d.version, d.document_id);
          closeDialog("previewDialog"); renderAll(); toast("Saved version " + d.version);
        });
        return;
      }
      if (t.dataset.docReview) {
        const d = docsOf(activeCase().case_id).find((x) => x.document_id === t.dataset.docId);
        if (!d) return;
        if (S.backend.connected) {
          try { await BACKEND.req("/documents/" + encodeURIComponent(d.document_id) + "/review", { method: "POST", body: JSON.stringify({ decision: t.dataset.docReview, notes: "IO review in prototype; not sent" }) }); }
          catch (err) { toast("Backend review failed: " + err.message); return; }
        }
        d.status = t.dataset.docReview === "approve" ? "approved (IO-reviewed sample)" : "rejected";
        d.updated_at = stamp();
        d.versions.push({ version: d.version, status: d.status, edited_by: S.user.id, edited_at: stamp(), note: "IO " + t.dataset.docReview + " — not sent" });
        logEvent("document_review", d.status, d.document_id + " · notice_sent=false");
        renderAll(); toast("Sample draft " + t.dataset.docReview + "d — not sent");
        return;
      }
      if (t.dataset.docVersions) {
        const box = $("#vers-" + t.dataset.docVersions);
        if (box) { box.hidden = !box.hidden; t.setAttribute("aria-expanded", String(!box.hidden)); }
        return;
      }
      if (t.dataset.previewDoc) {
        const d = docsOf(activeCase().case_id).find((x) => x.document_id === t.dataset.previewDoc);
        if (!d) return;
        $("#previewTitle").textContent = "Source-backed preview · " + d.document_id;
        $("#previewBody").innerHTML = `<p class="hint">Sample document · NOT SENT · NOT LEGALLY VALID</p><pre class="preview">${esc(d.body)}</pre><h4>Source references</h4>${srcRefs(d.source_ids)}`;
        openDialog("previewDialog", t);
        return;
      }
      const act = t.dataset.act;
      if (!act) return;
      if (act === "goto-evidence") selectTab("evidence");
      else if (act === "goto-activity") selectTab("activity");
      else if (act === "show-agent") { S.rightCollapsed = false; S.mobile = "agent"; renderLayout(); }
      else if (act === "start-intake") { S.intake = { active: true, step: 1, folderLabel: "", candidates: [], selected: [], result: null, simulated: false }; renderEvidence(); }
      else if (act === "cancel-intake") { S.intake.active = false; renderEvidence(); }
      else if (act === "pick-folder") {
        if (!("webkitdirectory" in document.createElement("input"))) { toast("Native folder picker unavailable — use simulated folder"); return; }
        $("#folderInput").click();
      }
      else if (act === "sim-folder") {
        const c = activeCase();
        inventoryFolder(M.filesForCase(c.case_id).map((f) => ({
          name: f.name, size: f.size, webkitRelativePath: c.folder_ref + "/" + f.path
        })), true);
      }
      else if (act === "confirm-intake") confirmIntake();
      else if (act === "clear-notifs") { S.notifications.forEach((n) => (n.unread = false)); renderHeader(); renderNotifications(); }
      else if (act === "export-activity" || act === "export-audit") {
        downloadSample("aran-sample-" + act + ".json", { disclaimer: M.meta.disclaimer, exported_at: stamp(), events: act === "export-audit" ? S.activity : S.activity.filter((x) => x.case_id === S.activeCaseId) });
      }
      else if (act === "toggle-theme") $("#themeBtn").click();
      else if (act === "toggle-left") $("#collapseLeft").click();
      else if (act === "toggle-right") $("#collapseRight").click();
      else if (act === "add-mock-io") { S.adminSection = "users"; renderAdmin(); toast("Mock IO accounts are managed by Admin; no public sign-up"); }
      else if (act === "check-health") {
        const out = $("#healthResult");
        if (out) out.textContent = "Checking http://127.0.0.1:8000/health …";
        try {
          const h = await BACKEND.health();
          if (out) out.textContent = "Connected: " + JSON.stringify(h);
          toast("Local FastAPI backend detected");
        } catch (err) { if (out) out.textContent = "Not reachable (" + err.message + "). Running local simulation."; toast("Local FastAPI backend not detected"); }
      }
      else if (act === "backend-connect") {
        const u = ($("#backendUser") && $("#backendUser").value.trim()) || "io.karthik";
        const p = ($("#backendPass") && $("#backendPass").value) || "";
        if (!p) { toast("Enter the local backend demo password"); return; }
        try {
          const user = await BACKEND.login(u, p);
          S.mode = "admin"; // backend does not expose IO chat to Admin? Actually backend allows both; set role-based mode.
          S.mode = user.role === "Admin" ? "admin" : "io";
          closeDialog("profileDialog"); renderAll();
          toast("Connected to FastAPI backend as " + user.display_name);
        } catch (err) { toast("Backend login failed: " + err.message); }
      }
      else if (act === "backend-disconnect") { BACKEND.disconnect(); closeDialog("profileDialog"); toast("Disconnected — local simulation restored"); }
    });

    /* Change / input handlers for dynamic controls */
    document.addEventListener("change", (e) => {
      const el = e.target;
      if (el.id === "evCategory") { S.evidenceFilter.category = el.value; renderEvidence(); }
      else if (el.id === "evStatus") { S.evidenceFilter.status = el.value; renderEvidence(); }
      else if (el.id === "actFilter") { S.activityFilter = el.value; renderActivity(); }
      else if (el.dataset.intakeFile !== undefined) {
        const idx = Number(el.dataset.intakeFile);
        if (el.checked && !S.intake.selected.includes(idx)) S.intake.selected.push(idx);
        if (!el.checked) S.intake.selected = S.intake.selected.filter((x) => x !== idx);
        renderEvidence();
      }
    });
    document.addEventListener("input", (e) => {
      if (e.target.id === "evSearch") {
        S.evidenceFilter.q = e.target.value;
        const pos = e.target.selectionStart;
        renderEvidence();
        const box = $("#evSearch"); if (box) { box.focus(); box.setSelectionRange(pos, pos); }
      } else if (e.target.id === "adminFilter") {
        S.adminFilter = e.target.value;
        const pos = e.target.selectionStart;
        renderAdmin();
        const box = $("#adminFilter"); if (box) { box.focus(); box.setSelectionRange(pos, pos); }
      }
    });
  }

  function inventoryFolder(files, simulated) {
    const c = activeCase(); if (!c) return;
    if (!files.length) { toast("No files detected in the selected folder"); return; }
    const candidates = files.map((f, i) => {
      const path = f.webkitRelativePath || f.name;
      const category = SIM.intakeClassify(f.name);
      return {
        name: f.name, path, size: f.size || 0, category,
        detected_by: simulated ? "simulated folder heuristic" : "filename / extension (contents not read)",
        idx: i
      };
    });
    S.intake = {
      active: true, step: 2,
      folderLabel: simulated ? c.folder_ref + " (SIMULATED FOLDER)" : (candidates[0].path.split("/")[0] || "Selected folder"),
      candidates, selected: candidates.map((_, i) => i), result: null, simulated
    };
    logEvent("evidence_inventory", candidates.length + " files detected", S.intake.folderLabel);
    renderEvidence();
    toast(`Inventoried ${candidates.length} file(s) — review before confirming`);
  }
  function confirmIntake() {
    const c = activeCase(); if (!c) return;
    if (S.backend.connected) { toast("Folder intake is local simulation only (no backend parsing endpoint)"); }
    const chosen = S.intake.selected.map((i) => S.intake.candidates[i]).filter(Boolean);
    if (!chosen.length) return;
    const result = SIM.parseIntake(c.case_id, chosen);
    S.intake.step = 3; S.intake.result = result;
    logEvent("evidence_parsing", "IO-confirmed (simulated)", `${result.files} file(s); accepted=${result.accepted}; rejected=${result.rejected}`, c.case_id);
    addNotification(`Simulated parse confirmed for ${c.case_id}: ${result.accepted} accepted, ${result.rejected} rejected.`, c.case_id);
    renderAll();
    selectTab("evidence");
    toast("Simulated parse complete — see accepted and rejected records");
  }

  /* ---------------- INIT ---------------- */
  function init() {
    // Seeded demo cases have IO-confirmed sample parses in the synthetic audit trail.
    // Newly created cases start with an empty inventory until the IO confirms a folder.
    S.cases.forEach((c) => {
      S.files[c.case_id] = clone(M.filesForCase(c.case_id));
      S.records[c.case_id] = clone(M.BASE_RECORDS);
    });
    S.activeCaseId = S.cases[0].case_id;
    document.documentElement.setAttribute("data-theme", S.theme);
    setInterval(() => { const el = $("#istClock"); if (el) el.textContent = istNow(); }, 1000);
    wire();
    renderHeader();
  }
  init();
})();
