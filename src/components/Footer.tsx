import { Link } from "react-router-dom";

interface FooterProps {
  variant?: "default" | "echelon";
}

export function Footer(_props: FooterProps) {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t border-[var(--ara-hairline)] mt-auto">
      <div className="container-wide py-10 md:py-12">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 text-xs text-muted-foreground">
          <div className="flex items-center gap-3">
            <span className="text-foreground font-medium tracking-[-0.02em]">ARA</span>
            <span className="opacity-40">·</span>
            <span>Private browser studio</span>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <Link to="/" className="hover:text-foreground transition-colors duration-150">Wall</Link>
            <Link to="/work" className="hover:text-foreground transition-colors duration-150">Archive</Link>
            <Link to="/rooms" className="hover:text-foreground transition-colors duration-150">Rooms</Link>
            <Link to="/drift" className="hover:text-foreground transition-colors duration-150">Reflections</Link>
            <Link to="/exhibit" className="hover:text-foreground transition-colors duration-150">Curate a View</Link>
            <Link to="/about" className="hover:text-foreground transition-colors duration-150">Profile</Link>
          </div>

          <span className="font-mono-meta text-[11px] opacity-65">© {currentYear}</span>
        </div>
      </div>
    </footer>
  );
}
