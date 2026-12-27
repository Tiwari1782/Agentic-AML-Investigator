import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { HOW_IT_WORKS } from "./landingData";
import { HoldToConfirmButton } from "./LandingMicros";

export default function HowItWorksSection() {
  const [active, setActive] = useState("ask");
  const [approvedNote, setApprovedNote] = useState("");

  return (
    <section id="how" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-8">
      <div className="max-w-2xl space-y-2">
        <p className="text-[11px] font-extrabold uppercase tracking-widest" style={{ color: "var(--lp-accent-text)" }}>
          How it works
        </p>
        <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight lp-heading">
          Four guarded steps, every single run.
        </h2>
        <p className="text-sm sm:text-base lp-text">
          Select any step to expand a live mini demo. Nothing relies on hover — works cleanly on touch and keyboard.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
        {HOW_IT_WORKS.map((item) => {
          const isOpen = active === item.id;
          return (
            <motion.div
              key={item.id}
              layout
              className={`lp-card rounded-3xl p-5 flex flex-col justify-between transition-all ${
                isOpen ? "ring-2" : ""
              }`}
              style={{
                borderColor: isOpen ? "var(--lp-accent)" : "var(--lp-border)",
                boxShadow: isOpen ? "0 18px 36px -14px rgba(5, 150, 105, 0.22)" : "var(--lp-neu)",
              }}
            >
              <button
                type="button"
                onClick={() => setActive(item.id)}
                aria-expanded={isOpen}
                className="text-left w-full space-y-2 outline-none"
              >
                <div className="flex items-center justify-between">
                  <span
                    className="font-mono text-[11px] font-extrabold px-2.5 py-1 rounded-full"
                    style={{
                      background: isOpen ? "var(--lp-accent-soft)" : "var(--lp-card-soft)",
                      color: isOpen ? "var(--lp-accent-text)" : "var(--lp-text)",
                    }}
                  >
                    {item.step}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider lp-text">
                    {isOpen ? "Active" : "Inspect"}
                  </span>
                </div>
                <h3 className="text-lg font-extrabold lp-heading pt-1">{item.title}</h3>
                <p className="text-xs leading-relaxed lp-text">{item.short}</p>
              </button>

              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.28, ease: "easeInOut" }}
                    className="overflow-hidden"
                  >
                    <div className="pt-4 mt-4 border-t space-y-3" style={{ borderColor: "var(--lp-border)" }}>
                      <p className="text-xs leading-relaxed lp-text">{item.detail}</p>
                      <div
                        className="rounded-2xl p-3 space-y-1.5 text-[11px] font-mono border"
                        style={{ background: "var(--lp-card-soft)", borderColor: "var(--lp-border)", color: "var(--lp-heading)" }}
                      >
                        <div className="text-[9px] font-sans font-extrabold uppercase tracking-wider" style={{ color: "var(--lp-accent-text)" }}>
                          Demo · {item.demoLabel}
                        </div>
                        {item.demoLines.map((line) => (
                          <div key={line} className="truncate">{line}</div>
                        ))}
                      </div>

                      {item.id === "approve" && (
                        <div className="space-y-1.5">
                          <HoldToConfirmButton
                            label="Hold to approve (Demo)"
                            onConfirm={() => setApprovedNote("Demo proposal marked for analyst review.")}
                          />
                          {approvedNote && (
                            <p className="text-[11px] font-semibold" style={{ color: "var(--lp-accent-text)" }}>
                              {approvedNote}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}
