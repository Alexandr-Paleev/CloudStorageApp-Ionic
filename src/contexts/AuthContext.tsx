import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { User } from '@supabase/supabase-js';
import { authService } from '../services/auth.service';
import { forgetToken as forgetDriveToken } from '../services/googledrive-token';

type AuthContextType = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<{ signedIn: boolean }>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

type AuthProviderProps = {
  children: ReactNode;
};

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  /* Read from the context rather than with useQueryClient, which throws
     without a provider: the cache is the app's, and a test of sign-in alone
     has none. */
  const queryClient = useContext(QueryClientContext);

  useEffect(() => {
    // Subscribe to auth state changes - this will also trigger immediately with current state
    const unsubscribe = authService.onAuthStateChanged((currentUser, event) => {
      /* However it happened — the button, an account deletion, a session
         ended elsewhere. The Drive token was this browser's copy of the
         person's grant, and it outlived them: the next account to sign in
         here was handed it. */
      if (event === 'SIGNED_OUT') {
        forgetDriveToken();
        /* And everything this browser fetched as them. Signing out does not
           reload the page, and a key without the account's id in it, the
           assistants on the account page, showed the next account the
           last one's until it went stale. */
        queryClient?.clear();
      }
      setUser(currentUser);
      setLoading(false);
    });

    return unsubscribe;
  }, [queryClient]);

  const login = async (email: string, password: string) => {
    await authService.login(email, password);
  };

  const register = (email: string, password: string) => authService.register(email, password);

  const logout = async () => {
    await authService.logout();
  };

  const value: AuthContextType = {
    user,
    loading,
    login,
    register,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
