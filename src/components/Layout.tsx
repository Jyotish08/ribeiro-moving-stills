import { ReactNode } from "react";
import { Header } from "./Header";
import { Footer } from "./Footer";
import { useAudioQueue } from "@/context/AudioQueueContext";

interface LayoutProps {
  children: ReactNode;
  hideFooter?: boolean;
  noPadding?: boolean;
  showEchelonFooter?: boolean;
  headerRevealMode?: boolean;
  hideHeader?: boolean;
}

export function Layout({ 
  children, 
  hideFooter = false, 
  noPadding = false,
  showEchelonFooter = false,
  headerRevealMode = false,
  hideHeader = false,
}: LayoutProps) {
  const { piece } = useAudioQueue();
  return (
    <div className={`min-h-screen flex flex-col ${piece ? "pb-24" : ""}`}>
      {!hideHeader && <Header revealMode={headerRevealMode} />}
      <main className="flex-1">
        {children}
      </main>
      {!hideFooter && (
        <Footer variant={showEchelonFooter ? "echelon" : "default"} />
      )}
    </div>
  );
}
