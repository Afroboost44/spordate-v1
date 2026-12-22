"use client";

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { SquelettePage218 } from '@/components/design218/Squelette218';

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const { isLoggedIn, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !isLoggedIn) {
      router.replace('/login');
    }
  }, [isLoggedIn, loading, router]);

  // Show loading spinner while Firebase is initializing
  // 252 — plus d'écran d'attente plein : la forme de la page s'affiche tout de suite (squelette
  // au nouveau design) ; la redirection vers /login, elle, est inchangée.
  if (loading || !isLoggedIn) {
    return <SquelettePage218 />;
  }

  return <>{children}</>;
}
