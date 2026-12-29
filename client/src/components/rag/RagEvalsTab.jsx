import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Loader2,
} from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import api from "../../api/axios";

function pct(val) {
  if (val === null || val === undefined) return "Not measured";
  return `${(Number(val) * 100).toFixed(1)}%`;
}

export default function RagEvalsTab() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedRunId, setSelectedRunId] = useState("");

  const load = useCallback(async (runId = "") => {
    setLoading(true);
    setError("");
    try {
      const url = runId ? `/admin/rag/evals?run_id=${encodeURIComponent(runId)}` : "/admin/rag/evals";
      const res = await api.get(url);
      setData(res.data);
      if (res.data?.selected_run?.id) setSelectedRunId(res.data.selected_run.id);
    } catch (err) {
      setError(err.response?.data?.detail || "Could not load RAG evaluations.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-sm" style={{ color: "var(--text-secondary)" }}>
        <Loader2 size={20} className="animate-spin" style={{ color: "var(--brand-primary)" }} /> Loading stored RAG evaluations…
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
        <AlertCircle size={16} /> {error}
      </div>
    );
  }

  const runs = data?.runs || [];
  const sel = data?.selected_run;

  if (!sel || runs.length === 0) {
    return (
      <div
        className="rounded-3xl border p-10 text-center space-y-2"
        style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
      >
        <BarChart3 size={28} className="mx-auto" style={{ color: "var(--brand-primary)" }} />
        <p className="text-sm font-extrabold" style={{ color: "var(--text-primary)" }}>
          Not measured yet
        </p>
        <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
          Run `python -m scripts.run_rag_evals --split all --persist` from `backend/` to store real RAG eval metrics here.
        </p>
      </div>
    );
  }

  const chartData = [...runs]
    .reverse()
    .map((r) => ({
      label: r.mode,
      version: r.version,
      section_recall: r.recall_at_5 !== null ? Number((r.recall_at_5 * 100).toFixed(1)) : null,
      mrr: r.mrr !== null ? Number((r.mrr * 100).toFixed(1)) : null,
      page_hit: r.citation_accuracy !== null ? Number((r.citation_accuracy * 100).toFixed(1)) : null,
    }));

  const failed = data?.failed_questions || [];

  return (
    <div className="space-y-5">
      {/* Headline scorecard */}
      <div
        className="rounded-3xl border p-6 shadow-sm space-y-4"
        style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
              Latest Stored RAG Evaluation ({sel.mode} · {sel.version})
            </p>
            <h2 className="text-2xl font-extrabold" style={{ color: "var(--text-primary)" }}>
              Right section found for{" "}
              <span style={{ color: "var(--brand-primary)" }}>
                {data.answerable_hits} of {data.answerable_total}
              </span>{" "}
              questions
            </h2>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Embedding: <span className="font-mono">{sel.embedding_model}</span>
              {sel.reranker_model ? <> · Reranker: <span className="font-mono">{sel.reranker_model}</span></> : ""} ·{" "}
              {sel.created_at ? new Date(sel.created_at).toLocaleString() : ""}
            </p>
          </div>

          <select
            value={selectedRunId}
            onChange={(e) => load(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl border text-xs font-bold outline-none focus:ring-2 focus:ring-emerald-500/40"
            style={{ background: "var(--bg-base)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
          >
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                {r.mode} · {r.version} ({r.question_count} Qs)
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: "Section Recall@5", val: pct(sel.recall_at_5), sub: `${data.answerable_hits} / ${data.answerable_total}` },
            { label: "MRR", val: sel.mrr !== null ? Number(sel.mrr).toFixed(4) : "Not measured", sub: "First strict match" },
            { label: "PDF Page Hit", val: pct(sel.citation_accuracy), sub: "1-indexed viewer page" },
            { label: "Refusals", val: pct(sel.refusal_rate), sub: `${data.unanswerable_ok} / ${data.unanswerable_total} unanswerable` },
          ].map((k) => (
            <div
              key={k.label}
              className="rounded-2xl border p-4"
              style={{ background: "var(--bg-base)", borderColor: "var(--border-default)" }}
            >
              <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
                {k.label}
              </p>
              <p className="text-xl font-extrabold font-mono mt-1" style={{ color: "var(--text-primary)" }}>
                {k.val}
              </p>
              <p className="text-[11px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                {k.sub}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Mode comparison chart */}
      <div
        className="rounded-3xl border p-5 sm:p-6 shadow-sm space-y-3"
        style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
      >
        <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
          Vector vs Hybrid vs Hybrid + Rerank (Stored Runs)
        </p>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} unit="%" />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="section_recall" name="Section Recall@5 (%)" stroke="#059669" strokeWidth={2.5} dot={{ r: 4 }} />
              <Line type="monotone" dataKey="mrr" name="MRR (%)" stroke="#0284c7" strokeWidth={2.5} strokeDasharray="5 3" dot={{ r: 4 }} />
              <Line type="monotone" dataKey="page_hit" name="PDF Page Hit (%)" stroke="#d97706" strokeWidth={2.5} dot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Per-jurisdiction recall & Failed questions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div
          className="lg:col-span-4 rounded-3xl border p-5 space-y-3"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
        >
          <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
            Recall by Jurisdiction
          </p>
          {(data.per_scope || []).map((s) => (
            <div key={s.scope} className="space-y-1">
              <div className="flex justify-between text-xs font-bold" style={{ color: "var(--text-primary)" }}>
                <span>{s.scope}</span>
                <span className="font-mono">
                  {s.hits}/{s.total} ({(s.recall * 100).toFixed(0)}%)
                </span>
              </div>
              <div className="h-2 rounded-full overflow-hidden" style={{ background: "var(--bg-base)" }}>
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${s.recall * 100}%`, background: "var(--brand-primary)" }}
                />
              </div>
            </div>
          ))}
        </div>

        <div
          className="lg:col-span-8 rounded-3xl border p-5 space-y-3"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
        >
          <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
            Failed / Partial Questions ({failed.length})
          </p>
          {failed.length === 0 ? (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold py-4">
              Zero failures on this run.
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-auto pr-1">
              {failed.map((f) => (
                <div
                  key={f.question_id}
                  className="p-3 rounded-2xl border space-y-1"
                  style={{ background: "var(--bg-base)", borderColor: "var(--border-default)" }}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                      <AlertTriangle size={13} /> {f.question_id} ({f.jurisdiction})
                    </span>
                    <span className="text-[10px] font-mono" style={{ color: "var(--text-secondary)" }}>
                      sec={f.hit_section ? "hit" : "miss"} · page={f.page_ok ? "hit" : "miss"}
                    </span>
                  </div>
                  <div className="text-[11px] space-y-0.5" style={{ color: "var(--text-secondary)" }}>
                    {(f.retrieved || []).map((r, i) => (
                      <div key={i} className="truncate font-mono">
                        #{i + 1} {r.source_id} · p.{r.page} · {r.section}
                      </div>
                    ))}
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
