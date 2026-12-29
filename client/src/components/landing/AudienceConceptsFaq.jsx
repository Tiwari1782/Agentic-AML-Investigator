import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useMotionValue, useSpring } from "framer-motion";
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { AUDIENCES, CONCEPTS, FAQS } from "./landingData";
import { LiquidHeartButton } from "./LandingMicros";

function AudienceArt({ id }) {
  const accent = "var(--lp-accent)";
  const soft = "var(--lp-accent-soft)";
  return (
    <svg width="88" height="88" viewBox="0 0 88 88" fill="none" aria-hidden="true">
      <rect x="8" y="8" width="72" height="72" rx="22" fill={soft} />
      {id === "analysts" && (
        <>
          <circle cx="40" cy="40" r="16" stroke={accent} strokeWidth="4" />
          <path d="M52 52L64 64" stroke={accent} strokeWidth="4" strokeLinecap="round" />
          <circle cx="40" cy="40" r="5" fill={accent} />
        </>
      )}
      {id === "compliance" && (
        <>
          <rect x="26" y="22" width="36" height="44" rx="8" stroke={accent} strokeWidth="4" />
          <path d="M35 38H53M35 48H47" stroke={accent} strokeWidth="4" strokeLinecap="round" />
        </>
      )}
      {id === "students" && (
        <>
          <ellipse cx="44" cy="30" rx="18" ry="7" stroke={accent} strokeWidth="4" />
          <path d="M26 30V44C26 48 34 51 44 51C54 51 62 48 62 44V30" stroke={accent} strokeWidth="4" />
          <path d="M26 44V58C26 62 34 65 44 65C54 65 62 62 62 58V44" stroke={accent} strokeWidth="4" />
        </>
      )}
      {id === "engineers" && (
        <>
          <circle cx="30" cy="44" r="7" fill={accent} />
          <circle cx="58" cy="30" r="7" stroke={accent} strokeWidth="4" />
          <circle cx="58" cy="58" r="7" stroke={accent} strokeWidth="4" />
          <path d="M37 41L52 33M37 47L52 55" stroke={accent} strokeWidth="3.5" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

function VelocityTiltCard({ title, tag, desc }) {
  const ref = useRef(null);
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const srx = useSpring(rx, { stiffness: 260, damping: 20 });
  const sry = useSpring(ry, { stiffness: 260, damping: 20 });

  const onMove = (e) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    ry.set(((e.clientX - r.left) / r.width - 0.5) * 9);
    rx.set(-((e.clientY - r.top) / r.height - 0.5) * 9);
  };

  return (
    <motion.div
      ref={ref}
      onMouseMove={onMove}
      onMouseLeave={() => {
        rx.set(0);
        ry.set(0);
      }}
      style={{ rotateX: srx, rotateY: sry, transformPerspective: 900 }}
      className="lp-card rounded-3xl p-5 space-y-2 will-change-transform"
    >
      <span
        className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full inline-block"
        style={{ background: "var(--lp-accent-soft)", color: "var(--lp-accent-text)" }}
      >
        {tag}
      </span>
      <h3 className="text-sm font-extrabold lp-heading">{title}</h3>
      <p className="text-xs leading-relaxed lp-text">{desc}</p>
    </motion.div>
  );
}

export default function AudienceConceptsFaq() {
  const [audIdx, setAudIdx] = useState(0);
  const [openFaq, setOpenFaq] = useState(0);
  const aud = AUDIENCES[audIdx];

  return (
    <>
      {/* Who it's for — connected capsule carousel */}
      <section id="audience" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <p className="text-[11px] font-extrabold uppercase tracking-widest" style={{ color: "var(--lp-accent-text)" }}>
              Who it&apos;s for
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight lp-heading">
              Built for people who check the proof.
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAudIdx((i) => (i - 1 + AUDIENCES.length) % AUDIENCES.length)}
              className="w-10 h-10 rounded-full border flex items-center justify-center lp-heading active:scale-95"
              style={{ background: "var(--lp-card)", borderColor: "var(--lp-border)" }}
              aria-label="Previous audience"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => setAudIdx((i) => (i + 1) % AUDIENCES.length)}
              className="w-10 h-10 rounded-full border flex items-center justify-center lp-heading active:scale-95"
              style={{ background: "var(--lp-card)", borderColor: "var(--lp-border)" }}
              aria-label="Next audience"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {AUDIENCES.map((a, i) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setAudIdx(i)}
              className="px-4 py-2 rounded-full border text-xs font-bold transition-all"
              style={
                i === audIdx
                  ? { background: "var(--lp-accent)", color: "#FFFFFF", borderColor: "var(--lp-accent)" }
                  : { background: "var(--lp-card)", color: "var(--lp-heading)", borderColor: "var(--lp-border)" }
              }
            >
              {a.title}
            </button>
          ))}
        </div>

        <div className="lp-card rounded-[2rem] p-6 sm:p-10">
          <AnimatePresence mode="wait">
            <motion.div
              key={aud.id}
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -18 }}
              transition={{ duration: 0.25, ease: "easeInOut" }}
              className="flex flex-col sm:flex-row items-start sm:items-center gap-6"
            >
              <AudienceArt id={aud.id} />
              <div className="space-y-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full" style={{ background: "var(--lp-accent-soft)", color: "var(--lp-accent-text)" }}>
                  {aud.tag}
                </span>
                <h3 className="text-2xl font-extrabold lp-heading">{aud.title}</h3>
                <p className="text-sm sm:text-base max-w-2xl lp-text leading-relaxed">{aud.summary}</p>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

      {/* DBMS & AI Concepts */}
      <section id="concepts" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-8">
        <div className="max-w-2xl space-y-2">
          <p className="text-[11px] font-extrabold uppercase tracking-widest" style={{ color: "var(--lp-accent-text)" }}>
            DBMS &amp; AI concepts
          </p>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight lp-heading">
            Real database engineering under the hood.
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {CONCEPTS.map((c) => (
            <VelocityTiltCard key={c.title} {...c} />
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="max-w-4xl mx-auto px-4 sm:px-6 py-16 space-y-8">
        <div className="text-center space-y-2">
          <p className="text-[11px] font-extrabold uppercase tracking-widest" style={{ color: "var(--lp-accent-text)" }}>
            FAQ
          </p>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight lp-heading">
            Honest answers.
          </h2>
        </div>

        <div className="space-y-3">
          {FAQS.map((f, i) => {
            const open = openFaq === i;
            return (
              <div key={f.q} className="lp-card rounded-3xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaq(open ? -1 : i)}
                  aria-expanded={open}
                  className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left"
                >
                  <span className="text-sm font-extrabold lp-heading">{f.q}</span>
                  <ChevronDown
                    size={16}
                    className={`shrink-0 transition-transform duration-200 lp-text ${open ? "rotate-180" : ""}`}
                  />
                </button>
                <AnimatePresence initial={false}>
                  {open && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.22 }}
                      className="overflow-hidden"
                    >
                      <p className="px-6 pb-5 text-sm leading-relaxed lp-text">{f.a}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </section>

      {/* Closing CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-20 pt-6">
        <div className="lp-hero-panel rounded-[2.25rem] p-8 sm:p-12 text-center space-y-5">
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight lp-heading">
            Ready to inspect the ledger?
          </h2>
          <p className="text-sm sm:text-base max-w-xl mx-auto lp-text">
            Create a synthetic customer account or log in to explore the live ACID ledger, AI Command Center, and Policy Knowledge Center.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/register"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-extrabold lp-accent-btn shadow-md hover:opacity-90 active:scale-95 transition-all"
            >
              Open account <ArrowRight size={16} />
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center px-6 py-3 rounded-full border text-sm font-bold lp-heading hover:opacity-85 active:scale-95 transition-all"
              style={{ background: "var(--lp-card)", borderColor: "var(--lp-border)" }}
            >
              Log in
            </Link>
            <LiquidHeartButton />
          </div>
        </div>
      </section>
    </>
  );
}
