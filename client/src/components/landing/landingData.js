export const NAV_LINKS = [
  { id: "how", label: "How it works" },
  { id: "ask", label: "Capabilities" },
  { id: "schema", label: "Schema" },
  { id: "concepts", label: "Concepts" },
  { id: "faq", label: "FAQ" },
];

export const SEARCH_INDEX = [
  { label: "How it works — 4 steps", target: "how" },
  { label: "Investigate an account", target: "ask" },
  { label: "Trace a money loop (Recursive CTE)", target: "ask" },
  { label: "Cite AML policy (pgvector + PDF.js)", target: "ask" },
  { label: "Verify hash-chained audit logs", target: "ask" },
  { label: "Schema normalization (UNF to BCNF)", target: "schema" },
  { label: "Who LedgerSentinel is for", target: "audience" },
  { label: "DBMS & AI concepts", target: "concepts" },
  { label: "Frequently asked questions", target: "faq" },
];

export const REAL_TECH_STACK = [
  { name: "React 19", role: "Frontend UI" },
  { name: "Vite 8", role: "Bundler" },
  { name: "FastAPI", role: "Python API" },
  { name: "Neon PostgreSQL", role: "Core Ledger" },
  { name: "pgvector", role: "384-dim HNSW" },
  { name: "SQLAlchemy", role: "Async ORM" },
  { name: "Alembic", role: "Migrations 0001–0005" },
  { name: "FastMCP", role: "4 Servers · 9 Tools" },
  { name: "fastembed", role: "Local ONNX RAG" },
  { name: "PDF.js", role: "On-page Proof" },
];

export const HOW_IT_WORKS = [
  {
    id: "ask",
    step: "01",
    title: "Ask",
    short: "Pick an account or ask a policy question.",
    detail: "Admins start an investigation on any account or query approved US and India AML policies with strict jurisdiction filters.",
    demoLabel: "Prompt",
    demoLines: [
      "Target: FL******0017 (masked before LLM)",
      "Scope: US-DEMO · US · INTL",
      "Limits: 6 steps · 6 tool calls · 90s cap",
    ],
  },
  {
    id: "search",
    step: "02",
    title: "It searches",
    short: "Calls read-only MCP tools & hybrid RAG.",
    detail: "Static parameterized SQL runs inside READ ONLY PostgreSQL transactions. Hybrid search fuses pgvector HNSW cosine with Postgres OR full-text and a local ONNX reranker.",
    demoLabel: "Runtime MCP",
    demoLines: [
      "get_account_summary → tx_count=20, near_10k=3",
      "check_laundering_loops → 0 false-alarm loops",
      "search_policies → 2,172 indexed chunks (0 dups)",
    ],
  },
  {
    id: "explain",
    step: "03",
    title: "It explains",
    short: "Cites PDF pages & checks every number.",
    detail: "Guardrails reject fake citations, block cross-jurisdiction leaks, and verify numeric claims against observed SQL facts. Every step is saved to append-only ai_audit_logs first.",
    demoLabel: "Guardrails",
    demoLines: [
      "Citations verified against retrieved chunks",
      "SQL number check: matches observed ledger facts",
      "Hash chain sealed + external tip anchor",
    ],
  },
  {
    id: "approve",
    step: "04",
    title: "You approve",
    short: "Human-only actions. Never autonomous.",
    detail: "Agents never move money, freeze accounts, or approve loans. They only create a PENDING proposal for a human admin to review.",
    demoLabel: "Human Gate",
    demoLines: [
      "Action: FLAG_FOR_ANALYST_REVIEW",
      "Account status unchanged until human acts",
    ],
  },
];

export const TASK_DEMOS = [
  {
    id: "investigate",
    label: "Investigate an account",
    badge: "Demo · Live Flow",
    prompt: "Check FL******0017 for structuring, rapid transfers, and travel alerts.",
    steps: [
      { tool: "list_tools", note: "Discovered 9 read-only MCP tools", state: "done" },
      { tool: "get_account_summary", note: "tx_count=20 · near_10k_out=3 · spatial_logs=1", state: "done" },
      { tool: "get_recent_transactions", note: "Checked follow-up before verdict", state: "done" },
      { tool: "rag_guardrails", note: "No fake citations · SQL numbers verified", state: "done" },
    ],
    verdict: "PROPOSED: Flag for analyst review (human approval required).",
  },
  {
    id: "loop",
    label: "Trace a money loop",
    badge: "Demo · Recursive CTE",
    prompt: "Find closed, forward-in-time transfer loops within 72h and 25% tolerance.",
    sql: "WITH RECURSIVE trail AS (\n  SELECT sender_id, receiver_id, 1 AS depth,\n         ARRAY[sender_id, receiver_id] AS visited\n  FROM transactions\n  WHERE sender_id = :aid AND amount >= 500\n  UNION ALL ...\n)",
    verdict: "Closed loops separated from normal open chains (0/6 false alarms in dev).",
  },
  {
    id: "policy",
    label: "Cite AML policy",
    badge: "Demo · Hybrid RAG",
    prompt: "What are the structuring indicators in approved US policies?",
    steps: [
      { tool: "pgvector HNSW", note: "Top 15 cosine matches (384-dim bge-small)", state: "done" },
      { tool: "Postgres FTS", note: "Sanitized OR to_tsquery + ts_rank_cd", state: "done" },
      { tool: "RRF + Reranker", note: "k=60 fusion → ms-marco-MiniLM-L-6-v2", state: "done" },
    ],
    verdict: "[Internal Policy: Structuring · STR-1 Definition · p.1 · US-DEMO] — Click opens proof viewer.",
  },
  {
    id: "audit",
    label: "Verify audit chain",
    badge: "Demo · Evidence Vault",
    prompt: "Confirm ai_audit_logs has not been modified or rewritten.",
    steps: [
      { tool: "Append-only trigger", note: "Blocks UPDATE and DELETE in PostgreSQL", state: "done" },
      { tool: "SHA-256 chain check", note: "Recomputes link from previous row hash", state: "done" },
      { tool: "External tip anchor", note: "Compares DB tip with anchors/audit_tip.json", state: "done" },
    ],
    verdict: "Verified: chain intact and matches external tip anchor.",
  },
];

export const NORMAL_FORMS = [
  {
    step: "UNF",
    title: "Unnormalized",
    color: "#E11D48",
    desc: "Everything crammed into one wide table with repeating groups and anomalies.",
    tables: [
      { name: "bank_data_raw", cols: ["email (repeat)", "password_hash", "role", "account_no (repeat)", "balance", "tx_amount (multi)", "tx_type (multi)", "audit_action (multi)"] },
    ],
  },
  {
    step: "1NF",
    title: "Atomic Values",
    color: "#D97706",
    desc: "Repeating groups removed. Core entities separated with primary keys.",
    tables: [
      { name: "users", cols: ["id (PK)", "email", "password_hash", "role"] },
      { name: "accounts", cols: ["id (PK)", "user_id (FK)", "account_no", "balance"] },
      { name: "transactions", cols: ["id (PK)", "sender_id (FK)", "receiver_id (FK)", "amount"] },
    ],
  },
  {
    step: "2NF",
    title: "Full Dependency",
    color: "#0284C7",
    desc: "Single-column UUID/identity PKs eliminate partial dependencies across tables.",
    tables: [
      { name: "users", cols: ["id (PK)", "email", "password_hash", "role"] },
      { name: "accounts", cols: ["id (PK)", "user_id (FK)", "account_no", "balance", "status"] },
      { name: "transactions", cols: ["id (PK)", "sender_id (FK)", "receiver_id (FK)", "amount", "type"] },
      { name: "audit_logs", cols: ["id (PK)", "entity_id", "action", "chain_hash"] },
    ],
  },
  {
    step: "3NF",
    title: "No Transitivity",
    color: "#7C3AED",
    desc: "Every non-key column depends strictly on the primary key — never another non-key.",
    tables: [
      { name: "users", cols: ["id (PK)", "email", "password_hash", "role"] },
      { name: "accounts", cols: ["id (PK)", "user_id (FK)", "account_no", "balance", "status"] },
      { name: "policy_documents", cols: ["id (PK)", "source_id", "jurisdiction", "approved"] },
      { name: "policy_chunks", cols: ["id (PK)", "document_id (FK)", "section", "page", "embedding"] },
    ],
  },
  {
    step: "BCNF",
    title: "Candidate Keys",
    color: "#059669",
    desc: "Every determinant is a candidate key. Built cleanly for PostgreSQL OLTP integrity.",
    tables: [
      { name: "users", cols: ["id (PK)", "email (UNIQUE)", "password_hash", "role"] },
      { name: "accounts", cols: ["id (PK)", "account_no (UNIQUE)", "user_id (FK)", "balance"] },
      { name: "transactions", cols: ["id (PK)", "sender_id (FK)", "receiver_id (FK)", "amount"] },
      { name: "ai_audit_logs", cols: ["id (PK)", "run_id", "seq", "row_hash", "prev_hash"] },
      { name: "policy_chunks", cols: ["id (PK)", "document_id (FK)", "page", "tsv", "embedding"] },
    ],
  },
];

export const AUDIENCES = [
  {
    id: "analysts",
    title: "Fraud Analysts",
    summary: "Review masked evidence, money-loop paths, and cited PDF pages in one queue — approve or reject with a single click.",
    tag: "Human-in-the-loop",
  },
  {
    id: "compliance",
    title: "Compliance Teams",
    summary: "Keep US (FFIEC, FinCEN) and India (RBI, FIU-IND) policies strictly separated with zero silent threshold mixing.",
    tag: "Jurisdiction Safe",
  },
  {
    id: "students",
    title: "DBMS Learners",
    summary: "Explore real PostgreSQL locking, recursive CTEs, advisory-locked hash chains, and UNF-to-BCNF normalization.",
    tag: "PostgreSQL First",
  },
  {
    id: "engineers",
    title: "AI Engineers",
    summary: "Inspect runtime MCP tool discovery, Gemini → Groq fallback, local ONNX embeddings, and honest held-out eval scores.",
    tag: "Zero Billing",
  },
];

export const CONCEPTS = [
  { title: "SELECT FOR UPDATE", tag: "Concurrency", desc: "Row-level locks prevent double-spend races on concurrent transfers and loan approvals." },
  { title: "Advisory-Locked Hash Chain", tag: "Audit", desc: "pg_advisory_xact_lock serializes SHA-256 links so concurrent writes cannot fork history." },
  { title: "External Tip Anchor", tag: "Tamper Proof", desc: "Latest audit hash is saved outside PostgreSQL to detect full-chain rewrites." },
  { title: "Recursive CTE Loops", tag: "AML Graph", desc: "Finds closed, forward-in-time transfer loops within 72h and 25% amount tolerance." },
  { title: "pgvector HNSW Index", tag: "Vector Search", desc: "384-dim local ONNX embeddings stored alongside ledger tables in one ACID database." },
  { title: "Reciprocal Rank Fusion", tag: "Hybrid RAG", desc: "Combines cosine similarity and OR full-text rank without fragile score scaling." },
  { title: "FastMCP Tool Discovery", tag: "Agent Safety", desc: "9 read-only tools across 4 servers discovered via list_tools(); roles bound in code." },
  { title: "Strict Jurisdiction Filter", tag: "Compliance", desc: "SQL enforces US-DEMO/US/INTL vs IN/INTL separation and approved-only document search." },
];

export const FAQS = [
  {
    q: "Can the AI agent move money, freeze accounts, or approve loans?",
    a: "No. No MCP tool exists for writes or money movement. The agent only creates a PENDING proposal for a human admin to approve or reject.",
  },
  {
    q: "Does the agent generate raw SQL?",
    a: "Never. Every ledger and policy query uses static parameterized SQL inside SET TRANSACTION READ ONLY.",
  },
  {
    q: "Does it mix Indian and US AML regulations?",
    a: "No. Queries default to US-DEMO/US/INTL. India sources (RBI, FIU-IND, FATF India) are only searched when explicitly selected, and All mode displays separate labelled sections.",
  },
  {
    q: "Are the evaluation scores real?",
    a: "Yes. Strict section-level recall@5 on our 48-question RAG eval is 36/42 (85.7%) with hybrid+rerank, 6/6 unanswerable refusals, and 0 cross-jurisdiction leaks. Our 81 backend pytest tests pass on PostgreSQL.",
  },
  {
    q: "Does this require paid LLM or embedding APIs?",
    a: "No. Agent calls use Gemini with Groq free-tier fallback, and RAG embeddings/reranking run locally via ONNX (fastembed).",
  },
];
