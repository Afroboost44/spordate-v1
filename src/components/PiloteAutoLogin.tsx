'use client';

/**
 * PILOTE AFROBOOST — entrée « compte ordinaire prouvé », et fermeture de la session du pilote.
 *
 * À CÔTÉ de `BridgeAutoLogin`, qui n'est pas modifié. Ce composant ne réagit qu'au paramètre `pt=` (le jeton du
 * pilote) : il le retire de l'adresse, l'échange auprès de `/api/bridge/pilot/verify`, puis ouvre la session.
 * Un jeton refusé ne tente JAMAIS le pont historique : la page reste telle quelle (connexion normale de Rencontre).
 *
 * Tant que l'onglet porte une session ouverte par le pilote, il demande régulièrement si elle l'est encore
 * (`/api/bridge/pilot/status`). Si Afroboost l'a fermée (déconnexion unique), CET appareil se déconnecte.
 * Les autres appareils du compte ne sont pas concernés.
 */
import { useEffect } from 'react';
import { destinationApresPont, drapeauActif } from '@/lib/bridge/destination';

const CLE = 'spordate_pilote_sid';
const INTERVALLE_MS = 60_000;

const DESTINATION = destinationApresPont({
  directDiscovery: drapeauActif(process.env.NEXT_PUBLIC_SPORDATE_DIRECT_DISCOVERY),
  basePath: process.env.NEXT_PUBLIC_BASE_PATH,
});

function sidGarde(): string {
  try { return window.sessionStorage.getItem(CLE) || ''; } catch { return ''; }
}

export default function PiloteAutoLogin() {
  // 1. Entrée par le jeton du pilote.
  useEffect(() => {
    let annule = false;
    const params = new URLSearchParams(window.location.search);
    const jeton = params.get('pt');
    if (!jeton) return;
    try {
      const propre = new URL(window.location.href);
      propre.searchParams.delete('pt');
      window.history.replaceState({}, '', propre.pathname + propre.search + propre.hash);
    } catch { /* adresse exotique : on continue */ }
    (async () => {
      try {
        const r = await fetch('/api/bridge/pilot/verify', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: jeton }),
        });
        if (!r.ok || annule) return;                           // refus : rien d'autre n'est tenté
        const data = await r.json();
        if (!data || !data.token || !data.sid || annule) return;
        const [{ signInWithCustomToken }, { auth }] = await Promise.all([import('firebase/auth'), import('@/lib/firebase')]);
        if (!auth || annule) return;
        await signInWithCustomToken(auth, data.token);
        try { window.sessionStorage.setItem(CLE, String(data.sid)); } catch { /* stockage indisponible */ }
        if (!annule && DESTINATION) window.location.replace(DESTINATION);
      } catch { /* silencieux : la connexion normale de Rencontre reste disponible */ }
    })();
    return () => { annule = true; };
  }, []);

  // 2. La session ouverte par le pilote est-elle encore ouverte ? Sinon, cet appareil se déconnecte.
  useEffect(() => {
    if (!sidGarde()) return;
    let arrete = false;
    const verifier = async () => {
      if (arrete || !sidGarde()) return;
      try {
        const [{ signOut }, { auth }] = await Promise.all([import('firebase/auth'), import('@/lib/firebase')]);
        const utilisateur = auth && auth.currentUser;
        if (!utilisateur) return;
        const idToken = await utilisateur.getIdToken();
        const r = await fetch('/api/bridge/pilot/status', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }),
        });
        if (!r.ok) return;                                     // on ne déconnecte jamais sur une panne
        const etat = await r.json();
        if (etat && etat.pilote === true && etat.open === false) {
          try { window.sessionStorage.removeItem(CLE); } catch { /* stockage indisponible */ }
          await signOut(auth);
          const base = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '');
          window.location.replace(`${base}/`);
        }
      } catch { /* panne passagère : on réessaiera */ }
    };
    const minuterie = window.setInterval(verifier, INTERVALLE_MS);
    const auRetour = () => { if (document.visibilityState === 'visible') verifier(); };
    document.addEventListener('visibilitychange', auRetour);
    verifier();
    return () => { arrete = true; window.clearInterval(minuterie); document.removeEventListener('visibilitychange', auRetour); };
  }, []);

  return null;
}
