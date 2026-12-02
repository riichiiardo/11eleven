import { createContext } from "react";

export type AuthValue = {
  isLoading: boolean;
  isAuthenticated: boolean;
  needsPasswordRotation: boolean;
  cacheUserId: string | null;
  sessionDelayed: boolean;
  signIn: (credentials: { email: string; password?: string }) => Promise<void>;
  signUp: (credentials: { email: string; password: string }) => Promise<void>;
  signOut: () => Promise<void>;
};

export const AuthContext = createContext<AuthValue | null>(null);
