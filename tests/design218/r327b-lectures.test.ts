/**
 * 327b — Exécution : npx tsx tests/design218/r327b-lectures.test.ts
 * Les lectures de Discovery partent en parallèle, mais les FILTRES DE SÉCURITÉ sont IDENTIQUES à avant :
 * on compare, sur 3 000 cas tirés au hasard (échecs compris), le nouveau module à une COPIE FIDÈLE de
 * l'ancien code séquentiel (page.tsx à 275d1ac, loadFirestoreProfiles, jusqu'aux préférences exclues).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { profilsVisibles327b, type Lecteurs327b, type Options327b, type Page327b } from '../../src/lib/discovery/lectures327b';
import { continuerPagination273, TAILLE_PAGE_273 } from '../../src/lib/discovery/preferences273';
import { extractSwipedUids } from '../../src/lib/discovery/swipedUids';

let ok = 0, ko = 0;
const v = (l: string, c: boolean) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`); } };

// ── COPIE FIDÈLE DE L'ANCIEN CODE (séquentiel), sur les mêmes lecteurs ──
async function avant(l: Lecteurs327b, o: Options327b) {
  const firestoreUsers: Array<Record<string, unknown> & { uid: string }> = [];
  let dernier: unknown | null = null;
  for (let page = 1; ; page++) {
    const snapshot: Page327b = await l.pageProfils(dernier);
    snapshot.docs.forEach((doc) => {
      const data = doc.data;
      if (data.uid !== o.uid && doc.id !== o.uid) firestoreUsers.push({ ...data, uid: doc.id });
    });
    if (!continuerPagination273(snapshot.docs.length, page)) break;
    dernier = snapshot.curseur;
  }
  const blockSet = await l.blocagesMutuels(o.uid).catch(() => new Set<string>());
  let visibleUsers = firestoreUsers.filter((u) => !blockSet.has(u.uid));
  try {
    const [likesSnap, passesSnap] = await Promise.all([
      l.likes(o.uid),
      o.revoirPasses ? Promise.resolve(null) : l.passes(o.uid),
    ]);
    const swipedUids = extractSwipedUids(likesSnap, passesSnap ? passesSnap : []);
    if (swipedUids.size > 0) visibleUsers = visibleUsers.filter((u) => !swipedUids.has(u.uid));
  } catch { /* non bloquant */ }
  if (o.participantsSeulement) {
    try {
      const bookings = await l.reservationsConfirmees();
      const userBookings = new Map<string, Set<string>>();
      const activityIds = new Set<string>();
      bookings.forEach((data) => {
        if (data.userId && data.activityId) {
          const set = userBookings.get(data.userId as string) ?? new Set<string>();
          set.add(data.activityId as string);
          userBookings.set(data.userId as string, set);
          activityIds.add(data.activityId as string);
        }
      });
      const activityToPartner = new Map<string, string>();
      await Promise.all([...activityIds].map(async (aid) => {
        (await l.activite(aid)).forEach((data) => { if (data.partnerId) activityToPartner.set(aid, data.partnerId as string); });
      }));
      const partnerIds = new Set(activityToPartner.values());
      const partnerOptIn = new Map<string, boolean>();
      await Promise.all([...partnerIds].map(async (pid) => {
        (await l.partenaire(pid)).forEach((data) => { partnerOptIn.set(pid, data.includeInDiscovery !== false); });
      }));
      const eligibleUserIds = new Set<string>();
      userBookings.forEach((acts, uid) => {
        for (const aid of acts) {
          const pid = activityToPartner.get(aid);
          if (pid && partnerOptIn.get(pid) === true) { eligibleUserIds.add(uid); break; }
        }
      });
      visibleUsers = visibleUsers.filter((u) => eligibleUserIds.has(u.uid));
    } catch {
      visibleUsers = [];
    }
  }
  return visibleUsers;
}

// ── Monde tiré au hasard (graine fixe) ──
let graine = 327;
const hasard = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
const choisir = <T,>(t: T[]) => t[Math.floor(hasard() * t.length)];

function monde() {
  const moi = 'moi';
  const ids = Array.from({ length: 30 }, (_, i) => `u${i}`);
  const nProfils = choisir([0, 3, 49, 50, 51, 120, 199, 200, 230]);
  const profils = Array.from({ length: nProfils }, (_, i) => {
    const id = i === 7 ? moi : choisir(ids);
    const data: Record<string, unknown> = { prenom: `p${i}`, n: i };
    const r = hasard();
    if (r < 0.1) data.uid = moi; else if (r < 0.6) data.uid = id; else if (r < 0.7) data.uid = 'autre';
    return { id, data };
  });
  const sousEnsemble = () => new Set(ids.filter(() => hasard() < 0.15));
  const swipes = () => ids.filter(() => hasard() < 0.15).map((u) => (hasard() < 0.1 ? { toUid: ` ${u} ` } : hasard() < 0.05 ? { toUid: 42 } : { toUid: u }));
  const activites = ['a1', 'a2', 'a3', 'a4', ''];
  const reservations = Array.from({ length: Math.floor(hasard() * 40) }, () => ({ userId: hasard() < 0.05 ? '' : choisir(ids), activityId: choisir(activites) }));
  const actVersPart: Record<string, unknown[]> = { a1: [{ partnerId: 'p1' }], a2: [{ partnerId: 'p2' }], a3: [], a4: [{ partnerId: '' }, { partnerId: 'p3' }] };
  const accords: Record<string, unknown[]> = { p1: [{ includeInDiscovery: true }], p2: [{ includeInDiscovery: false }], p3: [{}] };
  if (hasard() < 0.3) accords.p1 = [{ includeInDiscovery: false }];
  const echec = (p: number) => hasard() < p;
  const pannes = {
    page: echec(0.05) ? 1 + Math.floor(hasard() * 3) : 0,
    blocages: echec(0.1), likes: echec(0.1), passes: echec(0.1), reservations: echec(0.1), activite: echec(0.08), partenaire: echec(0.08),
  };
  const options: Options327b = { uid: moi, revoirPasses: hasard() < 0.3, participantsSeulement: hasard() < 0.6 };
  return { profils, bloques: sousEnsemble(), likes: swipes(), passes: swipes(), reservations, actVersPart, accords, pannes, options };
}

function lecteurs(m: ReturnType<typeof monde>, journal: string[]): Lecteurs327b {
  const tic = () => new Promise((r) => setTimeout(r, Math.floor(hasard() * 3)));
  const rate = (k: string) => Promise.reject(new Error(`panne ${k}`));
  return {
    pageProfils: async (curseur) => {
      const debut = curseur === null ? 0 : (curseur as number) + 1;
      const page = debut / TAILLE_PAGE_273 + 1;
      journal.push(`profils:${debut}`); await tic();
      if (m.pannes.page === page) return rate('page');
      const docs = m.profils.slice(debut, debut + TAILLE_PAGE_273);
      return { docs, curseur: debut + docs.length - 1 };
    },
    blocagesMutuels: async (uid) => { journal.push(`blocages:${uid}`); await tic(); return m.pannes.blocages ? rate('blocages') : new Set(m.bloques); },
    likes: async (uid) => { journal.push(`likes:${uid}`); await tic(); return m.pannes.likes ? rate('likes') : m.likes; },
    passes: async (uid) => { journal.push(`passes:${uid}`); await tic(); return m.pannes.passes ? rate('passes') : m.passes; },
    reservationsConfirmees: async () => { journal.push('reservations'); await tic(); return m.pannes.reservations ? rate('reservations') : m.reservations; },
    activite: async (aid) => { journal.push(`activite:${aid}`); await tic(); return m.pannes.activite && aid === 'a2' ? rate('activite') : (m.actVersPart[aid] || []) as Array<{ partnerId?: unknown }>; },
    partenaire: async (pid) => { journal.push(`partenaire:${pid}`); await tic(); return m.pannes.partenaire && pid === 'p1' ? rate('partenaire') : (m.accords[pid] || []) as Array<{ includeInDiscovery?: unknown }>; },
  };
}

const issue = async (f: () => Promise<unknown>) => { try { return { ok: JSON.stringify(await f()) }; } catch (e) { return { erreur: String((e as Error).message) }; } };

(async () => {
  const rejets: unknown[] = []; process.on('unhandledRejection', (e) => rejets.push(e));
  let identiques = 0, differents = 0, memesLectures = 0, lecturesDiff = 0, avecPanne = 0, vides = 0, exemple = '';
  for (let i = 0; i < 3000; i++) {
    const m = monde();
    const ja: string[] = [], jn: string[] = [];
    const sauve = graine;
    const a = await issue(() => avant(lecteurs(m, ja), m.options));
    graine = sauve;
    const n = await issue(() => profilsVisibles327b(lecteurs(m, jn), m.options));
    if (JSON.stringify(a) === JSON.stringify(n)) identiques++; else { differents++; if (!exemple) exemple = `${JSON.stringify(a).slice(0, 200)} / ${JSON.stringify(n).slice(0, 200)}`; }
    const toutVa = !Object.values(m.pannes).some(Boolean);
    if (!toutVa) avecPanne++;
    if (a.ok === '[]') vides++;
    if (toutVa) { if (JSON.stringify(ja.slice().sort()) === JSON.stringify(jn.slice().sort())) memesLectures++; else lecturesDiff++; }
  }
  v(`S1 3000 cas : profils visibles (ou erreur) IDENTIQUES avant/après (${identiques}/3000, dont ${avecPanne} avec pannes, ${vides} vides)`, differents === 0);
  if (exemple) console.log('      exemple :', exemple);
  v(`S2 sans panne : exactement les MÊMES lectures (mêmes requêtes, mêmes arguments) avant/après (${memesLectures} cas)`, lecturesDiff === 0 && memesLectures > 100);
  await new Promise((r) => setTimeout(r, 20));
  v('S3 aucune promesse rejetée laissée sans traitement (pannes lancées en avance)', rejets.length === 0);

  // ── Cas nommés (règles d'échec) ──
  const base = () => { const m = monde(); m.pannes = { page: 0, blocages: false, likes: false, passes: false, reservations: false, activite: false, partenaire: false };
    m.profils = [{ id: 'u1', data: {} }, { id: 'u2', data: {} }, { id: 'moi', data: {} }, { id: 'u3', data: { uid: 'moi' } }];
    m.bloques = new Set(['u2']); m.likes = []; m.passes = []; m.reservations = [{ userId: 'u1', activityId: 'a1' }];
    m.accords = { p1: [{ includeInDiscovery: true }] }; m.actVersPart = { a1: [{ partnerId: 'p1' }] };
    m.options = { uid: 'moi', revoirPasses: false, participantsSeulement: true }; return m; };
  const uids = async (m: ReturnType<typeof monde>) => (await profilsVisibles327b(lecteurs(m, []), m.options)).map((u) => u.uid).join(',');
  let m = base(); v('S4 soi-même exclu (par id et par champ uid), bloqué exclu, hors cercle exclu', (await uids(m)) === 'u1');
  m = base(); m.pannes.reservations = true; v('S5 cercle « participants » en panne -> AUCUN profil (fermé)', (await uids(m)) === '');
  m = base(); m.pannes.blocages = true; v('S6 blocages en panne -> aucun blocage connu (comme avant)', (await uids(m)) === 'u1');
  m = base(); m.options.participantsSeulement = false; m.passes = [{ toUid: 'u3' }]; m.profils.push({ id: 'u3', data: {} }); m.pannes.likes = true;
  v('S7 likes en panne -> pas de filtre des déjà vus (comme avant)', (await uids(m)) === 'u1,u3');
  m = base(); m.options.participantsSeulement = false; m.options.revoirPasses = true; m.passes = [{ toUid: 'u1' }]; m.likes = [{ toUid: 'u9' }];
  const jr: string[] = []; const r7 = (await profilsVisibles327b(lecteurs(m, jr), m.options)).map((u) => u.uid).join(',');
  v('S8 « Revoir les profils passés » : passes non lues, likes toujours filtrés', r7 === 'u1' && !jr.some((x) => x.startsWith('passes')) && jr.some((x) => x.startsWith('likes')));
  m = base(); m.pannes.page = 1; let leve = false; try { await profilsVisibles327b(lecteurs(m, []), m.options); } catch { leve = true; }
  v('S9 lecture des profils en panne -> l\'erreur remonte à la page (comme avant)', leve);

  // ── Parallélisme : les lectures indépendantes partent AVANT la fin de la 1re page de profils ──
  {
    const debuts: string[] = []; let libere: () => void = () => {};
    const attente = new Promise<void>((r) => { libere = r; });
    const l: Lecteurs327b = {
      pageProfils: async () => { debuts.push('profils'); await attente; return { docs: [], curseur: null }; },
      blocagesMutuels: async () => { debuts.push('blocages'); return new Set(); },
      likes: async () => { debuts.push('likes'); return []; },
      passes: async () => { debuts.push('passes'); return []; },
      reservationsConfirmees: async () => { debuts.push('reservations'); return []; },
      activite: async () => [], partenaire: async () => [],
    };
    const p = profilsVisibles327b(l, { uid: 'moi', revoirPasses: false, participantsSeulement: true });
    await new Promise((r) => setTimeout(r, 5));
    v('S10 blocages, likes, passes et réservations partent sans attendre les profils', ['blocages', 'likes', 'passes', 'reservations', 'profils'].every((k) => debuts.includes(k)));
    libere(); await p;
  }

  // ── La page utilise le module, avec les MÊMES contraintes de requêtes qu'avant ──
  const page = readFileSync(join(__dirname, '..', '..', 'src', 'app', 'discovery', 'page.tsx'), 'utf8');
  v('S11 page.tsx passe par profilsVisibles327b', page.includes('profilsVisibles327b({'));
  v('S12 mêmes requêtes : profils onboardingComplete + pages de TAILLE_PAGE_273, likes/passes par fromUid, bookings confirmées (500), activityId (1), partnerId (1)',
    page.includes("where('onboardingComplete', '==', true), startAfter(") && page.includes("where('onboardingComplete', '==', true), firestoreLimit(TAILLE_PAGE_273)")
    && page.includes("collection(fbDb, 'likes'), where('fromUid', '==', uid)") && page.includes("collection(fbDb, 'passes'), where('fromUid', '==', uid)")
    && page.includes("where('status', '==', 'confirmed'), firestoreLimit(500)") && page.includes("where('activityId', '==', aid), firestoreLimit(1)")
    && page.includes("where('partnerId', '==', pid), firestoreLimit(1)") && page.includes('blocagesMutuels: (uid) => getMutualBlockSet(uid)'));
  v('S13 admin : le cercle « participants » ne s\'applique toujours pas à lui (Fix #185)', page.includes("participantsSeulement: discoveryMode === 'participants-only' && !isAdminUser"));
  v('S14 « Revoir » : revoirPasses = bypassSwipeFilter (Fix #179)', page.includes('revoirPasses: bypassSwipeFilter'));
  v('S15 les préférences (273 lot 4) restent appliquées APRÈS, par la page', page.indexOf('profilsVisibles327b({') < page.indexOf('filtrerPreferences273(\n          visibleUsers'));

  console.log(`\n${ok} réussis, ${ko} en échec`);
  process.exit(ko ? 1 : 0);
})();
