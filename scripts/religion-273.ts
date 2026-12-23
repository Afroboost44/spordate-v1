/**
 * 273 lot 4 — RELIGION (donnée sensible, abandonnée par le coach le 23/12) : comptage, puis décision du coach.
 *
 * Constat (revue de sécurité du lot 4) : les valeurs déjà enregistrées sont dans le document PUBLIC
 *   users/{uid}.profileExtras.religion       (profil)
 *   users/{uid}.matchingPreferences.religions (préférence)
 * et la règle users est « read if isAuth » : tout membre connecté peut les lire avec le SDK.
 * Le code ne les écrit plus (src/lib/profile/ecritureSansReligion273.ts) ni ne les affiche.
 *
 * PAR DÉFAUT : LECTURE SEULE. Compte ce qu'il ferait, n'écrit RIEN, n'imprime AUCUNE valeur ni aucun uid.
 *   --projet <id>   OBLIGATOIRE (aucun projet implicite).
 *   --deplacer      COPIE les valeurs dans users/{uid}/prive/compte.religion273 (lisible par le seul
 *                   propriétaire, règles 276), PUIS les efface du document public. Réversible :
 *                   scripts/religion-273-restaurer.ts.
 *   --supprimer     EFFACE les valeurs du document public (FieldValue.delete()), sans copie. IRRÉVERSIBLE.
 *                   N'efface pas une copie déjà faite par --deplacer (prive/compte.religion273).
 * --deplacer et --supprimer s'excluent. Idempotent : relancer ne fait plus rien.
 * Le coach choisit et lance lui-même ; N258 ne l'a lancé que sur l'émulateur.
 *
 *   npx tsx scripts/religion-273.ts --projet spordate-prod                 (comptage, À FAIRE AVANT la mise en ligne)
 *   npx tsx scripts/religion-273.ts --projet spordate-prod --deplacer      (décision du coach, APRÈS)
 *   npx tsx scripts/religion-273.ts --projet spordate-prod --supprimer     (décision du coach, APRÈS)
 * Identifiants : FIREBASE_SERVICE_ACCOUNT_KEY (via scripts/_serviceAccount.cjs, jamais imprimé) ou
 * GOOGLE_APPLICATION_CREDENTIALS. Émulateur : FIRESTORE_EMULATOR_HOST.
 */
import { createRequire } from 'node:module';
import { initializeApp, cert, applicationDefault } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const args = process.argv.slice(2);
const val = (nom: string) => { const i = args.indexOf(nom); return i >= 0 ? args[i + 1] : undefined; };
const projet = val('--projet');
const DEPLACER = args.includes('--deplacer');
const SUPPRIMER = args.includes('--supprimer');

if (!projet || projet.startsWith('--')) { console.error('ARRÊT : --projet <id> est obligatoire.'); process.exit(2); }
if (DEPLACER && SUPPRIMER) { console.error('ARRÊT : --deplacer et --supprimer s\'excluent.'); process.exit(2); }

if (process.env.FIRESTORE_EMULATOR_HOST) initializeApp({ projectId: projet });
else if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
  const { chargerCleServiceAccount } = createRequire(process.argv[1])('./_serviceAccount.cjs');
  initializeApp({ credential: cert(chargerCleServiceAccount()), projectId: projet });
} else initializeApp({ credential: applicationDefault(), projectId: projet });
const db = getFirestore();

const present = (v: unknown) => !(v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0));

(async () => {
  const mode = DEPLACER ? 'DÉPLACER' : SUPPRIMER ? 'SUPPRIMER' : 'COMPTAGE (lecture seule)';
  console.log(`[religion-273] projet=${projet}${process.env.FIRESTORE_EMULATOR_HOST ? ' (émulateur)' : ''} mode=${mode}`);
  const snap = await db.collection('users').select('profileExtras', 'matchingPreferences').get();
  const c = { lus: 0, profil: 0, preference: 0, lesDeux: 0, traites: 0, erreurs: 0 };
  for (const d of snap.docs) {
    c.lus++;
    const u = d.data() as { profileExtras?: Record<string, unknown>; matchingPreferences?: Record<string, unknown> };
    const r1 = u.profileExtras?.religion;
    const r2 = u.matchingPreferences?.religions;
    const a1 = present(r1), a2 = present(r2);
    if (a1) c.profil++;
    if (a2) c.preference++;
    if (a1 && a2) c.lesDeux++;
    if (!(a1 || a2) || !(DEPLACER || SUPPRIMER)) continue;
    try {
      const pub = db.collection('users').doc(d.id);
      const efface: Record<string, unknown> = {};
      if (a1 || (u.profileExtras && 'religion' in u.profileExtras)) efface['profileExtras.religion'] = FieldValue.delete();
      if (a2 || (u.matchingPreferences && 'religions' in u.matchingPreferences)) efface['matchingPreferences.religions'] = FieldValue.delete();
      const lot = db.batch();
      if (DEPLACER) {
        const copie: Record<string, unknown> = { deplaceLe: FieldValue.serverTimestamp() };
        if (a1) copie.profileExtras = r1;
        if (a2) copie.matchingPreferences = r2;
        // merge : un déplacement plus ancien garde ses valeurs si celle-ci est absente.
        lot.set(pub.collection('prive').doc('compte'), { religion273: copie }, { merge: true });
      }
      lot.update(pub, efface);
      await lot.commit();
      c.traites++;
    } catch (e) {
      c.erreurs++;
      console.error(`[religion-273] échec sur un document : ${(e as Error).message}`);
    }
  }
  console.log(JSON.stringify({
    documentsLus: c.lus,
    religionDansLeProfil: c.profil,
    religionDansLesPreferences: c.preference,
    lesDeux: c.lesDeux,
    profilsConcernes: c.profil + c.preference - c.lesDeux,
    ...(DEPLACER || SUPPRIMER ? { traites: c.traites, erreurs: c.erreurs } : { ecritures: 0 }),
  }, null, 2));
  process.exit(c.erreurs ? 1 : 0);
})();
