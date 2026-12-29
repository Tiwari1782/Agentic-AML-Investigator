import { useContext, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Menu, Moon, Search, ShieldCheck, Sun, X } from "lucide-react";
import { ThemeContext } from "../../context/ThemeContext";
import { NAV_LINKS, SEARCH_INDEX } from "./landingData";

export default function LandingNavbar({ activeSection, onJump }) {
  const { isDarkMode, toggleTheme } = useContext(ThemeContext);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [squash, setSquash] = useState(0);

  const matches = query.trim()
    ? SEARCH_INDEX.filter((item) => item.label.toLowerCase().includes(query.toLowerCase()))
    : SEARCH_INDEX.slice(0, 5);

  const handleTheme = () => {
    setSquash((s) => s + 1);
    toggleTheme();
  };

  return (
    <header className="fixed top-3 left-0 right-0 z-50 px-3 sm:px-6">
      <div className="max-w-7xl mx-auto lp-glass-nav rounded-full px-3 sm:px-5 h-16 flex items-center justify-between gap-2">
        {/* Logo */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          className="flex items-center gap-2 shrink-0"
        >
          <span
            className="w-9 h-9 rounded-full flex items-center justify-center shadow-sm"
            style={{ background: "var(--lp-accent)", color: "#fff" }}
          >
            <ShieldCheck size={18} />
          </span>
          <span className="font-extrabold text-sm sm:text-base tracking-tight lp-heading">
            Fortress<span style={{ color: "var(--lp-accent-text)" }}>Ledger</span>
          </span>
        </a>

        {/* Centered links with gliding pill */}
        <nav className="hidden lg:flex items-center gap-1 p-1 rounded-full" style={{ background: "var(--lp-card-soft)" }} aria-label="Landing sections">
          {NAV_LINKS.map((link) => {
            const active = activeSection === link.id;
            return (
              <button
                key={link.id}
                type="button"
                onClick={() => onJump(link.id)}
                className="relative px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors whitespace-nowrap"
                style={{ color: active ? "var(--lp-heading)" : "var(--lp-text)" }}
              >
                {active && (
                  <motion.span
                    layoutId="lp-nav-pill"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-full shadow-sm"
                    style={{ background: "var(--lp-card)", border: "1px solid var(--lp-border)" }}
                  />
                )}
                <span className="relative z-10">{link.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right actions */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Expanding search */}
          <div className="relative">
            <motion.div
              animate={{ width: searchOpen ? 200 : 38 }}
              transition={{ type: "spring", stiffness: 350, damping: 30 }}
              className="hidden sm:flex items-center h-9 rounded-full border overflow-hidden px-2.5 gap-2"
              style={{ background: "var(--lp-card)", borderColor: "var(--lp-border)" }}
            >
              <button
                type="button"
                onClick={() => setSearchOpen((o) => !o)}
                aria-label="Toggle section search"
                className="shrink-0 lp-heading"
              >
                <Search size={15} />
              </button>
              {searchOpen && (
                <input
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
                  placeholder="Jump to…"
                  className="w-full text-xs bg-transparent outline-none lp-heading"
                />
              )}
            </motion.div>

            <AnimatePresence>
              {searchOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.96 }}
                  style={{ transformOrigin: "top right" }}
                  className="hidden sm:block absolute right-0 top-11 w-64 lp-card rounded-2xl p-2 z-50"
                >
                  {matches.map((m) => (
                    <button
                      key={m.label}
                      type="button"
                      onMouseDown={() => {
                        onJump(m.target);
                        setQuery("");
                        setSearchOpen(false);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold hover:opacity-80 transition-opacity lp-heading"
                      style={{ background: "transparent" }}
                    >
                      {m.label}
                    </button>
                  ))}
                  {matches.length === 0 && (
                    <p className="px-3 py-2 text-xs lp-text">No matching section.</p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Theme toggle with squash */}
          <motion.button
            key={squash}
            type="button"
            onClick={handleTheme}
            initial={squash ? { scaleX: 1.25, scaleY: 0.72 } : false}
            animate={{ scaleX: 1, scaleY: 1 }}
            transition={{ type: "spring", stiffness: 520, damping: 18 }}
            className="w-9 h-9 rounded-full border flex items-center justify-center lp-heading"
            style={{ background: "var(--lp-card)", borderColor: "var(--lp-border)" }}
            aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
          >
            {isDarkMode ? <Sun size={16} /> : <Moon size={16} />}
          </motion.button>

          <Link
            to="/login"
            className="hidden sm:inline-flex px-3.5 py-2 rounded-full text-xs font-bold lp-heading hover:opacity-75 transition-opacity"
          >
            Log in
          </Link>
          <Link
            to="/register"
            className="px-3.5 sm:px-4 py-2 rounded-full text-xs font-extrabold lp-accent-btn shadow-sm hover:opacity-90 active:scale-95 transition-all whitespace-nowrap"
          >
            Open account
          </Link>

          {/* Mobile origin-aware menu */}
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className="lg:hidden w-9 h-9 rounded-full border flex items-center justify-center lp-heading"
            style={{ background: "var(--lp-card)", borderColor: "var(--lp-border)" }}
            aria-label="Toggle navigation menu"
          >
            {menuOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: -8 }}
            style={{ transformOrigin: "top right" }}
            className="lg:hidden mt-2 max-w-sm ml-auto lp-card rounded-3xl p-3 space-y-1"
          >
            {NAV_LINKS.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => {
                  onJump(link.id);
                  setMenuOpen(false);
                }}
                className="w-full text-left px-4 py-2.5 rounded-2xl text-sm font-bold lp-heading"
              >
                {link.label}
              </button>
            ))}
            <div className="pt-2 border-t flex gap-2" style={{ borderColor: "var(--lp-border)" }}>
              <Link
                to="/login"
                onClick={() => setMenuOpen(false)}
                className="flex-1 text-center py-2.5 rounded-full border text-xs font-bold lp-heading"
                style={{ borderColor: "var(--lp-border)" }}
              >
                Log in
              </Link>
              <Link
                to="/register"
                onClick={() => setMenuOpen(false)}
                className="flex-1 text-center py-2.5 rounded-full text-xs font-extrabold lp-accent-btn"
              >
                Open account
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
