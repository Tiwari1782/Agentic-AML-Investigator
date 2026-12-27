import { useState } from "react";
import { AlertCircle, AlertTriangle, FileSearch, Loader2, Search, ShieldCheck } from "lucide-react";
import api from "../../api/axios";
import RagProofViewer from "./RagProofViewer";

const SCOPES = [
  { id: "us", label: "US" },
  { id: "in", label: "India" },
  { id: "all", label: "All" },
];

const EXAMPLES = [
  { label: "US structuring rules", q: "What is the demo threshold for structuring under internal policy?", scope: "us" },
  { label: "FinCEN money mules", q: "How do Chinese money laundering networks use students, housewives, or retirees as money mules?", scope: "us" },
  { label: "India RBI Debit Hold", q: "How does the RBI KYC Directions define Debit Hold and FATCA?", scope: "in" },
  { label: "FIU-IND STR trends", q: "What emerging trends in STRs are reported in Chapter 8 of the FIU-IND STR trend analysis report?", scope: "in" },
];

function jurClass(jur) {
  if (jur === "IN") return "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30";
  if (jur === "US" || jur === "US-DEMO") return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30";
  return "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30";
}

function ResultSection({ heading, payload, selectedKey, onSelect }) {
  const results = payload?.results || [];
  if (payload?.confidence === "not_found" || results.length === 0) {
    return (
      <div
        className="rounded-3xl border p-6 space-y-2"
        style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
      >
        {heading && (
          <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
            {heading}
          </div>
        )}
        <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-sm">
          <AlertTriangle size={16} /> Not found in approved {heading || "policy"} documents
        </div>
        <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
          Evidence was too weak to answer reliably. Try a more specific AML term or switch jurisdiction.
        </p>
      </div>
    );
  }

  return (
    <div
      className="rounded-3xl border p-5 sm:p-6 space-y-4 shadow-sm"
      style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck size={16} style={{ color: "var(--brand-primary)" }} />
          <span className="text-xs font-extrabold uppercase tracking-wider" style={{ color: "var(--text-primary)" }}>
            {heading || "Cited Policy Evidence"}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
          <span
            className={`px-2 py-0.5 rounded-md border ${
              payload.confidence === "high"
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
            }`}
          >
            Confidence: {payload.confidence}
          </span>
          <span className="font-mono" style={{ color: "var(--text-secondary)" }}>
            {payload.duration_ms}ms
          </span>
        </div>
      </div>

      {/* Numbered proof chips row */}
      <div className="flex flex-wrap gap-2">
        {results.map((r, i) => {
          const key = `${r.source_id}:${r.page}:${r.chunk_id}`;
          const active = selectedKey === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelect(r)}
              className={`px-2.5 py-1 rounded-xl border text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 ${
                active ? "shadow-md ring-2 ring-emerald-500/40" : "hover:border-emerald-500/50"
              }`}
              style={
                active
                  ? { background: "var(--brand-primary)", color: "#ffffff", borderColor: "var(--brand-primary)" }
                  : { background: "var(--bg-base)", color: "var(--text-primary)", borderColor: "var(--border-default)" }
              }
            >
              <span className="font-mono">[{i + 1}]</span>
              <span className="truncate max-w-[160px]">{r.title}</span>
              <span className="font-mono opacity-80">p.{r.page}</span>
            </button>
          );
        })}
      </div>

      {/* Clickable answer points */}
      <div className="space-y-2.5">
        {results.map((r, i) => {
          const key = `${r.source_id}:${r.page}:${r.chunk_id}`;
          const active = selectedKey === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelect(r)}
              className={`w-full text-left rounded-2xl border p-4 transition-all active:scale-[0.995] ${
                active
                  ? "border-emerald-500/70 shadow-md"
                  : "hover:border-emerald-500/40"
              }`}
              style={{ background: "var(--bg-base)", borderColor: active ? "var(--brand-primary)" : "var(--border-default)" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-6 h-6 rounded-lg font-mono text-xs font-extrabold flex items-center justify-center shrink-0"
                    style={{ background: "var(--brand-primary)", color: "#ffffff" }}
                  >
                    {i + 1}
                  </span>
                  <span className="text-xs font-extrabold truncate" style={{ color: "var(--text-primary)" }}>
                    {r.title}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${jurClass(r.jurisdiction)}`}>
                    {r.jurisdiction}
                  </span>
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border" style={{ borderColor: "var(--border-default)", color: "var(--text-secondary)" }}>
                    p.{r.page}
                  </span>
                </div>
              </div>
              <p className="text-[11px] font-semibold mb-1 truncate" style={{ color: "var(--text-secondary)" }}>
                {r.section}
              </p>
              <p className="text-xs leading-relaxed line-clamp-3" style={{ color: "var(--text-primary)" }}>
                {r.content}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function RagAskTab({ onResult }) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("us");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [response, setResponse] = useState(null);
  const [selected, setSelected] = useState(null);

  const selectedKey = selected ? `${selected.source_id}:${selected.page}:${selected.chunk_id}` : "";

  const runSearch = async (overrideQ, overrideScope) => {
    const q = (overrideQ ?? query).trim();
    const s = overrideScope ?? scope;
    if (!q) return;
    setLoading(true);
    setError("");
    setSelected(null);
    try {
      const res = await api.post("/admin/rag/search", {
        query: q,
        jurisdiction_scope: s,
        mode: "hybrid_rerank",
        top_k: 5,
      });
      setResponse(res.data);
      onResult?.(res.data);
      const first = res.data?.separate_sections
        ? res.data?.us?.results?.[0] || res.data?.in?.results?.[0]
        : res.data?.results?.[0];
      if (first) setSelected(first);
    } catch (err) {
      setError(err.response?.data?.detail || "Policy search failed.");
      setResponse(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left column: Search + Cited Answer */}
      <div className="lg:col-span-6 space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch();
          }}
          className="rounded-3xl border p-5 space-y-4 shadow-sm"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
        >
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: "var(--text-secondary)" }}
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask a grounded AML policy question…"
                className="w-full pl-10 pr-4 py-3 rounded-2xl border text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500/40"
                style={{
                  background: "var(--bg-base)",
                  borderColor: "var(--border-default)",
                  color: "var(--text-primary)",
                }}
              />
            </div>
            <button
              type="submit"
              disabled={loading || !query.trim()}
              className="px-5 py-3 rounded-2xl text-xs font-extrabold uppercase tracking-wider text-white shadow-md hover:opacity-90 active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2 shrink-0"
              style={{ background: "var(--brand-primary)" }}
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
              {loading ? "Searching…" : "Search"}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5" role="group" aria-label="Jurisdiction filter">
              <span className="text-[10px] font-bold uppercase tracking-wider mr-1" style={{ color: "var(--text-secondary)" }}>
                Jurisdiction:
              </span>
              {SCOPES.map((sc) => {
                const active = scope === sc.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setScope(sc.id)}
                    className="px-3 py-1.5 rounded-xl border text-xs font-bold transition-all active:scale-95"
                    style={
                      active
                        ? { background: "var(--brand-primary)", color: "#ffffff", borderColor: "var(--brand-primary)" }
                        : { background: "var(--bg-base)", color: "var(--text-primary)", borderColor: "var(--border-default)" }
                    }
                  >
                    {sc.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-1">
            {EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => {
                  setQuery(ex.q);
                  setScope(ex.scope);
                  runSearch(ex.q, ex.scope);
                }}
                className="text-[11px] font-semibold px-2.5 py-1 rounded-xl border hover:border-emerald-500/50 transition-colors"
                style={{ background: "var(--bg-base)", borderColor: "var(--border-default)", color: "var(--text-secondary)" }}
              >
                {ex.label}
              </button>
            ))}
          </div>
        </form>

        {error && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-600 dark:text-rose-400 flex items-start gap-2">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {loading && (
          <div
            className="rounded-3xl border p-10 flex flex-col items-center justify-center gap-3 text-sm"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-default)", color: "var(--text-secondary)" }}
          >
            <Loader2 size={24} className="animate-spin" style={{ color: "var(--brand-primary)" }} />
            Searching approved policies & reranking passages…
          </div>
        )}

        {!loading && !response && !error && (
          <div
            className="rounded-3xl border p-10 flex flex-col items-center justify-center text-center gap-2"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
          >
            <FileSearch size={28} style={{ color: "var(--brand-primary)" }} />
            <p className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>
              Ask a question or pick an example above
            </p>
            <p className="text-xs max-w-sm" style={{ color: "var(--text-secondary)" }}>
              Every answer stays strictly inside your selected jurisdiction (US or India) and opens the exact PDF page highlighted via PDF.js.
            </p>
          </div>
        )}

        {!loading && response && !response.separate_sections && (
          <ResultSection
            heading={`${scope === "in" ? "India" : "US & International"} Policy Evidence`}
            payload={response}
            selectedKey={selectedKey}
            onSelect={setSelected}
          />
        )}

        {!loading && response && response.separate_sections && (
          <div className="space-y-4">
            <ResultSection
              heading="United States & International (US-DEMO · US · INTL)"
              payload={response.us}
              selectedKey={selectedKey}
              onSelect={setSelected}
            />
            <ResultSection
              heading="India (IN · INTL)"
              payload={response.in}
              selectedKey={selectedKey}
              onSelect={setSelected}
            />
          </div>
        )}
      </div>

      {/* Right column: Sticky PDF.js / Markdown Proof Viewer (Desktop) */}
      <div className="hidden lg:block lg:col-span-6">
        <RagProofViewer citation={selected} onClose={() => setSelected(null)} />
      </div>

      {/* Mobile full-screen viewer overlay */}
      {selected && (
        <RagProofViewer citation={selected} onClose={() => setSelected(null)} isMobileModal />
      )}
    </div>
  );
}
