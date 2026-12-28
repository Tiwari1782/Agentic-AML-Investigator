import { BookOpen, ExternalLink, FileText, X } from "lucide-react";
import RagPdfCanvas from "./RagPdfCanvas";
import RagMarkdownViewer from "./RagMarkdownViewer";

function jurStyle(jur) {
  if (jur === "IN") return "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30";
  if (jur === "US" || jur === "US-DEMO") return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30";
  return "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30";
}

export default function RagProofViewer({ citation, onClose, isMobileModal = false }) {
  if (!citation) {
    return (
      <div
        className="rounded-3xl border p-8 flex flex-col items-center justify-center text-center gap-3 min-h-[420px]"
        style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
      >
        <div
          className="w-12 h-12 rounded-2xl border flex items-center justify-center"
          style={{ background: "var(--bg-base)", borderColor: "var(--border-default)", color: "var(--brand-primary)" }}
        >
          <BookOpen size={22} />
        </div>
        <p className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>
          Proof Viewer
        </p>
        <p className="text-xs max-w-xs" style={{ color: "var(--text-secondary)" }}>
          Click any answer point or numbered citation chip to open the exact PDF page (highlighted via PDF.js) or Markdown section here.
        </p>
      </div>
    );
  }

  const apiFilePath = `/admin/rag/documents/${citation.source_id}/file`;
  const apiOrigin = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/$/, "");
  const fullFileUrl = `${apiOrigin}/api${apiFilePath}`;
  const isPdf = (citation.doc_type || "PDF").toUpperCase() === "PDF";

  const inner = (
    <div
      className={`rounded-3xl border p-4 sm:p-5 flex flex-col gap-3 shadow-sm ${isMobileModal ? "h-full overflow-auto" : "lg:sticky lg:top-36"}`}
      style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border ${jurStyle(citation.jurisdiction)}`}>
              {citation.jurisdiction}
            </span>
            {citation.synthetic && (
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                Synthetic demo
              </span>
            )}
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border flex items-center gap-1" style={{ borderColor: "var(--border-default)", color: "var(--text-secondary)" }}>
              <FileText size={10} /> {isPdf ? `PDF · p.${citation.page}` : "Markdown"}
            </span>
          </div>
          <h3 className="text-sm font-extrabold truncate" style={{ color: "var(--text-primary)" }}>
            {citation.title}
          </h3>
          <p className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
            {citation.section}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isPdf && (
            <a
              href={`${fullFileUrl}#page=${citation.page}`}
              target="_blank"
              rel="noreferrer"
              className="p-2 rounded-xl border hover:opacity-80"
              style={{ borderColor: "var(--border-default)", color: "var(--text-secondary)" }}
              title="Open raw PDF in new tab"
            >
              <ExternalLink size={14} />
            </a>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl border hover:opacity-80"
            style={{ borderColor: "var(--border-default)", color: "var(--text-primary)" }}
            aria-label="Close proof viewer"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {isPdf ? (
        <RagPdfCanvas fileUrl={apiFilePath} targetPage={citation.page} passage={citation.content} />
      ) : (
        <RagMarkdownViewer fileUrl={apiFilePath} section={citation.section} passage={citation.content} />
      )}
    </div>
  );

  if (isMobileModal) {
    return (
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm p-3 flex flex-col lg:hidden">
        {inner}
      </div>
    );
  }
  return inner;
}
