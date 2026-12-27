import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion, useMotionValue, useSpring } from "framer-motion";
import { ArrowRight, CheckCircle2, Loader2, Shield } from "lucide-react";

const DEMO_STEPS = [
  { label: "Mask PII & check RBAC", status: "done", ms: "12ms" },
  { label: "Run read-only MCP ledger tools", status: "done", ms: "148ms" },
  { label: "Search approved AML policies (pgvector)", status: "done", ms: "210ms" },
  { label: "Verify citations & SQL numbers", status: "done", ms: "19ms" },
  { label: "Create human-only approval proposal", status: "pending", ms: "Ready" },
];

export default function LandingHero({ onJumpHow }) {
  const magRef = useRef(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 260, damping: 18 });
  const sy = useSpring(my, { stiffness: 260, damping: 18 });
  const [btnState, setBtnState] = useState("idle");

  const handleMagMove = (e) => {
    const r = magRef.current?.getBoundingClientRect();
    if (!r) return;
    mx.set((e.clientX - (r.left + r.width / 2)) * 0.18);
    my.set((e.clientY - (r.top + r.height / 2)) * 0.18);
  };

  const runPreviewBtn = () => {
    if (btnState === "loading") return;
    setBtnState("loading");
    setTimeout(() => {
      setBtnState("done");
      onJumpHow?.();
      setTimeout(() => setBtnState("idle"), 1600);
    }, 650);
  };

  return (
    <section id="top" className="max-w-7xl mx-auto px-4 sm:px-6 pt-28 pb-10">
      <div className="lp-hero-panel rounded-[2.25rem] p-6 sm:p-10 lg:p-12 relative overflow-hidden">
        {/* Dotted trail SVG */}
        <svg
          className="hidden lg:block absolute inset-0 w-full h-full pointer-events-none opacity-45"
          viewBox="0 0 1200 520"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M 110 380 C 310 430, 420 120, 620 210 C 790 285, 860 110, 1080 140"
            stroke="var(--lp-accent)"
            strokeWidth="2.5"
            className="lp-dotted-trail"
          />
        </svg>

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Left: Short headline & magnetic CTA */}
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-[11px] font-extrabold uppercase tracking-wider" style={{ background: "var(--lp-card)", borderColor: "var(--lp-border)", color: "var(--lp-accent-text)" }}>
              <Shield size={13} /> FastAPI · Neon PostgreSQL · pgvector
            </div>

            <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.05] lp-heading">
              Ask. It investigates.
            </h1>

            <p className="text-base sm:text-lg leading-relaxed max-w-xl lp-text">
              LedgerSentinel combines an ACID banking ledger with read-only AI investigation tools,
              cited AML policies, and append-only hash-chained audit logs. Humans always approve actions.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <motion.div
                ref={magRef}
                onMouseMove={handleMagMove}
                onMouseLeave={() => {
                  mx.set(0);
                  my.set(0);
                }}
                style={{ x: sx, y: sy }}
              >
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full text-sm font-extrabold lp-accent-btn shadow-lg hover:opacity-95 active:scale-95 transition-all"
                >
                  Open account <ArrowRight size={16} />
                </Link>
              </motion.div>

              <button
                type="button"
                onClick={runPreviewBtn}
                className="inline-flex items-center gap-2 px-5 py-3.5 rounded-full border text-sm font-bold lp-heading hover:opacity-85 active:scale-95 transition-all min-w-[168px] justify-center"
                style={{ background: "var(--lp-card)", borderColor: "var(--lp-border)" }}
              >
                {btnState === "loading" && <Loader2 size={15} className="animate-spin" />}
                {btnState === "done" && <CheckCircle2 size={15} style={{ color: "var(--lp-accent-text)" }} />}
                {btnState === "idle" && "See how it works"}
                {btnState === "loading" && "Loading flow…"}
                {btnState === "done" && "Ready"}
              </button>
            </div>
          </div>

          {/* Right: Glossy shield mascot + Demo investigation window */}
          <div className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-end lg:justify-between gap-3">
              {/* Our own glossy shield mascot SVG */}
              <motion.div
                animate={{ y: [0, -6, 0] }}
                transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
                className="hidden sm:flex items-center gap-3"
              >
                <svg width="64" height="64" viewBox="0 0 64 64" fill="none" aria-label="LedgerSentinel shield mascot">
                  <defs>
                    <linearGradient id="ls-shield-grad" x1="12" y1="6" x2="52" y2="58" gradientUnits="userSpaceOnUse">
                      <stop stopColor="#34D399" />
                      <stop offset="1" stopColor="#059669" />
                    </linearGradient>
                    <linearGradient id="ls-shield-gloss" x1="18" y1="8" x2="38" y2="34" gradientUnits="userSpaceOnUse">
                      <stop stopColor="#FFFFFF" stopOpacity="0.65" />
                      <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M32 6L52 14V29C52 43 43.2 52.7 32 58C20.8 52.7 12 43 12 29V14L32 6Z"
                    fill="url(#ls-shield-grad)"
                  />
                  <path
                    d="M32 10L47 16V27C47 34 44 40 39 45L17 23V16L32 10Z"
                    fill="url(#ls-shield-gloss)"
                  />
                  <circle cx="25.5" cy="29" r="3" fill="#0F172A" />
                  <circle cx="38.5" cy="29" r="3" fill="#0F172A" />
                  <circle cx="26.5" cy="28" r="1" fill="#FFFFFF" />
                  <circle cx="39.5" cy="28" r="1" fill="#FFFFFF" />
                  <path d="M27 37C29 39.2 35 39.2 37 37" stroke="#0F172A" strokeWidth="2.4" strokeLinecap="round" />
                </svg>
                <span className="text-xs font-bold lp-heading">Always read-only.<br /><span className="font-medium lp-text">Humans hold the keys.</span></span>
              </motion.div>

              <span
                className="text-[10px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full border"
                style={{ background: "var(--lp-amber-soft)", color: "var(--lp-amber-text)", borderColor: "var(--lp-amber)" }}
              >
                Demo
              </span>
            </div>

            <div className="lp-card rounded-3xl p-5 sm:p-6 space-y-3">
              <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: "var(--lp-border)" }}>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider lp-text">Investigation Window</p>
                  <p className="text-sm font-extrabold font-mono lp-heading">FL******0017 · US-DEMO</p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase px-2.5 py-1 rounded-full" style={{ background: "var(--lp-accent-soft)", color: "var(--lp-accent-text)" }}>
                  <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: "var(--lp-accent)" }} /> Guarded
                </span>
              </div>

              <div className="space-y-2">
                {DEMO_STEPS.map((s, idx) => (
                  <motion.div
                    key={s.label}
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.15 + idx * 0.12, duration: 0.35, ease: "easeOut" }}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl border text-xs"
                    style={{ background: "var(--lp-card-soft)", borderColor: "var(--lp-border)" }}
                  >
                    <span className="flex items-center gap-2 font-semibold lp-heading truncate">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: s.status === "done" ? "var(--lp-accent)" : "var(--lp-amber)" }}
                      />
                      {s.label}
                    </span>
                    <span className="font-mono text-[10px] shrink-0 lp-text">{s.ms}</span>
                  </motion.div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
