import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { onAuthStateChanged, type User, type UserCredential } from "firebase/auth";
import {
  auth,
  isFirebaseConfigured,
  signInWithGoogle as firebaseSignInWithGoogle,
  signOutUser,
} from "@/lib/firebase";

export interface FirebaseAuthContextValue {
  user: User | null;
  loading: boolean;
  isConfigured: boolean;
  signInWithGoogle: () => Promise<UserCredential>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<FirebaseAuthContextValue>({
  user: null,
  loading: false,
  isConfigured: false,
  signInWithGoogle: async () => {
    throw new Error("Google Sign-In is not configured in this environment.");
  },
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(auth));

  useEffect(() => {
    if (!auth) {
      setUser(null);
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        setUser(nextUser);
        setLoading(false);
      },
      (err) => {
        console.warn("Firebase Auth state listener error:", err);
        setUser(null);
        setLoading(false);
      },
    );

    return () => unsubscribe();
  }, []);

  const signInWithGoogle = useCallback(async () => {
    return firebaseSignInWithGoogle();
  }, []);

  const signOut = useCallback(async () => {
    await signOutUser();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isConfigured: isFirebaseConfigured && Boolean(auth),
        signInWithGoogle,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): FirebaseAuthContextValue {
  return useContext(AuthContext);
}
