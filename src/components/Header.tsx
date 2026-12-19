import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Globe, Menu, Moon, Sun, X } from "lucide-react";
import { useTheme } from "next-themes";
import { useAuth } from "@/context/AuthContext";
import { GoogleAuthMenu } from "@/components/GoogleAuthMenu";
import { useArtworks } from "@/data/artworkStore";
import { isCloudMirrorConfigured } from "@/lib/supabase";
import { cn } from "@/lib/utils";

interface HeaderProps {
  revealMode?: boolean;
}

export function Header({ revealMode: _revealMode = false }: HeaderProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const location = useLocation();
  const { theme, setTheme } = useTheme();
  const { user, setAuthOpen } = useAuth();
  const artworks = useArtworks();

  useEffect(() => {
    setMounted(true);
  }, []);

  const navItems = [
    { label: "Wall", path: "/" },
    { label: "Workspace", path: "/workspace" },
    { label: "Archive", path: "/work" },
    { label: "Contexts", path: "/contexts" },
    { label: "Reflections", path: "/drift" },
    { label: "Profile", path: "/about" },
    { label: "Logs", path: "/logs" },
  ];

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark");
  };

  return (
    <header className="sticky top-0 z-50 w-full bg-background/90 backdrop-blur-md text-foreground border-b border-[var(--ara-hairline)]">
      <div className="container-wide">
        <div className="flex items-center justify-between h-14 md:h-16 gap-4">
          {/* Left: Wordmark */}
          <Link
            to="/"
            className="ara-wordmark text-base tracking-[-0.02em] text-foreground hover:opacity-75 transition-opacity duration-150"
          >
            ARA
          </Link>

          {/* Center: Clean single-row navigation */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Primary">
            {navItems.map((item) => {
              const active =
                item.path === "/"
                  ? location.pathname === "/"
                  : location.pathname.startsWith(item.path);
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={cn(
                    "text-xs transition-opacity duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]",
                    active ? "text-foreground opacity-100" : "text-foreground opacity-60 hover:opacity-100",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
            {artworks.length > 0 && (
              <Link
                to="/exhibit"
                className={cn(
                  "text-xs transition-opacity duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]",
                  location.pathname === "/exhibit"
                    ? "text-foreground opacity-100"
                    : "text-foreground opacity-55 hover:opacity-100",
                )}
              >
                Curate a View
              </Link>
            )}
          </nav>

          {/* Right: Quiet studio status & theme toggle */}
          <div className="hidden md:flex items-center gap-3">
            <GoogleAuthMenu variant="header" />

            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs text-foreground opacity-60 hover:opacity-100 transition-opacity duration-150"
            >
              {!isCloudMirrorConfigured ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-foreground/70" aria-hidden />
                  <span>Local</span>
                </>
              ) : (
                <>
                  <Globe size={13} aria-hidden />
                  <span>{user ? "Showcase" : "Sign in"}</span>
                </>
              )}
            </button>

            <span className="h-3.5 w-px bg-[var(--ara-hairline)]" aria-hidden />

            <button
              type="button"
              onClick={toggleTheme}
              aria-pressed={theme === "dark"}
              aria-label="Toggle theme"
              className="inline-flex items-center gap-1.5 text-xs text-foreground opacity-60 hover:opacity-100 transition-opacity duration-150"
            >
              {mounted && (theme === "dark" ? <Sun size={13} aria-hidden /> : <Moon size={13} aria-hidden />)}
              <span>{mounted ? (theme === "dark" ? "Dark" : "Paper") : "Dark"}</span>
            </button>
          </div>

          {/* Mobile controls */}
          <div className="md:hidden flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-pressed={theme === "dark"}
              aria-label="Toggle theme"
              className="inline-flex items-center gap-1 text-xs text-foreground opacity-70 hover:opacity-100"
            >
              {mounted && (theme === "dark" ? <Sun size={14} aria-hidden /> : <Moon size={14} aria-hidden />)}
            </button>
            <button
              type="button"
              className="p-1.5 -mr-1.5 text-foreground"
              onClick={() => setIsMenuOpen((v) => !v)}
              aria-label="Toggle menu"
            >
              {isMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Navigation */}
      {isMenuOpen && (
        <div className="md:hidden fixed inset-0 top-14 bg-background z-40 animate-overlay-enter border-t border-[var(--ara-hairline)]">
          <nav className="container-wide py-10 flex flex-col gap-6" aria-label="Mobile navigation">
            {navItems.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                onClick={() => setIsMenuOpen(false)}
                className="text-2xl font-medium tracking-[-0.03em] text-foreground"
              >
                {item.label}
              </Link>
            ))}
            {artworks.length > 0 && (
              <Link
                to="/exhibit"
                onClick={() => setIsMenuOpen(false)}
                className="text-2xl font-medium tracking-[-0.03em] text-muted-foreground hover:text-foreground"
              >
                Curate a View
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                setIsMenuOpen(false);
                setAuthOpen(true);
              }}
              className="text-left text-xs text-muted-foreground hover:text-foreground pt-4 border-t border-[var(--ara-hairline)]"
            >
              {!isCloudMirrorConfigured ? "Local storage & export" : user ? "Showcase account" : "Sign in to publish"}
            </button>
            <GoogleAuthMenu variant="mobile" onAction={() => setIsMenuOpen(false)} />
          </nav>
        </div>
      )}
    </header>
  );
}
