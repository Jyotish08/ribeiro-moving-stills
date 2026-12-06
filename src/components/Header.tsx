import { useState, useEffect, useRef, useCallback } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Menu, X, Sun, Moon, Mic, Globe } from "lucide-react";
import { useTheme } from "next-themes";
import { useAuth } from "@/context/AuthContext";
import { isCloudMirrorConfigured } from "@/lib/supabase";
import { Button } from "./ui/button";

const navItems = [
  { label: "Projects", path: "/work" },
  { label: "Rooms", path: "/rooms" },
  { label: "Drift", path: "/drift" },
  { label: "About", path: "/about" },
];

interface HeaderProps {
  revealMode?: boolean;
}

export function Header({ revealMode = false }: HeaderProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const heroBandRef = useRef<HTMLDivElement>(null);
  const heroWordmarkRef = useRef<HTMLButtonElement>(null);
  const navBrandRef = useRef<HTMLAnchorElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const { user, setAuthOpen } = useAuth();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    let rafId = 0;

    const updateScroll = () => {
      const heroEl = heroBandRef.current;
      const wordmarkEl = heroWordmarkRef.current;
      const navBrandEl = navBrandRef.current;
      const heroHeight = heroEl ? Math.max(heroEl.offsetHeight, 1) : 160;
      const progress = Math.min(1, Math.max(0, window.scrollY / heroHeight));

      if (wordmarkEl) {
        const scale = 1 - 0.18 * progress;
        const translateY = -28 * progress;
        const opacity = 1 - progress;
        wordmarkEl.style.transform = `translate3d(0, ${translateY}px, 0) scale(${scale})`;
        wordmarkEl.style.opacity = String(opacity);
      }

      if (navBrandEl) {
        navBrandEl.style.opacity = String(progress);
        navBrandEl.style.transform = `translate3d(0, ${(1 - progress) * 8}px, 0)`;
        navBrandEl.style.pointerEvents = progress > 0.05 ? "auto" : "none";
      }
    };

    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        updateScroll();
      });
    };

    updateScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [revealMode]);

  const handleBrandClick = useCallback(
    (e: React.MouseEvent) => {
      if (window.scrollY > 0) {
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: "smooth" });
        if (location.pathname !== "/") {
          navigate("/");
        }
      }
    },
    [location.pathname, navigate],
  );

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark");
  };

  return (
    <>
      {/* Monumental Hero Band (compact baseline, GPU-composited collapse on scroll) */}
      <div
        ref={heroBandRef}
        className="w-full bg-background text-foreground border-b border-separator overflow-hidden"
      >
        <div className="container-wide pt-3 pb-1 md:pt-4 md:pb-1 flex items-center justify-center">
          <button
            ref={heroWordmarkRef}
            type="button"
            onClick={handleBrandClick}
            aria-label="ARA — scroll to top"
            className="font-display text-[clamp(4.5rem,16vw,13rem)] font-bold tracking-tighter leading-[0.82] select-none will-change-transform origin-center cursor-pointer focus:outline-none"
          >
            ARA
          </button>
        </div>
      </div>

      {/* Theme-Aware Sticky Navbar */}
      <header className="sticky top-0 z-50 w-full bg-background text-foreground border-b border-separator">
        <div className="container-wide relative">
          <div className="flex items-center justify-between h-16 md:h-20">
            {/* Compact Docked Brand Mark (continuous scroll-scrubbed handoff) */}
            <Link
              ref={navBrandRef}
              to="/"
              onClick={handleBrandClick}
              style={{ opacity: 0, transform: "translate3d(0, 8px, 0)", pointerEvents: "none" }}
              className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight will-change-transform hover:opacity-70"
            >
              <span>ARA</span>
              <span className="text-[10px] font-sans uppercase tracking-widest text-muted-foreground border border-separator px-1.5 py-0.5">
                RESEAR
              </span>
            </Link>

            {/* Desktop Navigation - Centered */}
            <nav className="hidden md:flex items-center gap-10 absolute left-1/2 -translate-x-1/2">
              {navItems.map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`text-xs font-sans tracking-widest uppercase transition-all duration-300 hover:tracking-[0.2em] ${
                    location.pathname === item.path
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </nav>

            {/* Right - Theme Toggle & Actions */}
            <div className="hidden md:flex items-center gap-3">
              <Button asChild variant="ghost" size="sm" className="text-xs text-muted-foreground hover:text-foreground">
                <Link to="/logs">Logs</Link>
              </Button>
              <Button asChild variant="ghost" size="sm" className="text-xs">
                <Link to="/capture"><Mic aria-hidden /> Quick Spark</Link>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setAuthOpen(true)}
                className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-2"
              >
              {!isCloudMirrorConfigured ? (
                <span className="inline-flex items-center gap-1.5 border border-separator px-2 py-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-foreground" aria-hidden />
                  <span>Local-First Mode</span>
                </span>
              ) : (
                <>
                  <Globe size={13} aria-hidden />
                  <span>{user ? "Showcase" : "Sign in to Publish"}</span>
                </>
              )}
            </Button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-pressed={theme === "dark"}
              className="inline-flex items-center gap-1.5 px-2 py-1 text-xs uppercase tracking-widest text-foreground/70 hover:text-foreground transition-colors"
              aria-label="Toggle theme"
            >
              {mounted && (theme === "dark" ? <Sun size={14} aria-hidden /> : <Moon size={14} aria-hidden />)}
              <span>{mounted ? (theme === "dark" ? "DARK" : "PAPER") : "DARK"}</span>
            </button>
          </div>

          {/* Mobile Menu Button */}
          <div className="md:hidden flex items-center gap-2">
            <Button asChild variant="ghost" size="sm" className="text-xs px-2 text-muted-foreground hover:text-foreground">
              <Link to="/logs" onClick={() => setIsMenuOpen(false)}>Logs</Link>
            </Button>
            <Button asChild variant="ghost" size="sm" className="text-xs px-2">
              <Link to="/capture" onClick={() => setIsMenuOpen(false)}><Mic aria-hidden /> Quick Spark</Link>
            </Button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-pressed={theme === "dark"}
              className="inline-flex items-center gap-1 px-2 py-1 text-[10px] uppercase tracking-widest text-foreground/70 hover:text-foreground transition-colors"
              aria-label="Toggle theme"
            >
              {mounted && (theme === "dark" ? <Sun size={14} aria-hidden /> : <Moon size={14} aria-hidden />)}
              <span>{mounted ? (theme === "dark" ? "DARK" : "PAPER") : "DARK"}</span>
            </button>
            <button
              className="p-2 -mr-2 text-foreground"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              aria-label="Toggle menu"
            >
              {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Navigation */}
      {isMenuOpen && (
        <div className="md:hidden fixed inset-0 top-16 bg-background z-40 animate-fade-in">
          <nav className="container-wide py-12 flex flex-col gap-8">
            {navItems.map((item, index) => (
              <Link
                key={item.path}
                to={item.path}
                onClick={() => setIsMenuOpen(false)}
                className="text-4xl font-display text-foreground animate-fade-in-up"
                style={{ animationDelay: `${index * 0.1}s` }}
              >
                {item.label}
              </Link>
            ))}
            <button
              type="button"
              onClick={() => {
                setIsMenuOpen(false);
                setAuthOpen(true);
              }}
              className="text-left text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground pt-4 inline-flex items-center gap-2"
            >
              {!isCloudMirrorConfigured ? (
                <span className="inline-flex items-center gap-1.5 border border-separator px-2 py-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-foreground" aria-hidden />
                  <span>Local-First Mode</span>
                </span>
              ) : user ? (
                "Showcase account"
              ) : (
                "Sign in to Publish"
              )}
            </button>
          </nav>
        </div>
      )}
    </header>
    </>
  );
}
