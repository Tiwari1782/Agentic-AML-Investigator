import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import api from "../../api/axios";

function lineMatches(line, sectionTitle, passage) {
  const l = (line || "").toLowerCase().trim();
  if (!l || l.length < 4) return false;
  const secLeaf = (sectionTitle || "").split(">").pop()?.trim().toLowerCase() || "";
  if (secLeaf && secLeaf.length >= 4 && l.includes(secLeaf)) return true;
  const cleanPassage = (passage || "").toLowerCase().replace(/\s+/g, " ");
  if (l.length >= 16 && cleanPassage.includes(l.slice(0, 28))) return true;
  return false;
}

export default function RagMarkdownViewer({ fileUrl, section, passage }) {
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const firstMatchRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    api
      .get(fileUrl, { responseType: "text" })
      .then((res) => {
        if (!cancelled) setContent(String(res.data || ""));
      })
      .catch((err) => {
        if (!cancelled) setError(err.response?.data?.detail || "Could not load Markdown policy.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fileUrl]);

  useEffect(() => {
    if (!loading && firstMatchRef.current) {
      firstMatchRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [loading, content, section, passage]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-3 text-sm" style={{ color: "var(--text-secondary)" }}>
        <Loader2 className="animate-spin" size={24} style={{ color: "var(--brand-primary)" }} />
        Loading policy Markdown…
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs flex items-start gap-2">
        <AlertCircle size={16} className="shrink-0 mt-0.5" />
        <span>{error}</span>
      </div>
    );
  }

  const lines = content.split(/\r?\n/);
  let firstAssigned = false;

  return (
    <div
      className="rounded-xl border p-4 max-h-[62vh] overflow-auto space-y-1.5 text-sm leading-relaxed"
      style={{ background: "var(--bg-base)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
    >
      {lines.map((line, idx) => {
        const hit = lineMatches(line, section, passage);
        const refProp = hit && !firstAssigned ? ((firstAssigned = true), firstMatchRef) : null;
        const isHeading = line.trim().startsWith("#");
        return (
          <div
            key={idx}
            ref={refProp}
            className={`px-2 py-0.5 rounded-md transition-colors ${
              hit
                ? "bg-amber-400/25 border-l-2 border-amber-500 font-medium"
                : ""
            } ${isHeading ? "font-extrabold text-base pt-2" : ""}`}
          >
            {line || "\u00A0"}
          </div>
        );
      })}
    </div>
  );
}
