import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import Index from "./pages/Index";
import Work from "./pages/Work";
import Project from "./pages/Project";
import Drift from "./pages/Drift";
import About from "./pages/About";
import Contact from "./pages/Contact";
import NotFound from "./pages/NotFound";
import Capture from "./pages/Capture";
import Rooms from "./pages/Rooms";
import RoomView from "./pages/RoomView";
import PublicPiece from "./pages/PublicPiece";
import PublicRoom from "./pages/PublicRoom";
import LogsIndex from "./pages/LogsIndex";
import LogDetail from "./pages/LogDetail";
import Exhibit from "./pages/Exhibit";
import Contexts from "./pages/Contexts";
import Workspace from "./pages/Workspace";
import { AudioQueueProvider } from "./context/AudioQueueContext";
import { AuthProvider } from "./context/AuthContext";
import { AuthProvider as FirebaseAuthProvider } from "./lib/auth";
import { AuthDialog } from "./components/AuthDialog";
import { MemoQueuePlayer } from "./components/MemoQueuePlayer";

const queryClient = new QueryClient();

const App = () => (
  <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <FirebaseAuthProvider>
          <AuthProvider>
          <AudioQueueProvider>
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/work" element={<Work />} />
            <Route path="/work/:id" element={<Project />} />
            <Route path="/archive" element={<Work />} />
            <Route path="/drift" element={<Drift />} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Navigate to="/about" replace />} />
            <Route path="/capture" element={<Capture />} />
            <Route path="/rooms" element={<Rooms />} />
            <Route path="/room/:slug" element={<RoomView />} />
            <Route path="/s/:slug" element={<PublicPiece />} />
            <Route path="/s/room/:slug" element={<PublicRoom />} />
            <Route path="/logs" element={<LogsIndex />} />
            <Route path="/logs/:slug" element={<LogDetail />} />
            <Route path="/exhibit" element={<Exhibit />} />
            <Route path="/contexts" element={<Contexts />} />
            <Route path="/workspace" element={<Workspace />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          <AuthDialog />
          <MemoQueuePlayer />
          </AudioQueueProvider>
          </AuthProvider>
          </FirebaseAuthProvider>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  </ThemeProvider>
);

export default App;
