import { useState } from "react";
import { LayoutGroup, motion } from "framer-motion";
import { CheckCircle2, Database } from "lucide-react";
import { NORMAL_FORMS } from "./landingData";

export default function NormalizationSection() {
  const [stepIdx, setStepIdx] = useState(4); // Start cleanly showing BCNF or let user click UNF -> BCNF
  const nf = NORMAL_FORMS[stepIdx];

  return (
    <section id="schema" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          <p className="text-[11px] font-extrabold uppercase tracking-widest" style={{ color: "var(--lp-accent-text)" }}>
            Schema normalization
          </p>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight lp-heading">
            From one messy table to <span style={{ color: "var(--lp-accent-text)" }}>BCNF</span>.
          </h2>
          <p className="text-sm sm:text-base lp-text">
            Step through UNF to Boyce-Codd Normal Form and watch columns glide cleanly into normalized PostgreSQL tables.
          </p>
        </div>

        {/* Stepper */}
        <div className="flex flex-wrap gap-1.5 p-1.5 rounded-full border self-start" style={{ background: "var(--lp-card)", borderColor: "var(--lp-border)" }} role="tablist" aria-label="Normalization steps">
          {NORMAL_FORMS.map((item, i) => {
            const active = i === stepIdx;
            return (
              <button
                key={item.step}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStepIdx(i)}
                className="relative px-3.5 py-2 rounded-full text-xs font-extrabold transition-colors"
                style={{ color: active ? "#FFFFFF" : "var(--lp-heading)" }}
              >
                {active && (
                  <motion.span
                    layoutId="lp-nf-pill"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-full"
                    style={{ background: item.color }}
                  />
                )}
                <span className="relative z-10 font-mono">{item.step}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="lp-card rounded-[2rem] p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4" style={{ borderColor: "var(--lp-border)" }}>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-extrabold px-2.5 py-0.5 rounded-full text-white" style={{ background: nf.color }}>
                {nf.step}
              </span>
              <h3 className="text-lg font-extrabold lp-heading">{nf.title}</h3>
            </div>
            <p className="text-xs sm:text-sm lp-text">{nf.desc}</p>
          </div>
          {nf.step === "BCNF" && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full" style={{ background: "var(--lp-accent-soft)", color: "var(--lp-accent-text)" }}>
              <CheckCircle2 size={14} /> PostgreSQL OLTP Schema
            </span>
          )}
        </div>

        {/* Columns gliding into tables */}
        <LayoutGroup id="nf-tables">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {nf.tables.map((tbl) => (
              <motion.div
                key={tbl.name}
                layout
                transition={{ type: "spring", stiffness: 280, damping: 28 }}
                className="rounded-2xl border overflow-hidden"
                style={{ background: "var(--lp-card-soft)", borderColor: "var(--lp-border)" }}
              >
                <div className="px-4 py-2.5 border-b flex items-center gap-2 font-mono text-xs font-extrabold lp-heading" style={{ borderColor: "var(--lp-border)", background: "var(--lp-card)" }}>
                  <Database size={13} style={{ color: nf.color }} />
                  {tbl.name}
                </div>
                <div className="p-3 flex flex-wrap gap-1.5">
                  {tbl.cols.map((col) => {
                    const colKey = col.split(" ")[0];
                    return (
                      <motion.span
                        key={`${tbl.name}-${col}`}
                        layoutId={`nf-col-${colKey}-${tbl.name}`}
                        transition={{ type: "spring", stiffness: 300, damping: 26 }}
                        className="font-mono text-[11px] font-semibold px-2.5 py-1 rounded-xl border"
                        style={{
                          background: "var(--lp-card)",
                          borderColor: col.includes("repeat") || col.includes("multi") ? "var(--lp-rose)" : "var(--lp-border)",
                          color: col.includes("repeat") || col.includes("multi") ? "var(--lp-rose-text)" : "var(--lp-heading)",
                        }}
                      >
                        {col}
                      </motion.span>
                    );
                  })}
                </div>
              </motion.div>
            ))}
          </div>
        </LayoutGroup>
      </div>
    </section>
  );
}
