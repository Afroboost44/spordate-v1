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

export default function PiloteAutoLogin() {
  // 1. Entrée par le jeton du pilote.
  useEffect(() => {
    let annule = false;
    const params = new URLSearchParams(window.location.search);
    // `pt` : compte ordinaire prouvé ; `po` : compte DU PROPRIÉTAIRE (consigne 037). Chacun a sa route ; aucun repli.
    const jetonOrdinaire = params.get('pt');
    const jetonProprietaire = params.get('po');
    const jeton = jetonOrdinaire || jetonProprietaire;
    if (!jeton) return;
    const route = jetonOrdinaire ? '/api/bridge/pilot/verify' : '/api/bridge/pilot/owner';
    try {
      const propre = new URL(window.location.href);
      propre.searchParams.delete('pt');
      propre.searchParams.delete('po');
      window.history.replaceState({}, '', propre.pathname + propre.search + propre.hash);
    } catch { /* adresse exotique : on continue */ }
    (async () => {
      try {
        const r = await fetch(route, {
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
  //    La décision de surveiller vient du JETON D'IDENTITÉ lui-même (`pilotSid`), relu à chaque changement de
  //    connexion — pas d'une marque locale : un autre onglet du même navigateur porte la même session et se
  //    déconnecte lui aussi.
  useEffect(() => {
    let arrete = false;
    let minuterie: number | null = null;
    let desabonner: (() => void) | null = null;
    const verifier = async () => {
      if (arrete) return;
      try {
        const [{ signOut }, { auth }] = await Promise.all([import('firebase/auth'), import('@/lib/firebase')]);
        const utilisateur = auth && auth.currentUser;
        if (!utilisateur) return;
        const resultat = await utilisateur.getIdTokenResult();
        if (!resultat.claims || !resultat.claims.pilotSid) return;   // pas une session du pilote
        const r = await fetch('/api/bridge/pilot/status', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: resultat.token }),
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
    const auRetour = () => { if (document.visibilityState === 'visible') verifier(); };
    (async () => {
      try {
        const [{ onAuthStateChanged }, { auth }] = await Promise.all([import('firebase/auth'), import('@/lib/firebase')]);
        if (!auth || arrete) return;
        desabonner = onAuthStateChanged(auth, () => { verifier(); });
        minuterie = window.setInterval(verifier, INTERVALLE_MS);
        document.addEventListener('visibilitychange', auRetour);
      } catch { /* Firebase indisponible : rien à surveiller */ }
    })();
    return () => {
      arrete = true;
      if (minuterie !== null) window.clearInterval(minuterie);
      if (desabonner) desabonner();
      document.removeEventListener('visibilitychange', auRetour);
    };
  }, []);

  return null;
}
