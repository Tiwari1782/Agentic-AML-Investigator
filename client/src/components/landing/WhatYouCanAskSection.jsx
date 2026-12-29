import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2 } from "lucide-react";
import { TASK_DEMOS } from "./landingData";

export default function WhatYouCanAskSection() {
  const [activeIdx, setActiveIdx] = useState(0);
  const current = TASK_DEMOS[activeIdx];

  return (
    <section id="ask" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-8">
      <div className="max-w-2xl space-y-2">
        <p className="text-[11px] font-extrabold uppercase tracking-widest" style={{ color: "var(--lp-accent-text)" }}>
          What you can ask
        </p>
        <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight lp-heading">
          One interface, four core workflows.
        </h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: task list with animated progress underline */}
        <div className="lg:col-span-5 space-y-2" role="tablist" aria-label="Task previews">
          {TASK_DEMOS.map((task, idx) => {
            const active = idx === activeIdx;
            return (
              <button
                key={task.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveIdx(idx)}
                className="relative w-full text-left rounded-2xl px-5 py-4 border overflow-hidden transition-all"
                style={{
                  background: active ? "var(--lp-card)" : "transparent",
                  borderColor: active ? "var(--lp-accent)" : "var(--lp-border)",
                  boxShadow: active ? "var(--lp-neu)" : "none",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold lp-heading">{task.label}</span>
                  <span className="font-mono text-[10px] font-bold lp-text">0{idx + 1}</span>
                </div>
                <p className="text-xs mt-1 lp-text line-clamp-1">{task.prompt}</p>
                {active && (
                  <motion.span
                    layoutId="lp-task-underline"
                    transition={{ type: "spring", stiffness: 360, damping: 32 }}
                    className="absolute bottom-0 left-0 right-0 h-1"
                    style={{ background: "var(--lp-accent)" }}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Right: live preview panel */}
        <div className="lg:col-span-7 lp-card rounded-[2rem] p-6 sm:p-8 min-h-[300px] flex flex-col justify-between">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
              className="space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full border"
                  style={{ background: "var(--lp-amber-soft)", color: "var(--lp-amber-text)", borderColor: "var(--lp-amber)" }}
                >
                  {current.badge}
                </span>
                <span className="text-[11px] font-mono lp-text">Read-only · PostgreSQL</span>
              </div>

              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider lp-text">Query</p>
                <p className="text-base sm:text-lg font-extrabold lp-heading">“{current.prompt}”</p>
              </div>

              {current.sql ? (
                <pre className="rounded-2xl p-4 font-mono text-xs overflow-x-auto leading-relaxed" style={{ background: "#0B1220", color: "#E2E8F0" }}>
                  {current.sql}
                </pre>
              ) : (
                <div className="space-y-2">
                  {current.steps.map((s) => (
                    <div
                      key={s.tool}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl border text-xs"
                      style={{ background: "var(--lp-card-soft)", borderColor: "var(--lp-border)" }}
                    >
                      <span className="font-mono font-bold lp-heading flex items-center gap-2">
                        <CheckCircle2 size={14} style={{ color: "var(--lp-accent-text)" }} /> {s.tool}
                      </span>
                      <span className="lp-text">{s.note}</span>
                    </div>
                  ))}
                </div>
              )}

              <div
                className="rounded-2xl px-4 py-3 text-xs font-bold border"
                style={{ background: "var(--lp-accent-soft)", borderColor: "var(--lp-accent)", color: "var(--lp-accent-text)" }}
              >
                {current.verdict}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
