import { useEffect, type ReactNode } from "react";
import { Link } from "react-router-dom";

interface LogsLayoutProps {
  children: ReactNode;
  backTo?: { label: string; to: string };
  rightAction?: ReactNode;
}

export function LogsLayout({
  children,
  backTo = { label: "← ARA", to: "/" },
  rightAction,
}: LogsLayoutProps) {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("logs-route");
    return () => {
      root.classList.remove("logs-route");
    };
  }, []);

  return (
    <div
      className="min-h-screen w-full bg-[#FFFFFF] text-[#111111] antialiased selection:bg-[#111111] selection:text-[#FFFFFF]"
      style={{
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        cursor: "auto",
      }}
    >
      {/* Zero-chrome whisper-quiet navigation */}
      <header className="w-full max-w-[960px] mx-auto px-6 pt-8 pb-2 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link
            to={backTo.to}
            className="text-sm text-[#666666] hover:text-[#111111] transition-colors tracking-[-0.01em]"
          >
            {backTo.label}
          </Link>
        </div>
        {rightAction && <div className="flex items-center gap-2">{rightAction}</div>}
      </header>

      <main className="w-full pb-32">{children}</main>
    </div>
  );
}
