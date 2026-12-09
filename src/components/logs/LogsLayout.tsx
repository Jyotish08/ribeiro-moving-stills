import { useEffect, type ReactNode } from "react";
import { Link } from "react-router-dom";

export function LogsLayout({
  backTo,
  rightAction,
  children,
}: {
  backTo: { label: string; to: string };
  rightAction?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    document.documentElement.classList.add("logs-route");
    return () => document.documentElement.classList.remove("logs-route");
  }, []);

  return (
    <div className="min-h-screen bg-white text-[#111111]">
      <header className="fixed inset-x-0 top-0 z-50 border-b border-[#EAEAEA] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1120px] items-center justify-between gap-4 px-6">
          <Link to={backTo.to} className="text-sm text-[#666666] hover:text-[#111111]">{backTo.label}</Link>
          {rightAction}
        </div>
      </header>
      <main className="pb-24">{children}</main>
    </div>
  );
}
