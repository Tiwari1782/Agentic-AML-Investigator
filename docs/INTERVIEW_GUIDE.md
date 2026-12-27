# LedgerSentinel — Interview Guide

A plain-English guide to **LedgerSentinel** (`DBMS - Fortress Ledger`), based strictly on the real code, Neon PostgreSQL database, and eval runs on the `phase-5/rag-guardrails` branch. No secrets, no invented numbers.

Status labels used throughout:
- **Built** — implemented, tested, and working in this branch.
- **Partly built** — core backend/data exists, some wiring or UI still pending.
- **Planned** — not built yet.

---

## 1. Project Summary

**LedgerSentinel** started as a MERN banking ledger (React 19, Node.js/Express, Socket.IO, MySQL 8) and was migrated to **FastAPI + Neon PostgreSQL (`pgvector`)** while keeping the existing React UI. On top of the banking ledger, it adds an admin-only **AI fraud and AML investigator** with:
- Read-only **MCP tool servers** (no LLM-generated SQL).
- A **single investigator agent** with free-tier model fallback (Gemini → Groq).
- **Append-only, hash-chained audit logs** with an external tip anchor.
- **Human-only approvals** (agents never move money, freeze accounts, or approve loans).
- A **hybrid RAG policy index** (`pgvector` + PostgreSQL full-text search + Reciprocal Rank Fusion + local ONNX reranker) with strict **US vs India jurisdiction isolation**.

### Status at a Glance

| Area | Status | Notes |
| --- | --- | --- |
| Phase 1: Security fixes (no public admin signup, rate limits, cookie auth) | **Built** | Merged on `main` |
| Phase 2: FastAPI + Neon PostgreSQL + WebSockets + React switch | **Built** | Old `server/` kept for reference |
| Phase 3: Append-only hash-chained audit logs + AI Command Center UI | **Built** | 5 tabs: Live, Pipeline, Evals, Audit, Approvals |
| Phase 4: 4 FastMCP servers + single investigator agent + evals + CI gate | **Built** | Merged on `main` (`0f90f92`) |
| Phase 5 Part 1–2: RAG schema, PDF/MD parser, local embeddings, hybrid search, `search_policies` MCP tool | **Built** | 13/13 docs `INDEXED`, 2,172 chunks, `0` duplicates |
| Phase 5 Part 3–5: Guardrails, citations, SQL number checks, file storage, 48-Q RAG eval, `/admin/rag` UI (Ask/Pipeline/Library/Evals) | **Built** | 48-Q strict section eval persisted in Postgres; 13 files stored (`11.4 MB`, DB `27 MB -> 38 MB`) |
| Phase 6: Multi-agent LangGraph split (Transaction, Network, Policy, Report) | **Planned** | Single agent runs today |
| Phase 7: Traditional fraud ML model on public dataset (time split, PR-AUC) | **Planned** | Not started yet |

---

## 2. Architecture & Flow Diagram

```mermaid
flowchart LR
    UI["React 19 + Vite 8\n(Existing UI + /admin/ai)"]
    API["FastAPI Backend\n(REST + WebSockets)"]
    AUTH["Auth / RBAC\n(JWT HttpOnly Cookie)"]
    AGENT["Investigator Agent\n(Gemini -> Groq fallback)"]
    MCP["4 FastMCP Servers\n(Session role enforced in code)"]
    PG[("Neon PostgreSQL + pgvector\n(Ledger, Audit, Evals, RAG)")]
    ANCHOR["External Anchor File\n(anchors/audit_tip.json)"]
    ONNX["Local ONNX Models\n(bge-small + MiniLM reranker)"]

    UI <-->|"HTTP / WS"| API
    API --> AUTH
    API --> AGENT
    AGENT -->|"Runtime tool discovery\nlist_tools()"| MCP
    AGENT -->|"Masked prompts"| ONNX
    MCP -->|"Static SQL\nSET TRANSACTION READ ONLY"| PG
    AGENT -->|"Save event first,\nthen stream WS"| PG
    PG -->|"Hash-chain tip"| ANCHOR
```

**Request flow for an investigation:**
1. An admin clicks **Investigate** on `/admin/ai` (customers are refused by RBAC in FastAPI).
2. FastAPI sets the verified caller role inside a Python `ContextVar` (`session_role_context()`), never in tool arguments.
3. The investigator agent discovers available tools at runtime via MCP `list_tools()`.
4. Account numbers, emails, and UUIDs are masked before anything goes to the LLM.
5. Every step (plan, tool start, tool result, fallback, final verdict) is written to `ai_audit_logs` **first**, then streamed over WebSocket to the UI.
6. The agent can only propose actions (`FLAG_FOR_ANALYST_REVIEW`) in `proposed_actions`. A human admin clicks **Approve** or **Reject**.

---

## 3. Agent, Model Fallback, Approvals & Audit

- **Agent (`Built`):** Single investigator loop in `backend/app/services/investigator_agent.py`.
  - Uses **Gemini** (primary) with **Groq** fallback (free tiers only, configured via `LLM_MODEL` and `GROQ_MODEL` in `backend/.env`, never hardcoded).
  - Hard limits enforced in code (`backend/app/core/config.py`):
    - `AGENT_MAX_STEPS = 6`
    - `AGENT_MAX_TOOL_CALLS = 6`
    - `AGENT_TIMEOUT_SECONDS = 90`
  - Timed-out runs are marked **incomplete** with no verdict and no proposed action.
  - Guard rule: if a spatial/impossible-travel or fraud hit exists, the agent must investigate further before returning LOW.
- **Approvals (`Built`):**
  - Stored in `proposed_actions`.
  - **One open proposal per account** — newer runs supersede older ones without deleting history (older ones move to an **Outdated** filter).
  - Agents never freeze accounts, move money, or approve loans.
- **Audit Logs (`Built`):**
  - `ai_audit_logs` is **append-only** via a PostgreSQL trigger.
  - Each row stores a SHA-256 hash chained to the previous row (`fn_ai_audit_chain_hash()` with an advisory lock to prevent concurrent chain forks).
  - The latest verified hash is also stored **outside** the database in `anchors/audit_tip.json` so rewriting the entire DB chain can still be detected.
  - **Honest quirk:** `ai_audit_logs` uses even IDs (`2, 4, 6, ...`) because Postgres reserves an identity sequence value before the `BEFORE INSERT` trigger runs `nextval()` inside its advisory lock. Hash chaining itself is intact.

---

## 4. MCP Servers & Tools (`Built`)

All 4 servers use **FastMCP**, live in `backend/app/mcp/`, and enforce `require_admin_role()` inside Python code. Tool inputs **never** accept a `caller_role` parameter. Standalone servers read `MCP_SERVER_ROLE` from the server's own environment (unset by default = no admin access).

| Server | Tool | Purpose | Key Input | Output | Safety Guard |
| --- | --- | --- | --- | --- | --- |
| `ledgersentinel-ledger` | `get_account_summary` | Balance, status, tx totals, near-$10k count, fraud & spatial hits | `account_id` (UUID) | Masked summary dict | Static SQL, `SET TRANSACTION READ ONLY`, PII masked |
| `ledgersentinel-ledger` | `get_recent_transactions` | Recent inbound/outbound transactions | `account_id`, `limit` (max 25) | Masked tx list | Static SQL, read-only, capped limit |
| `ledgersentinel-ledger` | `check_laundering_loops` | Closed, forward-in-time, similar-amount transfer loops | `account_id`, `window_hours` (1–168), `tolerance_pct` (0.05–0.50) | Loop count, masked path, open chains separate | Static recursive CTE, read-only, ignores unrelated loops |
| `ledgersentinel-files` | `list_policy_files` | List readable `.md`/`.txt` files in allowlisted folder | None | Sorted filenames | Strict folder allowlist, blocks `external/` |
| `ledgersentinel-files` | `read_policy_file` | Read one policy file | `filename` | File content (max 6,000 chars) | Blocks `..`, `\`, `/`, outside dirs, non-allowlisted exts |
| `ledgersentinel-files` | `ping_policy_index` | Test tool proving zero-code runtime discovery | None | `{status, policy_count}` | Admin role required |
| `ledgersentinel-files` | `search_policies` | Hybrid RAG search over **approved** policy docs | `query`, `jurisdiction_scope` (`us`/`in`/`all`), `top_k`, `mode` | Ranked chunks, scores, citations, `confidence` | `SET TRANSACTION READ ONLY`, `d.approved = true`, strict jurisdiction filter |
| `ledgersentinel-web` | `search_aml_typology` | Template-only AML typology lookup | `template_key`, `blocked_values` | Disabled notice or results | Blocks emails, `FL...` accounts, known customer values, unapproved keys; disabled by default (`WEB_SEARCH_ENABLED=false`) |
| `ledgersentinel-apis` | `fetch_allowlisted_get` | GET-only HTTPS request to allowlisted hosts | `url`, `method` | Status code + 2,000-char preview | Blocks non-GET, non-HTTPS, localhost, raw IPs, non-allowlisted hosts, redirects |

---

## 5. RAG Pipeline Step by Step

1. **Source Documents (`Built`):**
   - **6 synthetic internal Markdown policies** (`backend/data/policies/internal/`, tagged `US-DEMO`): `impossible_travel`, `investigation_procedure`, `laundering_rings`, `mule_accounts`, `rapid_transfers`, `structuring` (45 chunks total).
   - **7 official PDFs** (`backend/data/policies/external/`, gitignored, 581 pages total):
     - `rbi_kyc_commercial_banks_2025.pdf` (`IN`, 103 pages, 249 chunks)
     - `fiu_ind_brochure.pdf` (`IN`, 2 pages, 13 chunks)
     - `fiu_ind_str_trends.pdf` (`IN`, 30 pages, 78 chunks)
     - `ffiec_appendix_f_red_flags.pdf` (`US`, 10 pages, 27 chunks)
     - `fincen_2025_cmln_mules.pdf` (`US`, 15 pages, 58 chunks)
     - `fatf_professional_ml_2018.pdf` (`INTL`, 53 pages, 155 chunks)
     - `fatf_india_evaluation_2024.pdf` (`IN`, 368 pages, 1,547 chunks)
2. **Parsing & Chunking (`Built` — `backend/app/services/rag_parser.py`):**
   - Uses `pymupdf==2.3` for PDFs.
   - Strips repeated headers/footers appearing on `>= 40%` of pages (and bare page numbers).
   - Preserves chapter/section paths from PDF bookmarks (TOC) and numbered headings.
   - Extracts tables via `find_tables()` as readable `[TABLE]` Markdown blocks.
   - Chunks at `MAX_CHUNK_CHARS = 1200` with `150` char overlap; masks UUIDs, emails, and `FL...` accounts before storage.
   - Deduplicates by `(chunk_index, page, sha256(content))`.
   - Resumes interrupted `PENDING` PDFs using `start_page` so `find_tables()` is not re-run on already-indexed pages.
3. **384-Number Embeddings (`Built` — `backend/app/services/rag_embeddings.py`):**
   - Free local ONNX model `BAAI/bge-small-en-v1.5` via `fastembed==0.10.0` (no paid API, no billing).
   - Each chunk becomes a **384-dimensional vector** stored in `policy_chunks.embedding` (`vector(384)`).
4. **Vector Search (`Built`):**
   - `pgvector` HNSW cosine index (`1 - (embedding <=> query_vec)`), top 15 candidates.
5. **Full-Text Search (`Built`):**
   - PostgreSQL `TSVECTOR` + GIN index using `plainto_tsquery('english', query)` and `ts_rank_cd`, top 15 candidates.
6. **Reciprocal Rank Fusion — RRF (`Built`):**
   - Combines vector rank and FTS rank with `score = sum(1 / (60 + rank))` so keyword matches (like exact form names or laws) and meaning matches reinforce each other.
7. **Local Reranker (`Built`):**
   - Free local ONNX cross-encoder `Xenova/ms-marco-MiniLM-L-6-v2` scores the top 12 RRF candidates as `(query, chunk)` pairs. Falls back cleanly to RRF if unavailable offline.
8. **Neighbors & Confidence (`Built`):**
   - Attaches short previous/next chunk excerpts (`prev_excerpt`, `next_excerpt`) for continuity in long PDFs.
   - Returns `confidence`: `high`, `partial`, or `not_found` (when best vector similarity `< 0.42` and no FTS match).
9. **Citations (`Built` in search, `Planned` in agent UI):**
   - Format: `[Title · Section · p.Page · Jurisdiction]`.
   - Wiring clickable citations into the agent report & case file UI is Phase 5 Part 3 (**Planned**).

### Real Sample Searches (Verified Live on Neon)

- **US structuring** (`scope=us`, `confidence=high`, `reranked=True`):
  - `[Internal Policy: Structuring · Structuring Policy > STR-1 Definition · p.1 · US-DEMO]` (`vec=0.7748`, `rr=0.6824`)
  - `[2025 advisory on Chinese money laundering networks · ... > 52. 31 U.S.C. § 5318(g)(3)... · p.12 · US]` (`vec=0.7647`, `rr=-2.0455`)
  - `[Professional Money Laundering · ... · p.22 · INTL]` (`vec=0.7128`, `rr=-5.3562`)
- **India KYC & STR rules** (`scope=in`, `confidence=high`, `reranked=True`):
  - `[STR trend analysis report · ... · p.5 · IN]` (`vec=0.7863`, `rr=3.2773`)
  - `[STR trend analysis report · ... · p.29 · IN]` (`vec=0.7687`, `rr=3.2765`)
  - `[India mutual evaluation report · ... > 292 | TECHNICAL COMPLIANCE ANNEX · p.294 · IN]` (`vec=0.7901`, `rr=2.6212`)
- **India FIU trends** (`scope=in`, `confidence=high`, `reranked=True`):
  - `[STR trend analysis report · ... · p.6 · IN]` (`vec=0.7687`, `fts=0.0019`, `rrf=0.03105`, `rr=6.651`)
- Zero cross-jurisdiction leakage observed.

---

## 6. Why PostgreSQL + `pgvector` Instead of Chroma?

| Factor | PostgreSQL + `pgvector` (Chosen) | Chroma |
| --- | --- | --- |
| Single source of truth | Ledger, audit logs, evals, and RAG chunks live in one DB | Separate vector store to sync, back up, and secure |
| ACID & transactions | Atomic joins with `policy_documents.approved = true` | Eventual consistency between SQL metadata and vectors |
| Hybrid search | Native `TSVECTOR` + `pgvector` HNSW in one SQL query | Requires extra BM25/FTS layer outside Chroma |
| Security & RBAC | Existing read-only DB role + `SET TRANSACTION READ ONLY` works directly | Second set of credentials and access rules |
| **Trade-off** | Not built for billions of vectors; larger RAM/storage footprint for HNSW | Simpler for quick local prototypes with no SQL DB |

For a banking app with strict approval flags, jurisdiction filters, and 2,172–100k policy chunks, **PostgreSQL + `pgvector`** is simpler, safer, and easier to audit.

---

## 7. Storage & Live Database Sizes

- **Official PDFs (untracked):** `backend/data/policies/external/` (gitignored; metadata in `sources.json`).
- **Internal synthetic policies (tracked):** `backend/data/policies/internal/`.
- **External audit chain anchor:** `backend/anchors/audit_tip.json` (tests use a separate temp anchor file).
- **Fraud labels (hidden from agent):** separate eval JSON files under `backend/evals/`.

### Exact Neon PostgreSQL Table Sizes (Live Snapshot)

| Table | Rows | Size | Purpose |
| --- | ---: | ---: | --- |
| `policy_chunks` | 2,172 | 14 MB | Chunks, `tsvector`, and 384-dim `pgvector` embeddings |
| `audit_logs` | 3,156 | 1,480 kB | Banking/admin audit trail |
| `transactions` | 2,640 | 1,192 kB | Synthetic ledger transfers |
| `ai_audit_logs` | 394 | 336 kB | Append-only, hash-chained AI step log |
| `accounts` | 150 | 120 kB | Customer accounts |
| `users` | 152 | 112 kB | 2 admins + 150 customers |
| `agent_runs` | 52 | 80 kB | Investigation run records |
| `eval_results` | 49 | 80 kB | Per-case eval verdicts and metrics |
| `proposed_actions` | 34 | 72 kB | Human-only approval queue |
| `loans` | 60 | 72 kB | Loan requests & scores |
| `monthly_statements` | 75 | 72 kB | Generated monthly statements |
| `policy_documents` | 13 | 64 kB | Policy metadata, SHA-256, `approved`, `index_status` |
| `eval_runs` | 7 | 40 kB | Versioned eval run summaries |
| `scheduled_transfers` | 55 | 40 kB | Recurring/scheduled transfers |
| `spatial_fraud_logs` | 55 | 40 kB | Impossible-travel detections |
| `fraud_summary` | 60 | 40 kB | Flagged summary hits |
| `system_state` | 1 | 24 kB | Lockdown flag / state |
| `alembic_version` | 1 | 24 kB | Migration version (`0004`) |
| `rag_eval_results` | 0 | 24 kB | Reserved for Phase 5 Part 4 |
| `rag_query_logs` | 0 | 16 kB | Reserved for Phase 5 Part 3 |
| `rag_eval_runs` | 0 | 16 kB | Reserved for Phase 5 Part 4 |

---

## 8. Jurisdiction Rules & Guardrails

### Jurisdiction Isolation (`Built` in search layer)
- `us` (default for demo investigations): `['US-DEMO', 'US', 'INTL']` — **never** India.
- `in`: `['IN', 'INTL']` — **never** US or US-DEMO.
- `all`: runs two **separate** queries and returns `{us: ..., in: ...}` — never mixes US and India rules or converts currency thresholds.
- Unapproved uploaded documents have `approved = false` and are excluded at the SQL level (`WHERE d.approved = true`).

### Guardrails & Their Real Limits
| Guardrail | Status | Real Limit |
| --- | --- | --- |
| No autonomous money movement/freezing | **Built** | Enforced by tool design + human-only approval API |
| Session-bound RBAC (`ContextVar` / `MCP_SERVER_ROLE`) | **Built** | Tool args cannot spoof `ADMIN` |
| Static parameterized SQL + `SET TRANSACTION READ ONLY` | **Built** | Prevents LLM SQL injection and writes |
| PII masking (UUID, email, `FL...` accounts) | **Built** | Regex-based; cannot reliably catch arbitrary person names in free text |
| Template-only web search + blocked values | **Built** | Disabled by default (`WEB_SEARCH_ENABLED=false`) |
| Untrusted tool output delimiter (`<untrusted_tool_output>`) | **Built** | Helps against prompt injection, not a 100% guarantee on its own |
| Weak-evidence refusal (`confidence: not_found`) | **Built** | Heuristic threshold (`0.42`), needs calibration in Phase 5 Part 4 RAG eval |
| Citation & SQL number-check guardrail on LLM answers | **Planned** | Phase 5 Part 3 |

---

## 9. Evals: Metrics & Real Results

**Agent eval runs stored in Neon (`Built`):**

| Run ID | Dataset | Cases | Accuracy | False Alarms | Missed Fraud | Rate-Limited | Avg Latency | Notes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `p4-real-verify` | small | 4 | 1/4 (25.0%) | — | — | — | 71.7s | Early model/timeout baseline |
| `p4-fix-dev` | `dev` | 6 | 2/6 (33.3%) | — | — | 4 | 24.4s | Gemini `503` + Groq `400` |
| `p4-fix-heldout` | `held_out` | 6 | 4/6 (66.7%) | 2 | — | — | 48.0s | Old loop query caused false alarms |
| `p4-v3-dev` | `dev` | 6 | 5/6 (83.3%) | 0 | 1 | 0 | 44.7s | Missed `FRAUD-TRAVEL-01` |
| `p4-v3-heldout-v2` | `held_out_v2` | 6 | 5/6 (83.3%) | 0 | 1 | 0 | 32.1s | Unseen set; missed `FRAUD-TRAVEL-04` |
| `p4-v4-dev` | `dev` | 6 | **6/6 (100%)** | 0 | 0 | 0 | 50.6s | Added follow-up evidence guard (`$0.00`) |

**Honest limitations on evals:**
- **6 cases is a tiny dev set**, not proof of real-world accuracy.
- A larger 96-case suite (`eval_suite_v2.json`: 51 `dev`, 45 `held_out_frozen`) is prepared on disk but **not yet executed in full** against the free LLM tier.
- **RAG evals (`rag-sec-v1-all`, 48 questions — persisted in PostgreSQL `rag_eval_runs`/`rag_eval_results`):**
  - `vector`: `sec_recall@5=0.8333 (35/42)`, `doc_recall@5=1.0000`, `MRR=0.7389`, `page_hit=0.8000 (32/40)`, `refusal=1.0000 (6/6)`, `leaks=0`.
  - `hybrid` (OR `to_tsquery`): `sec_recall@5=0.8333 (35/42)`, `doc_recall@5=1.0000`, `MRR=0.7440`, `page_hit=0.8000 (32/40)`, `refusal=1.0000 (6/6)`, `leaks=0`.
  - `hybrid_rerank` (local cross-encoder): **`sec_recall@5=0.8571 (36/42)`**, `doc_recall@5=1.0000`, **`MRR=0.8075`**, **`page_hit=0.8750 (35/40)`**, `refusal=1.0000 (6/6)`, `leaks=0`.
- **Agent A/B eval (`eval_suite_v2.json`, same 6 `held_out_frozen` cases, zero tuning, `$0.00`):**
  - **RAG OFF (`p5-ab-no-rag`):** `6/6 (1.0000)`, `false_alarms=0`, `missed_fraud=0`, `avg=59,710ms`, `p95=83,682ms`.
  - **RAG ON (`p5-ab-with-rag`):** `6/6 (1.0000)`, `false_alarms=0`, `missed_fraud=0`, `avg=63,911ms`, `p95=70,935ms`.
- **Policy file storage (migration `0005_policy_file_storage`):** 13 original PDF/MD files (`11,427,822` raw bytes) stored in Neon PostgreSQL (`policy_documents` went from `64 kB` → **`11 MB`**, full DB `27 MB` → **`38 MB`**).
- **Still pending honestly:** full 45-case `held_out_frozen` agent batch run (only 6-case resumable batch run so far to stay inside free-tier limits).

---

## 10. Problems Faced, Fixes & What Is Still Weak

**Problems solved:**
1. **Public admin signup & rate limits (Phase 1):** Locked signup to `CUSTOMER` only and tuned `apiLimiter`.
2. **False alarms from money-loop query (Phase 4):** Tightened `check_laundering_loops` to require closed, forward-in-time, similar-amount loops returning to the target account. False alarms dropped from `2/6` to `0/6`.
3. **Spoofable `caller_role` tool arg (Phase 4):** Removed it completely; moved role enforcement to `ContextVar` / `MCP_SERVER_ROLE`.
4. **Slow 1-row DB inserts & Neon idle-in-tx timeout (Phase 5 Part 2):** Batched `INSERT`s in groups of 32 and committed before CPU-heavy PDF parsing.
5. **Re-parsing 368-page PDF on resume (Phase 5 Part 2):** Added `start_page` resume to `parse_pdf_chunks()` so `find_tables()` only runs on remaining pages while keeping repeated header/footer detection and TOC hierarchy across the full document. Resumed `fatf_india_evaluation_2024.pdf` (1,408 → 1,547 chunks) with **0 duplicates**.

**What is still weak (be honest in interviews!):**
- `plainto_tsquery('english', ...)` uses strict **AND** matching, so multi-word queries often return `fts_score = 0.0` (only 1 of 4 sample queries got an FTS hit). Switching to `websearch_to_tsquery` or weighted OR matching is needed in Part 3.
- `_HEADING_NUM_RE` occasionally captures footnote text (e.g., `1 Inserted vide Notification...`) as a PDF section label.
- First query warms up the ONNX reranker (~39s including download; **2.3–2.9s** afterwards).
- Only 6-case agent evals have run so far; `eval_suite_v2.json` (96 cases) and the 40-question RAG eval are still pending.
- Regex PII masking does not catch person names in unstructured text.

---

## 11. 2-Minute Project Pitch

> "I built **LedgerSentinel**, a banking ledger upgraded into an AI-assisted fraud and AML investigation platform. It started as a MERN app, and I migrated the backend to **FastAPI** and **Neon PostgreSQL with `pgvector`** while keeping the React UI intact.
>
> Rather than dropping a chatbot on top of a database, I focused on **safety and auditability**. The investigator agent never writes SQL and never moves money or freezes accounts. It calls **9 read-only tools across 4 FastMCP servers** discovered at runtime. Permissions are enforced in Python code using session context — never in prompts — and every tool call runs inside a read-only PostgreSQL transaction. Every step is written to an **append-only, hash-chained audit table** whose latest hash is anchored outside the database, so even rewriting the entire DB chain is detectable.
>
> For policy grounding, I built a **hybrid RAG pipeline** over 13 documents — 6 synthetic US policies and 7 official US, India, and FATF PDFs (581 pages, 2,172 chunks, zero duplicates). It combines free local 384-dim ONNX embeddings in `pgvector` with PostgreSQL full-text search, Reciprocal Rank Fusion, and a local cross-encoder reranker — with strict **US vs India jurisdiction isolation** so Indian PMLA rules are never mixed into USD cases.
>
> In real evals on our dev set, tightening the recursive-CTE laundering loop query cut false alarms from 2/6 to 0/6 and reached 6/6 on our small dev set with zero paid API billing. Next steps are wiring citations and SQL number-checks into the agent, running the 40-question RAG eval and 96-case agent suite, and splitting into a multi-agent LangGraph workflow."

---

## 12. One Worked Example (Masked Data)

1. **Trigger:** Admin starts an investigation for `FL******0017` (`c***7@example.com`).
2. **Plan:** Agent checks account summary via `get_account_summary`.
3. **Tool Result (masked):** `status=ACTIVE`, `tx_count=20`, `near_10k_out=3`, `fraud_summary_hits=1`, `spatial_log_hits=1`.
4. **Follow-up:** Because `spatial_log_hits=1`, the agent calls `get_recent_transactions` and `check_laundering_loops` before deciding.
5. **Loop Check:** Returns closed loops (if any) separately from `open_chains_count`.
6. **Audit Write First:** Each step is inserted into `ai_audit_logs` with `prev_hash`, `row_hash`, tool name, masked inputs, duration, and model used (`gemini` or `groq` on fallback), then streamed over WebSocket.
7. **Proposal:** Agent creates a `PENDING` row in `proposed_actions` (`FLAG_FOR_ANALYST_REVIEW`) with evidence chips. **Account is NOT frozen.** A human admin reviews and clicks Approve or Reject.

---

## 13. 30 Interview Questions & Short Answers

1. **Why migrate from Node.js/MySQL to FastAPI/PostgreSQL?** Better Python AI/ML ecosystem, native `pgvector` + `TSVECTOR` hybrid search, recursive CTEs, and advisory locks for hash chains.
2. **Why keep the React frontend unchanged?** Avoid scope creep; isolate backend migration risk and verify API/UX parity cleanly.
3. **Why no LLM-generated SQL?** Eliminates SQL injection, schema leakage, and accidental writes; static parameterized queries are predictable and auditable.
4. **How do you enforce read-only access?** Dedicated `READONLY_DATABASE_URL` plus `SET TRANSACTION READ ONLY` inside every ledger/RAG MCP tool.
5. **Why remove `caller_role` from MCP tool arguments?** An LLM or untrusted client could spoof `ADMIN`; role must come from authenticated session `ContextVar` or server env config (`MCP_SERVER_ROLE`).
6. **How does the agent prevent autonomous side effects?** No tool exists to move money, freeze accounts, or approve loans; the agent only writes `PENDING` rows to `proposed_actions`.
7. **Why append-only hash-chained audit logs?** Tamper evidence — changing any historical row breaks every subsequent SHA-256 hash.
8. **What happens if someone rewrites the whole chain?** Comparing the DB tip against the external file `anchors/audit_tip.json` detects a full-chain rewrite.
9. **Why use a Postgres advisory lock in the audit trigger?** Prevents two concurrent inserts from reading the same `prev_hash` and forking the chain.
10. **Why are `ai_audit_logs` IDs even numbers?** Postgres consumes an identity value before the trigger calls `nextval()` inside the lock; chaining integrity is unaffected.
11. **What is MCP in your project?** Four FastMCP servers exposing 9 read-only tools discovered dynamically at runtime with `list_tools()`.
12. **How did you verify zero-code tool discovery?** Added `ping_policy_index()` to `files_server.py` and confirmed the agent discovers it via `list_tools()` without agent code changes.
13. **How do you prevent SSRF in `api_server.py`?** Enforce `GET` only, `https` only, block localhost/loopback/raw IPs, disable redirects, and require host in `ALLOWED_API_HOSTS`.
14. **How do you protect web search from leaking customer data?** Restrict queries to approved template keys, block emails/`FL...` accounts/known values, and keep it disabled by default.
15. **How do you handle free-tier LLM rate limits?** Gemini primary → Groq fallback with backoff, hard step/call/timeout caps, and incomplete marking on timeout (never inventing a verdict).
16. **How did you fix laundering-ring false alarms?** Tightened the recursive CTE to require closed loops starting/ending at the target account, forward-in-time within `window_hours`, and similar amounts (`>= $500`, within `tolerance_pct`).
17. **What chunk size did you choose and why?** `1200` characters with `150` char overlap — keeps policy paragraphs/tables intact while fitting comfortably in `bge-small-en-v1.5`.
18. **How do you handle repeated headers/footers in long PDFs?** Any short line in the top 2 or bottom 2 lines appearing on `>= 40%` of pages is stripped.
19. **How do you extract tables from PDFs?** PyMuPDF `find_tables()` converts up to 2 tables per page into `[TABLE]` Markdown blocks.
20. **How did you prevent duplicate chunks during re-indexing or resume?** SHA-256 skip for unchanged docs, `dedupe_chunks()` on `(chunk_index, page, content_hash)`, and `start_page` resume checking existing content hashes.
21. **Why 384-dim `BAAI/bge-small-en-v1.5`?** Free, local ONNX, fast on CPU, small storage (`2,172` chunks = `14 MB` in Postgres), and strong retrieval quality.
22. **Why combine vector search with FTS?** Vectors catch paraphrased meaning; FTS catches exact terms like `FIU-IND`, `STR`, or statute numbers.
23. **How does Reciprocal Rank Fusion (RRF) work?** Sums `1 / (60 + rank)` across vector and FTS lists without needing to normalize incompatible raw scores.
24. **Why add a cross-encoder reranker?** Bi-encoders embed query and chunk separately; `ms-marco-MiniLM-L-6-v2` reads `(query, chunk)` together for sharper top-k ordering.
25. **How do you enforce US vs India jurisdiction separation?** SQL filter `c.jurisdiction = ANY(:allowed)` (`US-DEMO/US/INTL` vs `IN/INTL`); `all` returns separate labelled sections.
26. **How do you handle unapproved uploaded documents?** Default `approved = false`; every search query enforces `WHERE d.approved = true`.
27. **Why `pgvector` instead of Chroma?** One ACID database for ledger, approvals, audit logs, and vectors; native hybrid SQL search; simpler backups and security.
28. **What is weak about your current FTS query?** `plainto_tsquery` uses AND matching across all words, causing `fts_score = 0.0` on verbose queries; switching to `websearch_to_tsquery`/OR is planned.
29. **Are your 6/6 dev eval results proof of production accuracy?** No — 6 cases is a tiny dev set. The 96-case `eval_suite_v2.json` and 40-question RAG eval are still pending.
30. **What are you building next?** Phase 5 Part 3–5 (citations + SQL number checks, 40+ question RAG eval, `/admin/rag` UI), then Phase 6 (LangGraph multi-agent split) and Phase 7 (fraud ML model with time split & PR-AUC).
