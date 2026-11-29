import { useState } from "react";
import { Mail, LogOut, Download } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { supabase, isCloudMirrorConfigured } from "@/lib/supabase";
import { exportArchive, todayISODate } from "@/data/artworkStore";

const fieldCls =
  "w-full bg-transparent border-b border-separator py-2 text-base text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-accent transition-colors";

export function AuthDialog() {
  const { user, authOpen, setAuthOpen, signOut } = useAuth();
  const [email, setEmail] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !email.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: window.location.origin },
      });
      if (err) throw err;
      setOtpSent(true);
      toast.success("Check your email", { description: "We sent a magic link and a 6-digit code." });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !email.trim() || !token.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: token.trim(),
        type: "email",
      });
      if (err) throw err;
      toast.success("Signed in");
      setOtpSent(false);
      setToken("");
      setAuthOpen(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={authOpen} onOpenChange={setAuthOpen}>
      <DialogContent className="max-w-md border-separator rounded-none p-6 md:p-8">
        <DialogHeader className="text-left space-y-2">
          <p className="text-label">{isCloudMirrorConfigured ? "Cloud Showcase" : "Local-First Archive"}</p>
          <DialogTitle className="font-display text-2xl md:text-3xl font-bold tracking-tight">
            {!isCloudMirrorConfigured
              ? "Local-First Archive Mode"
              : user
                ? "Signed in"
                : "Sign in to Publish"}
          </DialogTitle>
          <DialogDescription>
            {!isCloudMirrorConfigured
              ? "Artifacts, voice capsules, and revisit timelines are saved privately in your browser's IndexedDB. Cloud Showcase is not configured in this environment."
              : user
                ? "Your local archive works offline anytime. Publishing shares selected pieces to public links."
                : "Use your email to receive a magic link or 6-digit code. Your local archive stays private."}
          </DialogDescription>
        </DialogHeader>

        {!isCloudMirrorConfigured ? (
          <div className="space-y-4 pt-2">
            <Button
              type="button"
              onClick={async () => {
                try {
                  const text = await exportArchive();
                  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `ara-archive-${todayISODate()}.json`;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                  toast.success("Archive exported");
                } catch (e) {
                  toast.error("Export failed", { description: (e as Error).message });
                }
              }}
              className="w-full rounded-none bg-accent text-accent-foreground text-xs uppercase tracking-widest py-3"
            >
              <Download size={14} className="mr-2" aria-hidden />
              Export Local Archive (.JSON)
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setAuthOpen(false)}
              className="w-full rounded-none border border-separator text-xs uppercase tracking-widest py-3"
            >
              Continue Locally
            </Button>
          </div>
        ) : user ? (
          <div className="space-y-6 pt-2">
            <div className="border border-separator p-4 text-sm">
              <p className="text-label mb-1">Account</p>
              <p className="text-foreground truncate">{user.email}</p>
            </div>
            <Button
              type="button"
              variant="ghost"
              onClick={async () => {
                await signOut();
                toast.success("Signed out");
                setAuthOpen(false);
              }}
              className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground px-0"
            >
              <LogOut size={14} aria-hidden /> Sign out
            </Button>
          </div>
        ) : !supabase ? (
          <p className="text-sm text-muted-foreground pt-2">
            Supabase is not configured in this environment. Local Studio features continue to work offline.
          </p>
        ) : !otpSent ? (
          <form onSubmit={sendOtp} className="space-y-6 pt-2">
            <div className="space-y-1">
              <label htmlFor="auth-email" className="text-label">Email address</label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className={fieldCls}
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button
              type="submit"
              disabled={busy || !email.trim()}
              className="w-full rounded-none bg-accent text-accent-foreground text-xs uppercase tracking-widest py-3"
            >
              <Mail size={14} className="mr-2" aria-hidden />
              {busy ? "Sending…" : "Send magic link / OTP"}
            </Button>
          </form>
        ) : (
          <form onSubmit={verifyOtp} className="space-y-6 pt-2">
            <p className="text-sm text-muted-foreground">
              Sent to <span className="text-foreground">{email}</span>. Click the link in your email or enter the 6-digit code:
            </p>
            <div className="space-y-1">
              <label htmlFor="auth-otp" className="text-label">6-digit code</label>
              <input
                id="auth-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="123456"
                className={fieldCls}
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex items-center gap-4">
              <Button
                type="submit"
                disabled={busy || !token.trim()}
                className="flex-1 rounded-none bg-accent text-accent-foreground text-xs uppercase tracking-widest py-3"
              >
                {busy ? "Verifying…" : "Verify code"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setOtpSent(false);
                  setToken("");
                  setError(null);
                }}
                className="text-xs uppercase tracking-widest text-muted-foreground"
              >
                Back
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
