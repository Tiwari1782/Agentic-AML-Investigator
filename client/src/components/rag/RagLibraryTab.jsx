import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BookMarked,
  CheckCircle2,
  Database,
  ExternalLink,
  Loader2,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api/axios";
import RagUploadBox from "./RagUploadBox";

function fmtSize(bytes) {
  if (!bytes) return "0 KB";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function jurAccent(jur) {
  if (jur === "IN") return { bar: "#ea580c", cls: "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30" };
  if (jur === "US" || jur === "US-DEMO") return { bar: "#059669", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30" };
  return { bar: "#0284c7", cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30" };
}

export default function RagLibraryTab({ onMetaChange }) {
  const [docs, setDocs] = useState([]);
  const [totalBytes, setTotalBytes] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/admin/rag/documents");
      const list = res.data?.documents || [];
      const tb = res.data?.total_storage_bytes || 0;
      setDocs(list);
      setTotalBytes(tb);
      onMetaChange?.({ count: list.length, total_storage_bytes: tb });
    } catch (err) {
      setError(err.response?.data?.detail || "Could not load policy library.");
    } finally {
      setLoading(false);
    }
  }, [onMetaChange]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleApprove = async (doc) => {
    setBusyId(doc.source_id);
    try {
      await api.post(`/admin/rag/documents/${doc.source_id}/approve?approved=${!doc.approved}`);
      toast.success(!doc.approved ? "Approved for agent search." : "Removed from agent search.");
      await load();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Approval update failed.");
    } finally {
      setBusyId("");
    }
  };

  const removeDoc = async (doc) => {
    if (!window.confirm(`Delete "${doc.title}" and all ${doc.chunk_count} indexed chunks? This removes the stored file too.`)) {
      return;
    }
    setBusyId(doc.source_id);
    try {
      await api.delete(`/admin/rag/documents/${doc.source_id}`);
      toast.success(`Deleted ${doc.title}.`);
      await load();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Delete failed.");
    } finally {
      setBusyId("");
    }
  };

  const apiOrigin = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/$/, "");

  return (
    <div className="space-y-5">
      {/* Storage summary bar */}
      <div
        className="rounded-3xl border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-sm"
        style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
      >
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl border" style={{ background: "var(--bg-base)", borderColor: "var(--border-default)", color: "var(--brand-primary)" }}>
            <Database size={18} />
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
              PostgreSQL Stored Files
            </p>
            <p className="text-lg font-extrabold font-mono" style={{ color: "var(--text-primary)" }}>
              {fmtSize(totalBytes)} <span className="text-xs font-sans font-medium opacity-70">across {docs.length} documents</span>
            </p>
          </div>
        </div>
        <span className="text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
          {docs.filter((d) => d.approved).length} approved · {docs.filter((d) => !d.approved).length} awaiting approval
        </span>
      </div>

      <RagUploadBox onUploaded={load} />

      {error && (
        <div className="p-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm" style={{ color: "var(--text-secondary)" }}>
          <Loader2 size={20} className="animate-spin" style={{ color: "var(--brand-primary)" }} /> Loading policy shelf…
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {docs.map((d) => {
            const acc = jurAccent(d.jurisdiction);
            const busy = busyId === d.source_id;
            return (
              <div
                key={d.id}
                className="rounded-3xl border overflow-hidden flex flex-col justify-between shadow-sm hover:shadow-md transition-shadow"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
              >
                <div>
                  <div className="h-2" style={{ background: acc.bar }} />
                  <div className="p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border ${acc.cls}`}>
                        {d.jurisdiction}
                      </span>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border" style={{ borderColor: "var(--border-default)", color: "var(--text-secondary)" }}>
                        {d.doc_type}
                      </span>
                      {d.synthetic && (
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                          Synthetic
                        </span>
                      )}
                      <span
                        className={`ml-auto text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border ${
                          d.index_status === "INDEXED"
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        {d.index_status}
                      </span>
                    </div>

                    <h3 className="text-sm font-extrabold leading-snug line-clamp-2 flex items-start gap-2" style={{ color: "var(--text-primary)" }}>
                      <BookMarked size={15} className="shrink-0 mt-0.5" style={{ color: acc.bar }} />
                      <span>{d.title}</span>
                    </h3>

                    <div className="grid grid-cols-3 gap-2 pt-1 text-[10px] font-mono" style={{ color: "var(--text-secondary)" }}>
                      <div className="p-2 rounded-xl border text-center" style={{ background: "var(--bg-base)", borderColor: "var(--border-default)" }}>
                        <div className="font-bold text-xs" style={{ color: "var(--text-primary)" }}>{d.page_count}</div>
                        <div>pages</div>
                      </div>
                      <div className="p-2 rounded-xl border text-center" style={{ background: "var(--bg-base)", borderColor: "var(--border-default)" }}>
                        <div className="font-bold text-xs" style={{ color: "var(--text-primary)" }}>{d.chunk_count}</div>
                        <div>chunks</div>
                      </div>
                      <div className="p-2 rounded-xl border text-center" style={{ background: "var(--bg-base)", borderColor: "var(--border-default)" }}>
                        <div className="font-bold text-xs" style={{ color: "var(--text-primary)" }}>{fmtSize(d.file_size_bytes)}</div>
                        <div>stored</div>
                      </div>
                    </div>
                  </div>
                </div>

                <div
                  className="px-4 py-3 border-t flex items-center justify-between gap-2"
                  style={{ background: "var(--bg-base)", borderColor: "var(--border-default)" }}
                >
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => toggleApprove(d)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 border active:scale-95 disabled:opacity-50 ${
                      d.approved
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    <CheckCircle2 size={12} /> {d.approved ? "Approved" : "Approve"}
                  </button>

                  <div className="flex items-center gap-1.5">
                    {d.has_file && (
                      <a
                        href={`${apiOrigin}${d.file_url}`}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1.5 rounded-xl border hover:opacity-80"
                        style={{ borderColor: "var(--border-default)", color: "var(--text-secondary)" }}
                        title="Open stored file"
                      >
                        <ExternalLink size={14} />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => removeDoc(d)}
                      className="p-1.5 rounded-xl border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 active:scale-95 disabled:opacity-50"
                      title="Delete file and indexed chunks"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
