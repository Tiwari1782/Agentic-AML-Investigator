import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Check, Heart } from "lucide-react";

export function CornerDotStrip({ children, className = "" }) {
  const dot = "absolute w-2.5 h-2.5 rounded-full";
  const dotStyle = { background: "var(--lp-card)", border: "2px solid var(--lp-accent)" };
  return (
    <div
      className={`relative rounded-3xl border px-5 py-6 ${className}`}
      style={{ background: "var(--lp-card)", borderColor: "var(--lp-border)", boxShadow: "var(--lp-neu)" }}
    >
      <span className={`${dot} -top-1.5 -left-1.5`} style={dotStyle} aria-hidden="true" />
      <span className={`${dot} -top-1.5 -right-1.5`} style={dotStyle} aria-hidden="true" />
      <span className={`${dot} -bottom-1.5 -left-1.5`} style={dotStyle} aria-hidden="true" />
      <span className={`${dot} -bottom-1.5 -right-1.5`} style={dotStyle} aria-hidden="true" />
      {children}
    </div>
  );
}

export function LiquidHeartButton() {
  const [liked, setLiked] = useState(false);
  const [count, setCount] = useState(1);

  const toggle = () => {
    setLiked((prev) => {
      const next = !prev;
      setCount((c) => (next ? c + 1 : Math.max(0, c - 1)));
      return next;
    });
  };

  return (
    <motion.button
      type="button"
      onClick={toggle}
      whileTap={{ scale: 0.9 }}
      aria-pressed={liked}
      className="relative inline-flex items-center gap-2 px-4 py-2.5 rounded-full border text-xs font-bold overflow-hidden transition-colors"
      style={{
        borderColor: liked ? "var(--lp-rose)" : "var(--lp-border)",
        background: liked ? "var(--lp-rose-soft)" : "var(--lp-card)",
        color: liked ? "var(--lp-rose-text)" : "var(--lp-heading)",
      }}
    >
      <motion.span
        animate={liked ? { scale: [1, 1.38, 0.92, 1.12, 1] } : { scale: 1 }}
        transition={{ duration: 0.45, ease: "easeInOut" }}
        className="inline-flex"
      >
        <Heart size={15} fill={liked ? "currentColor" : "none"} />
      </motion.span>
      <span>{liked ? "Liked" : "Like this project"}</span>
      <span className="font-mono text-[11px] opacity-80">{count}</span>
    </motion.button>
  );
}

export function HoldToConfirmButton({ label = "Hold to confirm", onConfirm }) {
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState(false);
  const timerRef = useRef(null);

  const stop = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (!done) setProgress(0);
  };

  const start = () => {
    if (done) {
      setDone(false);
      setProgress(0);
      return;
    }
    const started = Date.now();
    timerRef.current = setInterval(() => {
      const pct = Math.min(100, ((Date.now() - started) / 900) * 100);
      setProgress(pct);
      if (pct >= 100) {
        clearInterval(timerRef.current);
        timerRef.current = null;
        setDone(true);
        onConfirm?.();
      }
    }, 25);
  };

  useEffect(() => () => stop(), []);

  return (
    <button
      type="button"
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !timerRef.current) start();
      }}
      onKeyUp={stop}
      className="relative w-full py-2.5 px-4 rounded-full border text-xs font-extrabold uppercase tracking-wider overflow-hidden select-none active:scale-[0.98] transition-transform"
      style={{
        borderColor: done ? "var(--lp-accent)" : "var(--lp-border)",
        background: "var(--lp-card-soft)",
        color: done ? "var(--lp-accent-text)" : "var(--lp-heading)",
      }}
      aria-label={done ? "Confirmed demo approval. Press to reset." : "Hold to confirm demo approval"}
    >
      <span
        className="absolute inset-y-0 left-0 transition-all duration-75"
        style={{
          width: `${done ? 100 : progress}%`,
          background: done ? "var(--lp-accent-soft)" : "var(--lp-amber-soft)",
        }}
        aria-hidden="true"
      />
      <span className="relative z-10 inline-flex items-center gap-1.5">
        {done ? <Check size={14} /> : null}
        {done ? "Demo Approved (Click to reset)" : progress > 0 ? `Holding… ${Math.round(progress)}%` : label}
      </span>
    </button>
  );
}

export function LandingSkeleton() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-28 pb-16 space-y-6" aria-hidden="true">
      <div className="h-14 rounded-full animate-pulse max-w-4xl mx-auto" style={{ background: "var(--lp-card-soft)" }} />
      <div className="h-[420px] rounded-[2.5rem] animate-pulse" style={{ background: "var(--lp-card-soft)" }} />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-20 rounded-2xl animate-pulse" style={{ background: "var(--lp-card-soft)" }} />
        ))}
      </div>
    </div>
  );
}
