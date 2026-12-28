import { useState } from "react";
import {
  CheckCircle2,
  GitMerge,
  Layers,
  Loader2,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import api from "../../api/axios";

const STATIONS = [
  { key: "query_check", label: "Query Check", Icon: ShieldCheck, desc: "PII masking, injection block & allowed jurisdictions" },
  { key: "search", label: "Search", Icon: Search, desc: "pgvector HNSW cosine + Postgres OR full-text" },
  { key: "fusion", label: "Fusion", Icon: GitMerge, desc: "Reciprocal Rank Fusion (k=60)" },
  { key: "rerank", label: "Rerank", Icon: Layers, desc: "Local ONNX cross-encoder reranker" },
  { key: "guardrails", label: "Guardrails", Icon: ShieldCheck, desc: "Weak-evidence refusal & jurisdiction isolation" },
  { key: "answer", label: "Answer", Icon: Sparkles, desc: "Cited passages with 1-indexed PDF viewer pages" },
];

function statusColors(state) {
  if (state === "running") return "border-amber-500/70 bg-amber-500/10 text-amber-600 dark:text-amber-300";
  if (state === "done") return "border-emerald-500/70 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  if (state === "failed") return "border-rose-500/70 bg-rose-500/10 text-rose-600 dark:text-rose-400";
  return "border-[var(--border-default)] bg-[var(--bg-base)] text-[var(--text-secondary)]";
}

function buildStationMap(result, running, failedMsg) {
  if (failedMsg) {
    return {
      query_check: { state: "failed", ms: 0, detail: { error: failedMsg } },
      search: { state: "waiting", ms: 0 },
      fusion: { state: "waiting", ms: 0 },
      rerank: { state: "waiting", ms: 0 },
      guardrails: { state: "waiting", ms: 0 },
      answer: { state: "waiting", ms: 0 },
    };
  }
  if (running) {
    return {
      query_check: { state: "running", ms: 0 },
      search: { state: "running", ms: 0 },
      fusion: { state: "waiting", ms: 0 },
      rerank: { state: "waiting", ms: 0 },
      guardrails: { state: "waiting", ms: 0 },
      answer: { state: "waiting", ms: 0 },
    };
  }
  if (!result) {
    return Object.fromEntries(STATIONS.map((s) => [s.key, { state: "waiting", ms: 0 }]));
  }
  const activePayload = result.separate_sections ? result.us : result;
  const stages = activePayload?.stages || [];
  const byStage = Object.fromEntries(stages.map((s) => [s.stage, s]));
  return {
    query_check: {
      state: byStage.query_check ? "done" : "waiting",
      ms: byStage.query_check?.duration_ms || 0,
      detail: byStage.query_check || { allowed: activePayload?.allowed_jurisdictions },
    },
    search: {
      state: byStage.search ? "done" : "waiting",
      ms: byStage.search?.duration_ms || 0,
      detail: byStage.search || {},
    },
    fusion: {
      state: byStage.fusion ? "done" : "waiting",
      ms: byStage.fusion?.duration_ms || 0,
      detail: byStage.fusion || {},
    },
    rerank: {
      state: byStage.rerank ? "done" : "waiting",
      ms: byStage.rerank?.duration_ms || 0,
      detail: byStage.rerank || {},
    },
    guardrails: {
      state: activePayload?.confidence === "not_found" ? "failed" : "done",
      ms: 0,
      detail: {
        confidence: activePayload?.confidence,
        allowed_jurisdictions: activePayload?.allowed_jurisdictions,
        reranked: activePayload?.reranked,
      },
    },
    answer: {
      state: (activePayload?.results || []).length > 0 ? "done" : "failed",
      ms: activePayload?.duration_ms || 0,
      detail: {
        chunks_returned: (activePayload?.results || []).length,
        total_duration_ms: activePayload?.duration_ms || 0,
      },
    },
  };
}

export default function RagPipelineTab({ lastResult, onResult }) {
  const [query, setQuery] = useState(lastResult?.query || "cash transaction structuring below $10,000 red flags");
  const [scope, setScope] = useState(lastResult?.jurisdiction_scope || "us");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState("search");

  const stationMap = buildStationMap(lastResult, running, error);
  const activePayload = lastResult?.separate_sections ? lastResult.us : lastResult;
  const chunks = activePayload?.results || [];

  const runTrace = async (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    setRunning(true);
    setError("");
    try {
      const res = await api.post("/admin/rag/search", {
        query: query.trim(),
        jurisdiction_scope: scope,
        mode: "hybrid_rerank",
        top_k: 5,
      });
      onResult?.(res.data);
    } catch (err) {
      setError(err.response?.data?.detail || "Pipeline trace failed.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={runTrace}
        className="rounded-3xl border p-4 sm:p-5 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center shadow-sm"
        style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
      >
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Enter a query to trace real RAG stages…"
          className="flex-1 px-4 py-2.5 rounded-2xl border text-sm outline-none focus:ring-2 focus:ring-emerald-500/40"
          style={{ background: "var(--bg-base)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
        />
        <div className="flex items-center gap-2">
          {["us", "in", "all"].map((sc) => (
            <button
              key={sc}
              type="button"
              onClick={() => setScope(sc)}
              className="px-3 py-2 rounded-xl border text-xs font-bold uppercase active:scale-95"
              style={
                scope === sc
                  ? { background: "var(--brand-primary)", color: "#fff", borderColor: "var(--brand-primary)" }
                  : { background: "var(--bg-base)", color: "var(--text-primary)", borderColor: "var(--border-default)" }
              }
            >
              {sc === "in" ? "India" : sc}
            </button>
          ))}
          <button
            type="submit"
            disabled={running}
            className="px-4 py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wider text-white flex items-center gap-1.5 shadow-md hover:opacity-90 active:scale-95 disabled:opacity-50 whitespace-nowrap"
            style={{ background: "var(--brand-primary)" }}
          >
            {running ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
            {running ? "Tracing…" : "Run Trace"}
          </button>
        </div>
      </form>

      {/* Connected stations */}
      <div
        className="rounded-3xl border p-5 sm:p-6 shadow-sm"
        style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
            Real Retrieval Pipeline ({lastResult ? `${activePayload?.duration_ms || 0}ms total` : "Waiting for query"})
          </p>
          <div className="flex items-center gap-3 text-[10px] font-bold uppercase" style={{ color: "var(--text-secondary)" }}>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-slate-400" /> Waiting</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" /> Running</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Done</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500" /> Failed / Refused</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          {STATIONS.map((st, idx) => {
            const info = stationMap[st.key] || { state: "waiting", ms: 0 };
            const isSel = selected === st.key;
            const StatusIcon =
              info.state === "running" ? Loader2 : info.state === "done" ? CheckCircle2 : info.state === "failed" ? XCircle : st.Icon;
            return (
              <button
                key={st.key}
                type="button"
                onClick={() => setSelected(st.key)}
                className={`relative text-left p-4 rounded-2xl border transition-all duration-300 ease-in-out active:scale-95 ${statusColors(info.state)} ${
                  isSel ? "ring-2 ring-emerald-500/40 shadow-md" : "hover:opacity-90"
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-mono font-bold opacity-75">0{idx + 1}</span>
                  <StatusIcon size={16} className={info.state === "running" ? "animate-spin motion-reduce:animate-none" : ""} />
                </div>
                <div className="text-xs font-extrabold">{st.label}</div>
                <div className="text-[10px] font-mono mt-1 opacity-80">
                  {info.state === "waiting" ? "Idle" : `${info.ms}ms`}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected station details + retrieved chunks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div
          className="lg:col-span-5 rounded-3xl border p-5 space-y-3"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
            Station Details
          </div>
          {(() => {
            const st = STATIONS.find((s) => s.key === selected) || STATIONS[0];
            const info = stationMap[st.key] || { state: "waiting", ms: 0 };
            return (
              <>
                <h3 className="text-base font-extrabold" style={{ color: "var(--text-primary)" }}>
                  {st.label}
                </h3>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  {st.desc}
                </p>
                <pre
                  className="p-3 rounded-2xl border text-xs font-mono overflow-auto max-h-60"
                  style={{ background: "var(--bg-base)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                >
                  {JSON.stringify({ state: info.state, duration_ms: info.ms, ...(info.detail || {}) }, null, 2)}
                </pre>
              </>
            );
          })()}
        </div>

        <div
          className="lg:col-span-7 rounded-3xl border p-5 space-y-3"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
            Retrieved Chunks & Real Scores ({chunks.length})
          </div>
          {chunks.length === 0 ? (
            <p className="text-xs py-6 text-center" style={{ color: "var(--text-secondary)" }}>
              Run a query on Ask or above to inspect live vector, FTS, RRF, and reranker scores.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-auto pr-1">
              {chunks.map((c, i) => (
                <div
                  key={`${c.source_id}:${c.chunk_id}`}
                  className="p-3 rounded-2xl border space-y-1"
                  style={{ background: "var(--bg-base)", borderColor: "var(--border-default)" }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold truncate" style={{ color: "var(--text-primary)" }}>
                      #{i + 1} · {c.title} (p.{c.page})
                    </span>
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      {c.jurisdiction}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-3 text-[10px] font-mono" style={{ color: "var(--text-secondary)" }}>
                    <span>vec={Number(c.vector_score || 0).toFixed(4)}</span>
                    <span>fts={Number(c.fts_score || 0).toFixed(4)}</span>
                    <span>rrf={Number(c.rrf_score || 0).toFixed(5)}</span>
                    <span>rr={c.rerank_score !== null && c.rerank_score !== undefined ? Number(c.rerank_score).toFixed(4) : "n/a"}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
