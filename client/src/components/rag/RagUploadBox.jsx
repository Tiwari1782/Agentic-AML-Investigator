import { useRef, useState } from "react";
import { AlertCircle, CheckCircle2, FileUp, Loader2, Upload } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../api/axios";

const MAX_MB = 10;

export default function RagUploadBox({ onUploaded }) {
  const inputRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState("");
  const [jurisdiction, setJurisdiction] = useState("US-DEMO");
  const [authority, setAuthority] = useState("Admin Upload");
  const [effectiveDate, setEffectiveDate] = useState("");
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const pickFile = (f) => {
    setError("");
    if (!f) return;
    const low = f.name.toLowerCase();
    if (!low.endsWith(".pdf") && !low.endsWith(".md")) {
      setError("Only .pdf and .md policy files are allowed.");
      return;
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      setError(`File exceeds the ${MAX_MB} MB upload limit.`);
      return;
    }
    setFile(f);
    if (!title) {
      setTitle(f.name.replace(/\.(pdf|md)$/i, "").replace(/[_-]+/g, " ").trim());
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      setError("Choose a PDF or Markdown file first.");
      return;
    }
    if (!title.trim()) {
      setError("Document title is required.");
      return;
    }
    setUploading(true);
    setProgress(10);
    setError("");

    const fd = new FormData();
    fd.append("file", file);
    fd.append("title", title.trim());
    fd.append("jurisdiction", jurisdiction);
    fd.append("authority", authority.trim() || "Admin Upload");
    if (effectiveDate) fd.append("effective_date", effectiveDate);

    try {
      const res = await api.post("/admin/rag/documents/upload", fd, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (evt) => {
          if (evt.total) {
            setProgress(Math.min(85, Math.round((evt.loaded / evt.total) * 85)));
          }
        },
      });
      setProgress(100);
      toast.success(`Uploaded & indexed (${res.data?.index_result?.chunks || 0} chunks). Awaiting admin approval.`);
      setFile(null);
      setTitle("");
      setEffectiveDate("");
      onUploaded?.();
    } catch (err) {
      setError(err.response?.data?.detail || "Upload failed.");
      setProgress(0);
    } finally {
      setUploading(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-3xl border p-5 space-y-4 shadow-sm"
      style={{ background: "var(--bg-card)", borderColor: "var(--border-default)" }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
          Upload Policy (PDF or Markdown · Max 10 MB)
        </p>
        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300">
          Unused by agent until approved
        </span>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          pickFile(e.dataTransfer.files?.[0]);
        }}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === "Enter" && inputRef.current?.click()}
        className={`rounded-2xl border-2 border-dashed p-6 text-center cursor-pointer transition-all ${
          dragOver ? "border-emerald-500 bg-emerald-500/10" : "hover:border-emerald-500/50"
        }`}
        style={{ borderColor: dragOver ? "var(--brand-primary)" : "var(--border-default)", background: "var(--bg-base)" }}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.md"
          className="hidden"
          onChange={(e) => pickFile(e.target.files?.[0])}
        />
        <FileUp size={24} className="mx-auto mb-2" style={{ color: "var(--brand-primary)" }} />
        {file ? (
          <p className="text-xs font-bold" style={{ color: "var(--text-primary)" }}>
            {file.name} <span className="font-mono opacity-75">({(file.size / 1024).toFixed(0)} KB)</span>
          </p>
        ) : (
          <p className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
            Drag & drop a <span className="font-bold">.pdf</span> or <span className="font-bold">.md</span> file here, or click to browse
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Document title"
          className="px-3.5 py-2.5 rounded-xl border text-xs outline-none focus:ring-2 focus:ring-emerald-500/40"
          style={{ background: "var(--bg-base)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
        />
        <select
          value={jurisdiction}
          onChange={(e) => setJurisdiction(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl border text-xs font-bold outline-none focus:ring-2 focus:ring-emerald-500/40"
          style={{ background: "var(--bg-base)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
        >
          <option value="US-DEMO">US-DEMO (Synthetic)</option>
          <option value="US">US</option>
          <option value="IN">IN (India)</option>
          <option value="INTL">INTL (International)</option>
        </select>
        <input
          type="text"
          value={authority}
          onChange={(e) => setAuthority(e.target.value)}
          placeholder="Authority (e.g. FinCEN, RBI)"
          className="px-3.5 py-2.5 rounded-xl border text-xs outline-none focus:ring-2 focus:ring-emerald-500/40"
          style={{ background: "var(--bg-base)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
        />
        <input
          type="date"
          value={effectiveDate}
          onChange={(e) => setEffectiveDate(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl border text-xs outline-none focus:ring-2 focus:ring-emerald-500/40"
          style={{ background: "var(--bg-base)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
        />
      </div>

      {uploading && (
        <div className="space-y-1">
          <div className="flex justify-between text-[10px] font-bold uppercase" style={{ color: "var(--text-secondary)" }}>
            <span>Uploading, chunking & embedding…</span>
            <span className="font-mono">{progress}%</span>
          </div>
          <div className="h-2 rounded-full overflow-hidden" style={{ background: "var(--bg-base)" }}>
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${progress}%`, background: "var(--brand-primary)" }}
            />
          </div>
        </div>
      )}

      {!uploading && progress === 100 && !error && (
        <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 font-semibold">
          <CheckCircle2 size={14} /> Saved & indexed in PostgreSQL. Approve it on the shelf below to let the agent use it.
        </p>
      )}

      {error && (
        <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-start gap-2">
          <AlertCircle size={14} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={uploading || !file}
          className="px-5 py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wider text-white flex items-center gap-2 shadow-md hover:opacity-90 active:scale-95 disabled:opacity-50"
          style={{ background: "var(--brand-primary)" }}
        >
          {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
          {uploading ? "Indexing…" : "Upload & Index"}
        </button>
      </div>
    </form>
  );
}
