import { useEffect, useState } from "react";
import "../styles/landing.css";
import { REAL_TECH_STACK } from "../components/landing/landingData";
import { CornerDotStrip, LandingSkeleton } from "../components/landing/LandingMicros";
import LandingNavbar from "../components/landing/LandingNavbar";
import LandingHero from "../components/landing/LandingHero";
import HowItWorksSection from "../components/landing/HowItWorksSection";
import WhatYouCanAskSection from "../components/landing/WhatYouCanAskSection";
import NormalizationSection from "../components/landing/NormalizationSection";
import AudienceConceptsFaq from "../components/landing/AudienceConceptsFaq";

export default function Landing() {
  const [ready, setReady] = useState(false);
  const [activeSection, setActiveSection] = useState("how");

  // Brief skeleton handoff after the global Loader (Loader itself stays unchanged).
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 260);
    return () => clearTimeout(t);
  }, []);

  const jumpTo = (id) => {
    setActiveSection(id);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  useEffect(() => {
    if (!ready) return;
    const ids = ["how", "ask", "schema", "concepts", "faq"];
    const obs = new IntersectionObserver(
      (entries) => {
        const vis = entries.find((e) => e.isIntersecting);
        if (vis?.target?.id) setActiveSection(vis.target.id);
      },
      { rootMargin: "-35% 0px -50% 0px" }
    );
    ids.forEach((id) => {
      const node = document.getElementById(id);
      if (node) obs.observe(node);
    });
    return () => obs.disconnect();
  }, [ready]);

  return (
    <div className="landing-scope overflow-x-hidden">
      <LandingNavbar activeSection={activeSection} onJump={jumpTo} />

      {!ready ? (
        <LandingSkeleton />
      ) : (
        <main>
          <LandingHero onJumpHow={() => jumpTo("how")} />

          {/* Framed tech strip with corner dots */}
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
            <CornerDotStrip>
              <p className="text-[10px] font-extrabold uppercase tracking-widest text-center mb-5 lp-text">
                Built with real, verified technologies
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {REAL_TECH_STACK.map((t) => (
                  <div
                    key={t.name}
                    className="rounded-2xl border px-3.5 py-2.5 text-center"
                    style={{ background: "var(--lp-card-soft)", borderColor: "var(--lp-border)" }}
                  >
                    <p className="text-xs font-extrabold lp-heading">{t.name}</p>
                    <p className="text-[10px] font-mono lp-text">{t.role}</p>
                  </div>
                ))}
              </div>
            </CornerDotStrip>
          </section>

          <HowItWorksSection />
          <WhatYouCanAskSection />
          <NormalizationSection />
          <AudienceConceptsFaq />
        </main>
      )}
    </div>
  );
}
