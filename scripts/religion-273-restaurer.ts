/**
 * 273 lot 4 — INVERSE de `religion-273.ts --deplacer` : remet les valeurs de
 * users/{uid}/prive/compte.religion273 dans le document public (profileExtras.religion,
 * matchingPreferences.religions), puis retire religion273 de prive/compte.
 * Une valeur déjà présente dans le document public GAGNE (elle n'est pas écrasée).
 *
 * PAR DÉFAUT : LECTURE SEULE (compte). --projet <id> OBLIGATOIRE ; --ecrire pour écrire.
 *   npx tsx scripts/religion-273-restaurer.ts --projet spordate-prod
 *   npx tsx scripts/religion-273-restaurer.ts --projet spordate-prod --ecrire
 * N'imprime aucune valeur ni aucun uid. Émulateur : FIRESTORE_EMULATOR_HOST.
 */
import { createRequire } from 'node:module';
import { initializeApp, cert, applicationDefault } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const args = process.argv.slice(2);
const i = args.indexOf('--projet');
const projet = i >= 0 ? args[i + 1] : undefined;
const ECRIRE = args.includes('--ecrire');
if (!projet || projet.startsWith('--')) { console.error('ARRÊT : --projet <id> est obligatoire.'); process.exit(2); }

if (process.env.FIRESTORE_EMULATOR_HOST) initializeApp({ projectId: projet });
else if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
  const { chargerCleServiceAccount } = createRequire(process.argv[1])('./_serviceAccount.cjs');
  initializeApp({ credential: cert(chargerCleServiceAccount()), projectId: projet });
} else initializeApp({ credential: applicationDefault(), projectId: projet });
const db = getFirestore();

(async () => {
  console.log(`[religion-273-restaurer] projet=${projet} mode=${ECRIRE ? 'ÉCRITURE' : 'COMPTAGE (lecture seule)'}`);
  const users = await db.collection('users').select('profileExtras', 'matchingPreferences').get();
  const c = { lus: 0, aRestaurer: 0, restaures: 0, erreurs: 0 };
  for (const d of users.docs) {
    c.lus++;
    const prive = d.ref.collection('prive').doc('compte');
    const ps = await prive.get();
    const r = ps.exists ? (ps.get('religion273') as { profileExtras?: unknown; matchingPreferences?: unknown } | undefined) : undefined;
    if (!r) continue;
    c.aRestaurer++;
    if (!ECRIRE) continue;
    try {
      const u = d.data() as { profileExtras?: Record<string, unknown>; matchingPreferences?: Record<string, unknown> };
      const remise: Record<string, unknown> = {};
      if (r.profileExtras !== undefined && u.profileExtras?.religion === undefined) remise['profileExtras.religion'] = r.profileExtras;
      if (r.matchingPreferences !== undefined && u.matchingPreferences?.religions === undefined) remise['matchingPreferences.religions'] = r.matchingPreferences;
      const lot = db.batch();
      if (Object.keys(remise).length) lot.update(d.ref, remise);
      lot.update(prive, { religion273: FieldValue.delete() });
      await lot.commit();
      c.restaures++;
    } catch (e) {
      c.erreurs++;
      console.error(`[religion-273-restaurer] échec sur un document : ${(e as Error).message}`);
    }
  }
  console.log(JSON.stringify(c, null, 2));
  process.exit(c.erreurs ? 1 : 0);
})();
