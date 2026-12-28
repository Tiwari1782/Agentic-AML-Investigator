import { useEffect, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { AlertCircle, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import api from "../../api/axios";

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

function extractMatchTokens(passage) {
  const stop = new Set([
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
    "have", "has", "had", "not", "but", "into", "under", "over", "may", "can",
    "such", "shall", "table", "page", "which", "their", "also", "been", "more",
  ]);
  const words = (passage || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stop.has(w));
  return [...new Set(words)].slice(0, 40);
}

function normalizeStr(s) {
  return (s || "").toLowerCase().replace(/\s+/g, " ").trim();
}

export default function RagPdfCanvas({ fileUrl, targetPage, passage }) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const [pdfDoc, setPdfDoc] = useState(null);
  const [pageNum, setPageNum] = useState(targetPage || 1);
  const [numPages, setNumPages] = useState(0);
  const [loadingDoc, setLoadingDoc] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState("");
  const [highlights, setHighlights] = useState([]);
  const [matchedText, setMatchedText] = useState(null);

  // Load authenticated PDF bytes once per fileUrl.
  useEffect(() => {
    let cancelled = false;
    let loadedDoc = null;
    setLoadingDoc(true);
    setError("");
    setPdfDoc(null);
    setHighlights([]);
    setMatchedText(null);

    api
      .get(fileUrl, { responseType: "arraybuffer" })
      .then((res) => pdfjsLib.getDocument({ data: new Uint8Array(res.data) }).promise)
      .then((doc) => {
        if (cancelled) {
          doc.destroy?.();
          return;
        }
        loadedDoc = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        const safeTarget = Math.max(1, Math.min(Number(targetPage) || 1, doc.numPages));
        setPageNum(safeTarget);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.response?.data?.detail || "Could not load PDF file.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDoc(false);
      });

    return () => {
      cancelled = true;
      loadedDoc?.destroy?.();
    };
  }, [fileUrl]);

  // Jump immediately when a different citation on the same PDF is clicked.
  useEffect(() => {
    if (pdfDoc && targetPage) {
      setPageNum(Math.max(1, Math.min(Number(targetPage), pdfDoc.numPages)));
    }
  }, [pdfDoc, targetPage]);

  // Render exact PDF page + compute on-page highlight boxes using PDF.js text coordinates.
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current || !containerRef.current) return;
    let cancelled = false;
    let renderTask = null;

    setRendering(true);
    setHighlights([]);
    setMatchedText(null);

    pdfDoc
      .getPage(pageNum)
      .then(async (page) => {
        if (cancelled) return;
        const containerW = Math.max(280, containerRef.current.clientWidth - 16);
        const baseVp = page.getViewport({ scale: 1 });
        const scale = Math.min(2.0, containerW / baseVp.width);
        const viewport = page.getViewport({ scale });

        const canvas = canvasRef.current;
        const ctx = canvas.getContext("2d");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);

        renderTask = page.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
        if (cancelled) return;

        // Compute direct on-page highlight rectangles matching cited passage text.
        const textContent = await page.getTextContent();
        if (cancelled) return;

        const cleanPassage = normalizeStr(passage);
        const snippetProbe = cleanPassage.slice(0, 60);
        const tokens = extractMatchTokens(passage);
        const rects = [];

        // Check each text item for strong token overlap or direct phrase match.
        for (const item of textContent.items) {
          if (!item.str || !item.str.trim()) continue;
          const itemNorm = normalizeStr(item.str);
          const itemWords = itemNorm.replace(/[^a-z0-9\s]+/g, " ").split(/\s+/).filter((w) => w.length >= 4);
          const phraseHit =
            itemNorm.length >= 10 && (cleanPassage.includes(itemNorm) || (snippetProbe && itemNorm.includes(snippetProbe)));
          const tokenHits = itemWords.filter((w) => tokens.includes(w)).length;
          const isMatch = phraseHit || (itemWords.length >= 2 && tokenHits / itemWords.length >= 0.55) || (tokenHits >= 3);

          if (isMatch) {
            const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
            const h = Math.max(10, Math.hypot(tx[2], tx[3]) || item.height * scale || 12);
            const w = Math.max(12, (item.width || 0) * scale);
            rects.push({
              left: tx[4],
              top: tx[5] - h * 0.88,
              width: w,
              height: h * 1.15,
            });
          }
        }

        // Only highlight when we are on the cited page (or text clearly matches).
        setHighlights(rects);
        setMatchedText(rects.length > 0);
      })
      .catch((err) => {
        if (!cancelled && err?.name !== "RenderingCancelledException") {
          setError("Could not render this PDF page.");
        }
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });

    return () => {
      cancelled = true;
      renderTask?.cancel?.();
    };
  }, [pdfDoc, pageNum, passage]);

  if (loadingDoc) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-3 text-sm" style={{ color: "var(--text-secondary)" }}>
        <Loader2 className="animate-spin" size={24} style={{ color: "var(--brand-primary)" }} />
        Loading PDF via PDF.js…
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

  return (
    <div className="flex flex-col gap-2">
      <div
        className="flex items-center justify-between px-3 py-2 rounded-xl border text-xs"
        style={{ background: "var(--bg-base)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={pageNum <= 1}
            onClick={() => setPageNum((p) => Math.max(1, p - 1))}
            className="p-1 rounded-lg border disabled:opacity-40 hover:opacity-80"
            style={{ borderColor: "var(--border-default)" }}
            aria-label="Previous PDF page"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="font-mono font-bold px-2">
            Page {pageNum} / {numPages}
          </span>
          <button
            type="button"
            disabled={pageNum >= numPages}
            onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
            className="p-1 rounded-lg border disabled:opacity-40 hover:opacity-80"
            style={{ borderColor: "var(--border-default)" }}
            aria-label="Next PDF page"
          >
            <ChevronRight size={14} />
          </button>
        </div>
        {rendering && <Loader2 size={14} className="animate-spin text-amber-500" />}
        {!rendering && matchedText === true && (
          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-700 dark:text-amber-300">
            Highlighted ({highlights.length})
          </span>
        )}
      </div>

      {!rendering && matchedText === false && (
        <div className="px-3 py-2 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs flex items-start gap-2">
          <AlertCircle size={14} className="shrink-0 mt-0.5" />
          <span>
            Passage text could not be matched verbatim on this page — showing cited page {pageNum}.
          </span>
        </div>
      )}

      <div
        ref={containerRef}
        className="relative overflow-auto rounded-xl border p-2 max-h-[62vh]"
        style={{ background: "var(--bg-base)", borderColor: "var(--border-default)" }}
      >
        <div className="relative inline-block mx-auto shadow-md rounded overflow-hidden bg-white">
          <canvas ref={canvasRef} className="block max-w-full h-auto" />
          {highlights.map((r, idx) => (
            <div
              key={idx}
              className="pointer-events-none absolute rounded-sm transition-opacity duration-300"
              style={{
                left: `${r.left}px`,
                top: `${r.top}px`,
                width: `${r.width}px`,
                height: `${r.height}px`,
                background: "rgba(250, 204, 21, 0.38)",
                borderBottom: "2px solid rgba(217, 119, 6, 0.7)",
                mixBlendMode: "multiply",
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
