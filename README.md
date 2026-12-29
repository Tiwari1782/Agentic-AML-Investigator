# LedgerSentinel (Fortress Ledger)

Banking ledger and AI-assisted fraud & AML investigator built with **React 19 + Vite 8**, **FastAPI**, and **Neon PostgreSQL (`pgvector`)**.

> The legacy Node.js/Express/MySQL backend (`server/`) has been retired and archived at local git tag `node-mysql-version`.

## Tech Stack
| Layer | Technologies |
|---|---|
| **Frontend (`client/`)** | React 19.2.4, Vite 8.0.1, React Router 7, Tailwind CSS 3.4, Axios, Recharts, Framer Motion, `react-force-graph-2d`, `jspdf`, `pdfjs-dist` (`6.5.438`), native WebSockets |
| **Backend (`backend/`)** | Python 3.11+, FastAPI, SQLAlchemy (async), Alembic, `pydantic-settings`, `slowapi`, `bcrypt`, `PyJWT`, native WebSockets |
| **Database** | Neon PostgreSQL with `pgcrypto` and `pgvector` (HNSW + `TSVECTOR` GIN indexes, append-only hash-chained audit logs) |
| **AI & RAG** | 4 FastMCP servers (9 read-only tools), Gemini → Groq free-tier fallback, `fastembed` (`BAAI/bge-small-en-v1.5` + `Xenova/ms-marco-MiniLM-L-6-v2`), `pymupdf` |

## Project Structure
```text
DBMS - Fortress Ledger/
├── client/                  # React 19 + Vite frontend (incl. /admin/ai & /admin/rag)
│   └── src/
│       ├── api/axios.js     # Axios client (withCredentials: true)
│       ├── components/      # admin/, dashboard/, ai/, rag/, ui/
│       ├── context/         # AuthContext, SocketContext, ThemeContext
│       └── pages/           # Landing, Login, Register, Dashboard, Profile, Admin, AICommandCenter, PolicyKnowledgeCenter
├── backend/                 # FastAPI + SQLAlchemy + Alembic + FastMCP + RAG
│   ├── alembic/             # Migrations 0001–0005
│   ├── app/                 # api/v1, core, mcp, models, schemas, services, workers
│   ├── data/policies/       # internal/ (US-DEMO MD) + external/ (gitignored PDFs)
│   ├── scripts/             # seed, run_evals, run_rag_evals, verify_and_index_policies, store_policy_files
│   └── tests/               # pytest suite (uses separate TEST_DATABASE_URL)
├── evals/                   # Synthetic eval datasets & resumable checkpoints
├── docs/                    # PROBLEM, DESIGN, ROADMAP, SKILL, SECURITY, EVALS, PROGRESS, INTERVIEW_GUIDE
└── AGENTS.md                # Engineering & safety rules
```

## Setup & Run
See [docs/SKILL.md](docs/SKILL.md) for environment setup (`backend/.env`), migrations, running FastAPI + React, and running tests.

See [docs/INTERVIEW_GUIDE.md](docs/INTERVIEW_GUIDE.md) for architecture, MCP tools, RAG pipeline, real eval results, and database sizes.

## License
MIT
