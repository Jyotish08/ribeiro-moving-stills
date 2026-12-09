import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

const navItems = [
  { label: "Wall", path: "/" },
  { label: "Reflections", path: "/drift" },
  { label: "Profile", path: "/about" },
];

interface HeaderProps {
  revealMode?: boolean;
}

export function Header(_: HeaderProps) {
  const { pathname } = useLocation();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0D0E12]/90 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1480px] items-center justify-between gap-4 px-5 sm:px-8 lg:px-12">
        <Link to="/" className="ara-wordmark text-sm text-foreground" aria-label="ARA home">
          ARA
        </Link>

        <nav className="absolute left-1/2 flex -translate-x-1/2 items-center gap-5 sm:gap-9" aria-label="Primary navigation">
          {navItems.map((item) => {
            const active = item.path === "/" ? pathname === "/" : pathname.startsWith(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`text-xs transition-colors sm:text-sm ${
                  active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
          aria-label="Toggle theme"
        >
          {mounted && (theme === "dark" ? <Sun size={15} aria-hidden /> : <Moon size={15} aria-hidden />)}
        </button>
      </div>
    </header>
  );
}
