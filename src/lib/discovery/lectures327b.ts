/**
 * 327b — LECTURES DE DISCOVERY EN PARALLÈLE, MÊMES FILTRES DE SÉCURITÉ.
 *
 * Avant : les lectures partaient l'une après l'autre (profils, puis blocages, puis likes/passes, puis
 * réservations confirmées, puis activités, puis partenaires) : ~6 allers-retours sous le voile du pont.
 * Maintenant : les lectures INDÉPENDANTES partent ensemble dès le début (blocages, likes/passes,
 * réservations confirmées) ; activités puis partenaires dépendent des réservations et restent après.
 *
 * Ce qui NE change PAS (prouvé par tests/design218/r327b-lectures.test.ts contre une copie de l'ancien code) :
 *  - les filtres et leur ORDRE : soi-même exclu -> blocages mutuels -> déjà likés/passés -> cercle
 *    « participants » -> (préférences, appliquées ensuite par la page) ;
 *  - les règles d'échec : blocages en échec = aucun blocage connu (comme avant) ; likes/passes en échec = pas
 *    de filtre (comme avant) ; cercle « participants » en échec = AUCUN profil (fermé, comme avant) ;
 *    lecture des profils en échec = l'erreur remonte à la page (comme avant).
 * Seul le moment où les requêtes partent change. Module PUR (lecteurs injectés) : aucun import Firebase.
 */
import { continuerPagination273 } from './preferences273';
import { extractSwipedUids, type SwipedDoc } from './swipedUids';

export interface Doc327b { id: string; data: Record<string, unknown> }
export interface Page327b { docs: Doc327b[]; curseur: unknown }

export interface Lecteurs327b {
  /** Une page de profils `onboardingComplete == true` (curseur null = 1re page). */
  pageProfils(curseur: unknown | null): Promise<Page327b>;
  blocagesMutuels(uid: string): Promise<Set<string>>;
  likes(uid: string): Promise<SwipedDoc[]>;
  passes(uid: string): Promise<SwipedDoc[]>;
  /** Réservations `status == confirmed` (limite 500, comme avant). */
  reservationsConfirmees(): Promise<Array<{ userId?: unknown; activityId?: unknown }>>;
  activite(activityId: string): Promise<Array<{ partnerId?: unknown }>>;
  partenaire(partnerId: string): Promise<Array<{ includeInDiscovery?: unknown }>>;
  avertir?(message: string, err?: unknown): void;
}

export interface Options327b {
  uid: string;
  /** « Revoir les profils passés » : les passes ne sont pas lues (les likes restent filtrés). */
  revoirPasses: boolean;
  /** discoveryMode === 'participants-only' ET le membre n'est pas admin. */
  participantsSeulement: boolean;
}

export type Profil327b = Record<string, unknown> & { uid: string };

const sansRejetNonTraite = <T,>(p: Promise<T>): Promise<T> => { p.catch(() => {}); return p; };

export async function profilsVisibles327b(l: Lecteurs327b, o: Options327b): Promise<Profil327b[]> {
  const avertir = l.avertir || (() => {});
  // 1) Les lectures indépendantes partent TOUT DE SUITE (même requêtes qu'avant).
  const blocagesP = sansRejetNonTraite(l.blocagesMutuels(o.uid));
  const likesP = sansRejetNonTraite(l.likes(o.uid));
  const passesP = o.revoirPasses ? null : sansRejetNonTraite(l.passes(o.uid));
  const reservationsP = o.participantsSeulement ? sansRejetNonTraite(l.reservationsConfirmees()) : null;

  // 2) Les profils, page par page (au plus 4, comme avant). Un échec ici remonte à la page.
  const profils: Profil327b[] = [];
  let curseur: unknown | null = null;
  for (let page = 1; ; page++) {
    const p = await l.pageProfils(curseur);
    for (const d of p.docs) {
      const data = d.data;
      if (data.uid !== o.uid && d.id !== o.uid) profils.push({ ...data, uid: d.id });
    }
    if (!continuerPagination273(p.docs.length, page)) break;
    curseur = p.curseur;
  }

  // 3) Blocages mutuels (échec = ensemble vide, non bloquant, comme avant).
  const blocages = await blocagesP.catch((err) => {
    avertir('[Discovery] getMutualBlockSet failed (non-blocking, defaulting empty)', err);
    return new Set<string>();
  });
  let visibles = profils.filter((u) => !blocages.has(u.uid));

  // 4) Déjà likés / passés (échec = pas de filtre, comme avant).
  try {
    const [likes, passes] = await Promise.all([likesP, passesP ?? Promise.resolve(null)]);
    const balayes = extractSwipedUids(likes, passes ?? []);
    if (balayes.size > 0) visibles = visibles.filter((u) => !balayes.has(u.uid));
  } catch (err) {
    avertir('[Discovery] swiped filter failed (non-blocking, all profiles shown):', err);
  }

  // 5) Cercle « participants » (échec = AUCUN profil, fermé, comme avant).
  if (reservationsP) {
    try {
      const reservations = await reservationsP;
      const parMembre = new Map<string, Set<string>>();
      const activites = new Set<string>();
      for (const r of reservations) {
        if (r.userId && r.activityId) {
          const uid = r.userId as string; const aid = r.activityId as string;
          const s = parMembre.get(uid) ?? new Set<string>();
          s.add(aid); parMembre.set(uid, s); activites.add(aid);
        }
      }
      const activiteVersPartenaire = new Map<string, string>();
      await Promise.all([...activites].map(async (aid) => {
        for (const a of await l.activite(aid)) if (a.partnerId) activiteVersPartenaire.set(aid, a.partnerId as string);
      }));
      const partenaires = new Set(activiteVersPartenaire.values());
      const accordPartenaire = new Map<string, boolean>();
      await Promise.all([...partenaires].map(async (pid) => {
        for (const p of await l.partenaire(pid)) accordPartenaire.set(pid, p.includeInDiscovery !== false);
      }));
      const eligibles = new Set<string>();
      parMembre.forEach((acts, uid) => {
        for (const aid of acts) {
          const pid = activiteVersPartenaire.get(aid);
          if (pid && accordPartenaire.get(pid) === true) { eligibles.add(uid); break; }
        }
      });
      visibles = visibles.filter((u) => eligibles.has(u.uid));
    } catch (err) {
      avertir('[Discovery] participants-only filter failed (fermé, aucun profil):', err);
      visibles = [];
    }
  }
  return visibles;
}
