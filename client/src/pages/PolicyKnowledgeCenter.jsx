import { useEffect, useState } from "react";
import { BookOpen, Database } from "lucide-react";
import api from "../api/axios";
import Navbar from "../components/ui/Navbar";
import RagAskTab from "../components/rag/RagAskTab";
import RagPipelineTab from "../components/rag/RagPipelineTab";
import RagLibraryTab from "../components/rag/RagLibraryTab";

const TABS = ["Ask", "Pipeline", "Library", "Evals"];

function formatMb(bytes) {
  if (!bytes) return "0 MB";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function PolicyKnowledgeCenter() {
  const [tab, setTab] = useState("Ask");
  const [meta, setMeta] = useState({ count: 0, total_storage_bytes: 0 });
  const [lastSearch, setLastSearch] = useState(null);

  useEffect(() => {
    api
      .get("/admin/rag/documents")
      .then((res) =>
        setMeta({
          count: res.data?.count || 0,
          total_storage_bytes: res.data?.total_storage_bytes || 0,
        })
      )
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen flex flex-col pt-20 overflow-x-hidden" style={{ background: "var(--bg-base)" }}>
      <Navbar />

      <div className="flex-1 w-full max-w-none px-4 sm:px-6 lg:px-12 py-8 sm:py-10 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold flex items-center gap-3" style={{ color: "var(--text-primary)" }}>
              <BookOpen style={{ color: "var(--brand-primary)" }} /> Policy Knowledge Center
            </h1>
            <p className="text-sm mt-2 font-medium" style={{ color: "var(--text-secondary)" }}>
              Grounded AML policy search with jurisdiction isolation and clickable PDF.js proof.
            </p>
          </div>
          <div
            className="flex items-center gap-2 px-3.5 py-2 rounded-full border text-xs font-bold self-start lg:self-auto"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
          >
            <Database size={14} style={{ color: "var(--brand-primary)" }} />
            <span>
              Storage: <span className="font-mono">{formatMb(meta.total_storage_bytes)}</span> · {meta.count} docs
            </span>
          </div>
        </div>

        <nav
          className="sticky top-20 z-30 p-1.5 rounded-2xl border flex gap-1.5 overflow-x-auto backdrop-blur-md"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
          role="tablist"
          aria-label="Policy Knowledge Center tabs"
        >
          {TABS.map((t) => {
            const active = tab === t;
            return (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t)}
                className="flex-1 py-2.5 px-4 text-xs font-bold uppercase tracking-wider rounded-xl whitespace-nowrap active:scale-95 outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 transition-all"
                style={
                  active
                    ? { background: "var(--brand-primary)", color: "#ffffff" }
                    : { color: "var(--text-secondary)" }
                }
              >
                {t}
              </button>
            );
          })}
        </nav>

        {tab === "Ask" ? (
          <RagAskTab onResult={setLastSearch} />
        ) : tab === "Pipeline" ? (
          <RagPipelineTab lastResult={lastSearch} onResult={setLastSearch} />
        ) : tab === "Library" ? (
          <RagLibraryTab onMetaChange={setMeta} />
        ) : (
          <div
            className="rounded-3xl border p-10 text-center space-y-2"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
          >
            <p className="text-sm font-extrabold" style={{ color: "var(--text-primary)" }}>
              Evals tab — Building next
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
