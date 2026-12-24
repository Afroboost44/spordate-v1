"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { SquelettePage218 } from '@/components/design218/Squelette218';

/**
 * 327 (P2) — Pendant le voile du pont Afroboost (html[data-pont-afroboost]), le passage est en train d'ouvrir la
 * session : la garde ATTEND au lieu de renvoyer vers /login (sinon une 2e page se charge sous le voile).
 * Attendre ne donne AUCUN accès : la page protégée n'est rendue qu'une fois connecté. Le voile levé (échec de
 * l'échange) ou ATTENTE_PONT_MS écoulés : retour au comportement d'avant, /login.
 */
export const ATTENTE_PONT_MS = 8000;
export function voileDuPontPose(doc: Document | null = typeof document === 'undefined' ? null : document): boolean {
  try { return !!doc && doc.documentElement.hasAttribute('data-pont-afroboost'); } catch { return false; }
}
export function decisionGarde(etat: { loading: boolean; isLoggedIn: boolean; attentePont: boolean }): 'contenu' | 'attendre' | 'login' {
  if (etat.isLoggedIn && !etat.loading) return 'contenu';
  if (etat.loading || etat.attentePont) return 'attendre';
  return 'login';
}
/** Rappelle `fin` quand le voile est levé ou après `delaiMs`. Renvoie l'arrêt. */
export function surFinDuVoile(doc: Document, fin: () => void, delaiMs = ATTENTE_PONT_MS): () => void {
  let fait = false;
  const finir = () => { if (fait) return; fait = true; try { obs.disconnect(); } catch { /* rien */ } clearTimeout(t); fin(); };
  const obs = new MutationObserver(() => { if (!voileDuPontPose(doc)) finir(); });
  obs.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-pont-afroboost'] });
  const t = setTimeout(finir, delaiMs);
  if (!voileDuPontPose(doc)) finir();
  return () => { fait = true; try { obs.disconnect(); } catch { /* rien */ } clearTimeout(t); };
}

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const { isLoggedIn, loading } = useAuth();
  const router = useRouter();
  const [attentePont, setAttentePont] = useState(() => voileDuPontPose());

  useEffect(() => {
    if (!attentePont) return undefined;
    return surFinDuVoile(document, () => setAttentePont(false));
  }, [attentePont]);

  useEffect(() => {
    if (decisionGarde({ loading, isLoggedIn, attentePont }) === 'login') {
      router.replace('/login');
    }
  }, [isLoggedIn, loading, attentePont, router]);

  // Show loading spinner while Firebase is initializing
  // 252 — plus d'écran d'attente plein : la forme de la page s'affiche tout de suite (squelette
  // au nouveau design) ; la redirection vers /login, elle, est inchangée.
  if (loading || !isLoggedIn) {
    return <SquelettePage218 />;
  }

  return <>{children}</>;
}
