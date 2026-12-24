'use client';

/**
 * Pont « une seule clé » — connexion automatique à l'arrivée. V387
 *
 * Un membre connecté sur afroboost.com clique « Spordateur » ; afroboost émet un
 * jeton court et redirige vers /rencontre?t=… Ce composant l'échange contre une
 * session Firebase, sans que le membre ait à saisir quoi que ce soit.
 *
 * LE JETON EST RETIRÉ DE L'URL IMMÉDIATEMENT, avant même l'appel réseau : il
 * transite par la barre d'adresse, donc il finirait sinon dans l'historique du
 * navigateur, dans les favoris et dans l'en-tête Referer des ressources tierces.
 * Un échange raté ne le remet pas : le jeton est à usage unique de toute façon.
 *
 * ÉCHEC = PARCOURS NORMAL. Jeton expiré, déjà utilisé, ou pont non configuré :
 * on ne fait rien de plus et Spordate affiche son login habituel. Un accès
 * direct à /rencontre sans jeton n'est jamais perturbé — ce composant sort
 * immédiatement s'il n'y a pas de `?t=`.
 *
 * L'onboarding n'est PAS géré ici : `AuthContext` route déjà tout compte
 * fraîchement créé vers /onboard/prompts. Un membre venu d'afroboost, dont le
 * compte Firebase vient d'être créé, y arrive donc naturellement.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * OÙ ATTERRIT-ON ? (SPORDATE_DIRECT_DISCOVERY)
 * ─────────────────────────────────────────────────────────────────────────
 * Jusqu'ici : NULLE PART. Ce composant ouvrait la session et rendait `null` —
 * le membre restait donc sur la page où il était arrivé, c'est-à-dire la
 * LANDING. Il devait ensuite cliquer « Rejoindre », traverser /activities, et
 * enfin trouver les Rencontres. Quatre écrans pour une promesse d'un clic.
 *
 * `signInWithCustomToken` ne passe NI par `login`, NI par `signup`, NI par
 * `loginWithGoogle` : les `router.push('/activities')` de `AuthContext` ne le
 * concernent pas. Il n'existait donc aucune destination pour ce chemin — ce
 * n'est pas une redirection à corriger, c'est une destination à écrire.
 *
 * DESTINATION : `/discovery`. L'accès n'y demande RIEN d'autre qu'une session
 * (`AuthGuard`) : `onboardingComplete` filtre les profils AFFICHÉS, pas
 * l'entrée. Un membre sans profil voit donc les cartes immédiatement, et
 * complétera le sien quand il le voudra. C'est le minimum demandé, et l'audit
 * confirme qu'aucun champ n'est obligatoire pour arriver là.
 *
 * DERRIÈRE UN DRAPEAU : `NEXT_PUBLIC_SPORDATE_DIRECT_DISCOVERY`. Absent ou
 * « false » -> comportement d'AVANT, au caractère près : la session s'ouvre et
 * rien ne bouge. Le lot est donc INACTIF à la livraison, et s'active en posant
 * la variable.
 *
 * ⚠️ CE DRAPEAU EST LU AU BUILD, PAS À L'EXÉCUTION. `NEXT_PUBLIC_*` est inliné
 * par Next.js dans le bundle : le changer exige un REDÉPLOIEMENT (~4 min), il
 * ne se bascule pas à chaud comme un drapeau Mongo côté afroboost. Le dire
 * autrement serait mentir sur le coût du rollback. Deux voies de retour, donc :
 * remettre la variable à « false » et redéployer, ou `git revert` de ce commit
 * — dans les deux cas, aucune donnée n'est touchée et rien n'est à migrer.
 *
 * CE QUE CE LOT NE TOUCHE PAS : la signature du jeton, l'anti-rejeu, la
 * recherche ou la création du compte, les rôles, les profils, les crédits.
 * Une seule chose change : où l'on arrive.
 */
import { useEffect } from 'react';
import { destinationApresPont, drapeauActif, EN_MODE_INTEGRE } from '@/lib/bridge/destination';
import { cheminNextSur } from '@/lib/bridge/destinationNext';
import { memoriserOrigine, viderPile } from '@/lib/bridge/retourOrigine';
import { noterEntree } from '@/lib/duo259/entree326';

/** La destination, décidée par une fonction PURE et éprouvée à part. */
const DESTINATION = destinationApresPont({
  directDiscovery: drapeauActif(process.env.NEXT_PUBLIC_SPORDATE_DIRECT_DISCOVERY),
  basePath: process.env.NEXT_PUBLIC_BASE_PATH,
});

/** Lève le voile posé par le script inline du `layout`. Idempotent. */
function leverLeVoile() {
  try {
    document.documentElement.removeAttribute('data-pont-afroboost');
  } catch {
    /* document indisponible : rien à lever */
  }
}

/**
 * 318 — le voile continue sur la page d'arrivée (marque posée juste avant le `replace`, lue par le script inline du
 * layout). Il ne se lève que lorsque la page n'a plus aucun squelette (session ouverte, profils lus) : le membre passe
 * de l'écran SporDate à la vraie page, sans squelette gris entre les deux. Jamais plus de 8 s (garde-fou).
 */
const MARQUE_SUITE = 'sd318-pont-suite';
const SELECTEUR_SQUELETTE = '.d218-squelette, .d218-squelette-page';
export function poserSuiteDuVoile() {
  try { sessionStorage.setItem(MARQUE_SUITE, '1'); } catch { /* stockage indisponible : la page d'arrivée s'affiche normalement */ }
}
// 330 : dans le cadre de l'espace (attribut posé par le script du layout), 20 s au lieu de 8 (jamais de gris).
export function leverQuandPret(doc: Document = document, delaiMaxMs = doc.documentElement.hasAttribute('data-cadre-330') ? 20000 : 8000): () => void {
  let calmes = 0;
  const debut = Date.now();
  const minuteur = setInterval(() => {
    let squelette = true;
    try { squelette = !!doc.querySelector(SELECTEUR_SQUELETTE); } catch { squelette = false; }
    calmes = squelette ? 0 : calmes + 1;
    if (calmes >= 2 || Date.now() - debut >= delaiMaxMs) {
      clearInterval(minuteur);
      try { doc.documentElement.removeAttribute('data-pont-afroboost'); } catch { /* rien à lever */ }
    }
  }, 100);
  return () => clearInterval(minuteur);
}

/**
 * 327 — PAGE PRÉPARÉE PAR LE NAVIGATEUR (« prerender », demandé par l'espace Afroboost) : tout le passage (jeton, session,
 * page des profils) se fait AVANT le toucher ; au toucher, la page prête s'affiche d'un coup, sans aucun écran d'attente.
 * Le navigateur peut oublier, à l'affichage, ce que la page préparée a rangé pour l'onglet (sessionStorage) : on garde
 * l'adresse de retour (252) et la pile, et on les remet à l'affichage. Rien d'autre ne change.
 */
const CLES_ONGLET_327 = ['rencontre-retour-origine', 'rencontre-pile'];
export function garderOngletApresPrerendu(doc: Document = document, stockage: Storage | null = typeof sessionStorage === 'undefined' ? null : sessionStorage): void {
  try {
    if (!stockage || !(doc as Document & { prerendering?: boolean }).prerendering) return;
    doc.addEventListener('prerenderingchange', () => {
      try {
        // relu au dernier moment (la page d'arrivée a pu les écrire après le montage)
        const vus: Record<string, string> = (doc as unknown as { __onglet327?: Record<string, string> }).__onglet327 || {};
        for (const k of CLES_ONGLET_327) { const v = vus[k]; if (v !== undefined && stockage.getItem(k) === null) stockage.setItem(k, v); }
      } catch { /* stockage indisponible */ }
    }, { once: true });
    const noter = () => {
      try {
        const vus: Record<string, string> = {};
        for (const k of CLES_ONGLET_327) { const v = stockage.getItem(k); if (v !== null) vus[k] = v; }
        (doc as unknown as { __onglet327?: Record<string, string> }).__onglet327 = vus;
      } catch { /* rien */ }
    };
    noter();
    const t = setInterval(() => { if (!(doc as Document & { prerendering?: boolean }).prerendering) { clearInterval(t); return; } noter(); }, 250);
  } catch { /* rien */ }
}

/**
 * 327 — Le jeton du passage ne sert qu'une fois. Si une page préparée par le navigateur l'a déjà servi, le serveur répond
 * 409 « already_used » avec l'empreinte de l'adresse du TITULAIRE du jeton. On ne continue vers la destination que si la
 * session déjà ouverte est EXACTEMENT celle de ce titulaire. Session d'un autre compte : déconnexion, login habituel.
 * Toute autre erreur, ou aucune empreinte : comportement d'avant (voile levé, aucune redirection).
 */
export async function empreinteAdresse(email: string): Promise<string> {
  const octets = new TextEncoder().encode(String(email || '').trim().toLowerCase());
  const h = await crypto.subtle.digest('SHA-256', octets);
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
type Session327 = { email?: string | null } | null;
/** 'meme' = session du titulaire ; 'autre' = session d'un autre compte ; 'aucune'. PURE (hors empreinte). */
export async function sessionDuTitulaire(utilisateur: Session327, sujet: string): Promise<'meme' | 'autre' | 'aucune'> {
  if (!utilisateur) return 'aucune';
  if (!sujet || !/^[0-9a-f]{64}$/.test(sujet) || !utilisateur.email) return 'autre';
  return (await empreinteAdresse(utilisateur.email)) === sujet ? 'meme' : 'autre';
}
async function sessionCourante(delaiMs = 3000) {
  const [{ onAuthStateChanged, signOut }, { auth }] = await Promise.all([import('firebase/auth'), import('@/lib/firebase')]);
  if (!auth) return { utilisateur: null as Session327, deconnecter: async () => {} };
  const utilisateur: Session327 = auth.currentUser || await new Promise<Session327>((ok) => {
    const t = setTimeout(() => { arret(); ok(null); }, delaiMs);
    const arret = onAuthStateChanged(auth, (u) => { clearTimeout(t); arret(); ok(u); });
  });
  return { utilisateur, deconnecter: async () => { try { await signOut(auth); } catch { /* rien */ } } };
}

/**
 * 327 (revue de sécurité) — PAGE PRÉPARÉE SANS JETON. L'espace Afroboost fait préparer `/rencontre/discovery?pont327=1`
 * (aucun jeton dans l'adresse). Pendant la préparation, RIEN n'est échangé ni ouvert : on regarde seulement si la session
 * Rencontre DÉJÀ ouverte sur l'appareil est celle du membre (empreinte de son adresse, rangée par l'espace pour l'onglet).
 *   - même membre : la page se prépare normalement (zéro écran au toucher) ;
 *   - sinon : l'écran SporDate reste posé (voile) ; rien n'est montré d'un autre compte.
 * Le jeton n'est remis qu'au TOUCHER (vraie navigation), par le stockage de l'onglet ; il n'est échangé qu'APRÈS
 * l'affichage de la page (prerenderingchange). Session d'un autre compte : déconnexion avant toute chose.
 */
export const MARQUE_PASSAGE_327 = 'sd327-passage';
export const MARQUE_MEMBRE_327 = 'sd327-membre';
export function lirePassage327(stockage: Storage | null = typeof sessionStorage === 'undefined' ? null : sessionStorage): { t: string; next: string | null } | null {
  try {
    if (!stockage) return null;
    const brut = stockage.getItem(MARQUE_PASSAGE_327); stockage.removeItem(MARQUE_PASSAGE_327);
    const j = JSON.parse(brut || 'null');
    if (!j || typeof j.t !== 'string' || !j.t || j.t.length > 4096) return null;
    return { t: j.t, next: typeof j.next === 'string' ? j.next : null };
  } catch { return null; }
}
export function attendreAffichage(doc: Document = document): Promise<void> {
  if (!(doc as Document & { prerendering?: boolean }).prerendering) return Promise.resolve();
  return new Promise((ok) => doc.addEventListener('prerenderingchange', () => ok(), { once: true }));
}

export default function BridgeAutoLogin() {
  useEffect(() => {
    let annule = false;
    if (EN_MODE_INTEGRE) { memoriserOrigine(process.env.NEXT_PUBLIC_BASE_PATH || ''); viderPile(); } // 252 : nouvelle entrée
    garderOngletApresPrerendu(); // 327
    // 326 — repère d'entrée « depuis l'espace » (aiguillage d'affichage seulement, voir lib/duo259/entree326).
    if (EN_MODE_INTEGRE) noterEntree();

    const params = new URLSearchParams(window.location.search);
    const mode327 = params.get('pont327') === '1';
    const jetonAdresse = params.get('t');
    if (!jetonAdresse && !mode327) {
      if (document.documentElement.getAttribute('data-pont-afroboost') === 'suite') return leverQuandPret();
      leverLeVoile();
      return;
    }

    try {
      const propre = new URL(window.location.href);
      propre.searchParams.delete('t');
      window.history.replaceState({}, '', propre.pathname + propre.search + propre.hash);
    } catch {
      /* si l'URL est exotique, on continue quand même l'échange */
    }

    (async () => {
      // 327 : session déjà ouverte = celle du membre ? (lecture seule, aucun échange)
      let dejaLeMembre = false;
      let arreterLevee: (() => void) | null = null;
      if (mode327) {
        try {
          const empreinte = sessionStorage.getItem(MARQUE_MEMBRE_327) || '';
          const { utilisateur } = await sessionCourante();
          dejaLeMembre = !!empreinte && (await sessionDuTitulaire(utilisateur, empreinte)) === 'meme';
        } catch { dejaLeMembre = false; }
        if (dejaLeMembre && !annule) arreterLevee = leverQuandPret();
      }
      // Le jeton n'est JAMAIS échangé pendant la préparation : on attend que la page soit réellement affichée.
      await attendreAffichage();
      if (annule) return;
      const passage = jetonAdresse ? { t: jetonAdresse, next: params.get('next') } : lirePassage327();
      if (!passage) { if (!dejaLeMembre) leverLeVoile(); return; }
      const cible = cheminNextSur(passage.next, process.env.NEXT_PUBLIC_BASE_PATH) || DESTINATION;
      const ici = () => { try { return cible === window.location.pathname; } catch { return false; } };
      try {
        const r = await fetch('/api/bridge/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ t: passage.t }),
        });
        if (annule) { leverLeVoile(); return; }
        if (!r.ok) {
          // REJEU seulement (409 already_used + empreinte du titulaire) : on continue si la session ouverte est la sienne.
          if (r.status === 409) {
            let corps: { error?: unknown; sujet?: unknown } | null = null;
            try { corps = await r.json(); } catch { corps = null; }
            const sujet = corps && corps.error === 'already_used' && typeof corps.sujet === 'string' ? corps.sujet : '';
            if (sujet && cible && !annule) {
              try {
                const { utilisateur, deconnecter } = await sessionCourante();
                const verdict = await sessionDuTitulaire(utilisateur, sujet);
                if (verdict === 'meme' && !annule) { if (dejaLeMembre && ici()) return; poserSuiteDuVoile(); window.location.replace(cible); return; }
                if (verdict === 'autre') { if (arreterLevee) arreterLevee(); await deconnecter(); }   // jamais le compte d'un autre
              } catch { /* comportement d'avant */ }
            }
          }
          leverLeVoile(); return;
        }

        const data = await r.json();
        if (data && data.needs_activation) {
          if (annule) { leverLeVoile(); return; }
          const base = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '');
          poserSuiteDuVoile(); // 318
          window.location.replace(`${base}/activer`);
          return;
        }
        const token = data && data.token;
        if (!token || annule) { leverLeVoile(); return; }

        const [{ signInWithCustomToken, signOut }, { auth }] = await Promise.all([
          import('firebase/auth'),
          import('@/lib/firebase'),
        ]);
        if (!auth || annule) { leverLeVoile(); return; }
        // 327 : la page déjà prête est celle du membre (même adresse que le jeton vérifié) : rien à recharger.
        const actuel = auth.currentUser && auth.currentUser.email ? auth.currentUser.email.trim().toLowerCase() : '';
        const titulaire = data && typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
        if (dejaLeMembre && actuel && titulaire && actuel === titulaire && ici()) return;
        if (actuel && titulaire && actuel !== titulaire) { if (arreterLevee) arreterLevee(); await signOut(auth); }
        await signInWithCustomToken(auth, token);
        if (annule || !cible) { leverLeVoile(); return; }
        // 327 (P2) : déjà sur la page d'arrivée (la garde d'accès a attendu sous le voile) -> pas de 2e chargement ;
        // la session ouverte fait apparaître la page, le voile se lève quand elle est prête.
        if (ici()) { if (!arreterLevee) leverQuandPret(); return; }
        poserSuiteDuVoile(); // 318 : l'écran SporDate continue sur la page d'arrivée
        window.location.replace(cible);
      } catch {
        /* silencieux : le login normal de Spordate prend le relais */
        leverLeVoile();
      }
    })();

    return () => { annule = true; };
  }, []);

  return null;
}
