import { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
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
  const [isVisible, setIsVisible] = useState(!revealMode);
  const [mounted, setMounted] = useState(false);
  const location = useLocation();
  const { theme, setTheme } = useTheme();
  const { user, setAuthOpen } = useAuth();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!revealMode || window.matchMedia("(hover: none)").matches || window.innerWidth < 768) {
      setIsVisible(true);
      return;
    }

    const handleMouseMove = (e: MouseEvent) => {
      setIsVisible(e.clientY < 100);
    };

    window.addEventListener("mousemove", handleMouseMove);
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, [revealMode]);

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark");
  };

  return (
    <header 
      onFocusCapture={() => setIsVisible(true)}
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-500 ${
        isVisible 
          ? 'opacity-100 translate-y-0' 
          : 'opacity-0 -translate-y-full pointer-events-none'
      }`}
    >
      <div className="container-wide relative">
        <div className="flex items-center justify-between h-20 md:h-24">
          {/* Logo */}
          <Link 
            to="/" 
            className="inline-flex items-center gap-2 font-display text-lg font-semibold tracking-tight text-foreground hover:opacity-70 transition-opacity"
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
                    : "text-foreground/80 hover:text-foreground"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {/* Right - Theme Toggle */}
          <div className="hidden md:flex items-center gap-3">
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
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden />
                  <span>Local-First Mode</span>
                </>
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
        <div className="md:hidden fixed inset-0 top-20 bg-background z-40 animate-fade-in">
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
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden />
                  <span>Local-First Mode</span>
                </>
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
  );
}
