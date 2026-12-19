import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

function GoogleMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("h-3.5 w-3.5 shrink-0", className)}
      fill="none"
      aria-hidden="true"
    >
      <path
        fill="currentColor"
        d="M21.35 11.1H12v2.92h5.36c-.23 1.25-.94 2.3-2 3.01v2.5h3.23c1.89-1.74 2.76-4.3 2.76-7.23 0-.42-.04-.82-.1-1.2Z"
      />
      <path
        fill="currentColor"
        d="M12 22c2.7 0 4.96-.9 6.62-2.43l-3.23-2.5c-.9.6-2.04.96-3.39.96-2.61 0-4.82-1.76-5.61-4.13H3.05v2.58A9.99 9.99 0 0 0 12 22Z"
      />
      <path
        fill="currentColor"
        d="M6.39 13.9a5.98 5.98 0 0 1 0-3.8V7.52H3.05a9.99 9.99 0 0 0 0 8.96l3.34-2.58Z"
      />
      <path
        fill="currentColor"
        d="M12 5.97c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.95 2.98 14.7 2 12 2A9.99 9.99 0 0 0 3.05 7.52l3.34 2.58C7.18 7.73 9.39 5.97 12 5.97Z"
      />
    </svg>
  );
}

function UserAvatar({
  photoURL,
  name,
  email,
  size = "sm",
}: {
  photoURL: string | null;
  name: string | null;
  email: string | null;
  size?: "sm" | "md";
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photoURL]);

  const initial = (name?.trim() || email?.trim() || "?").charAt(0).toUpperCase();
  const dims = size === "md" ? "h-8 w-8 text-xs" : "h-5 w-5 text-[10px]";

  if (photoURL && !imgFailed) {
    return (
      <img
        src={photoURL}
        alt={name || email || "Account"}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={cn(dims, "rounded-full object-cover border border-[var(--ara-hairline-hi)] shrink-0")}
      />
    );
  }

  return (
    <span
      className={cn(
        dims,
        "inline-flex items-center justify-center rounded-full border border-[var(--ara-hairline-hi)] bg-secondary text-foreground font-medium shrink-0",
      )}
      aria-hidden="true"
    >
      {initial}
    </span>
  );
}

interface GoogleAuthMenuProps {
  variant?: "header" | "mobile";
  onAction?: () => void;
}

export function GoogleAuthMenu({ variant = "header", onAction }: GoogleAuthMenuProps) {
  const { user, loading, isConfigured, signInWithGoogle, signOut } = useAuth();
  const [busy, setBusy] = useState(false);

  const handleSignIn = async () => {
    if (busy || !isConfigured) return;
    setBusy(true);
    try {
      await signInWithGoogle();
      onAction?.();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Google Sign-In failed.";
      if (!message.toLowerCase().includes("closed before completing")) {
        toast.error("Sign in failed", { description: message });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await signOut();
      toast.success("Signed out");
      onAction?.();
    } catch (err) {
      toast.error("Sign out failed", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return null;
  }

  if (!isConfigured) {
    if (variant === "mobile") {
      return (
        <p className="text-xs text-muted-foreground pt-4 border-t border-[var(--ara-hairline)]">
          Google Sign-In not configured (local-first mode active).
        </p>
      );
    }
    return null;
  }

  if (variant === "mobile") {
    if (!user) {
      return (
        <button
          type="button"
          onClick={handleSignIn}
          disabled={busy}
          className="inline-flex items-center gap-2 text-left text-xs text-foreground/80 hover:text-foreground pt-4 border-t border-[var(--ara-hairline)] disabled:opacity-50 transition-opacity"
        >
          <GoogleMark />
          <span>{busy ? "Signing in…" : "Sign in with Google"}</span>
        </button>
      );
    }

    return (
      <div className="pt-4 border-t border-[var(--ara-hairline)] space-y-3">
        <div className="flex items-center gap-3">
          <UserAvatar photoURL={user.photoURL} name={user.displayName} email={user.email} size="md" />
          <div className="min-w-0">
            {user.displayName && (
              <p className="text-sm font-medium text-foreground truncate">{user.displayName}</p>
            )}
            {user.email && (
              <p className="text-xs text-muted-foreground truncate">{user.email}</p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          disabled={busy}
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50 transition-opacity"
        >
          <LogOut size={13} aria-hidden />
          <span>Sign out</span>
        </button>
      </div>
    );
  }

  if (!user) {
    return (
      <button
        type="button"
        onClick={handleSignIn}
        disabled={busy}
        className="inline-flex items-center gap-1.5 text-xs text-foreground opacity-65 hover:opacity-100 disabled:opacity-40 transition-opacity duration-150 whitespace-nowrap"
      >
        <GoogleMark />
        <span>{busy ? "Signing in…" : "Sign in with Google"}</span>
      </button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Account menu"
          className="inline-flex items-center gap-2 text-xs text-foreground opacity-80 hover:opacity-100 transition-opacity duration-150 focus-visible:outline-none"
        >
          <UserAvatar photoURL={user.photoURL} name={user.displayName} email={user.email} size="sm" />
          <span className="max-w-[120px] truncate">{user.displayName || user.email}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="w-60 rounded-md border border-[var(--ara-hairline-hi)] bg-popover p-2 text-popover-foreground shadow-none"
      >
        <div className="flex items-center gap-2.5 px-2 py-2">
          <UserAvatar photoURL={user.photoURL} name={user.displayName} email={user.email} size="md" />
          <div className="min-w-0">
            <p className="text-xs font-medium text-foreground truncate">
              {user.displayName || "Signed in"}
            </p>
            {user.email && (
              <p className="text-[11px] text-muted-foreground truncate">{user.email}</p>
            )}
          </div>
        </div>
        <DropdownMenuSeparator className="my-1 bg-[var(--ara-hairline)]" />
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault();
            void handleSignOut();
          }}
          disabled={busy}
          className="cursor-pointer gap-2 rounded-sm px-2 py-1.5 text-xs text-muted-foreground focus:bg-secondary focus:text-foreground"
        >
          <LogOut size={13} aria-hidden />
          <span>Sign out</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
