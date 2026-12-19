import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type Auth,
  type UserCredential,
} from "firebase/auth";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

function isPresent(value: string | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("your_") || lower.startsWith("your-") || lower.includes("placeholder")) {
    return false;
  }
  return true;
}

export const isFirebaseConfigured: boolean =
  isPresent(firebaseConfig.apiKey) &&
  isPresent(firebaseConfig.authDomain) &&
  isPresent(firebaseConfig.projectId) &&
  isPresent(firebaseConfig.appId);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let googleProvider: GoogleAuthProvider | null = null;

if (isFirebaseConfigured) {
  try {
    app =
      getApps().length > 0
        ? getApp()
        : initializeApp({
            apiKey: firebaseConfig.apiKey!.trim(),
            authDomain: firebaseConfig.authDomain!.trim(),
            projectId: firebaseConfig.projectId!.trim(),
            appId: firebaseConfig.appId!.trim(),
          });
    auth = getAuth(app);
    googleProvider = new GoogleAuthProvider();
    googleProvider.setCustomParameters({ prompt: "select_account" });
  } catch (err) {
    console.warn("Firebase Auth initialization skipped:", err);
    app = null;
    auth = null;
    googleProvider = null;
  }
}

export { auth, googleProvider };

export async function signInWithGoogle(): Promise<UserCredential> {
  if (!auth || !googleProvider) {
    throw new Error("Google Sign-In is not configured in this environment.");
  }

  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === "auth/popup-blocked") {
      throw new Error(
        "The sign-in popup was blocked by your browser. Please allow popups for this site and try again.",
      );
    }
    if (code === "auth/unauthorized-domain") {
      throw new Error(
        "This domain is not authorized for Google Sign-In. Add it in Firebase Console → Authentication → Settings → Authorized domains.",
      );
    }
    if (code === "auth/popup-closed-by-user") {
      throw new Error("Sign-in window closed before completing sign-in.");
    }
    throw err instanceof Error ? err : new Error("Google Sign-In failed. Please try again.");
  }
}

export async function signOutUser(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}
