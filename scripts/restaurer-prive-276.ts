/**
 * 276 — MIGRATION INVERSE, pour un RETOUR ARRIÈRE seulement (code d'avant 276 remis en ligne APRÈS une migration
 * --ecrire). Le code d'avant 276 ne lit que les champs publics : sans cette copie, il perdrait les jetons push
 * (plus de notifications), l'IBAN (plus de virements) et l'URL du selfie (écran admin vide).
 *
 *   users/{uid}/prive/compte          -> users/{uid}     (mêmes champs)
 *   partners/{id}/prive/coordonnees   -> partners/{id}   (mêmes champs)
 *
 * ATTENTION : la copie REMET ces données dans des documents lisibles par tout connecté (users) ou par tout le monde
 * (partners). C'est la fuite d'avant 276. Ne lancer qu'au moment du retour du code, jamais « au cas où ».
 * Les documents privés ne sont PAS effacés (une nouvelle mise en ligne de 276 les retrouve).
 *
 * PAR DÉFAUT : COMPTAGE (n'écrit rien). --projet obligatoire. --ecrire pour copier.
 *   npx tsx --env-file=<.env.local> scripts/restaurer-prive-276.ts --projet spordate-prod            (comptage)
 *   npx tsx --env-file=<.env.local> scripts/restaurer-prive-276.ts --projet spordate-prod --ecrire   (copie)
 */
import { createRequire } from 'node:module';
import { initializeApp, cert, applicationDefault } from 'firebase-admin/app';
import { getFirestore, type DocumentData } from 'firebase-admin/firestore';
import {
  CHAMPS_PRIVES_PARTNERS, CHAMPS_PRIVES_USERS, DOC_PRIVE_PARTNER, DOC_PRIVE_USER, SOUS_COLLECTION_PRIVE,
} from '../src/lib/prive/chemins';

const args = process.argv.slice(2);
const i = args.indexOf('--projet'); const projet = i >= 0 ? args[i + 1] : undefined;
const ECRIRE = args.includes('--ecrire');
if (!projet || projet.startsWith('--')) { console.error('ARRÊT : --projet <id> est obligatoire.'); process.exit(2); }
const surEmulateur = !!process.env.FIRESTORE_EMULATOR_HOST;
if (surEmulateur) initializeApp({ projectId: projet });
else if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
  const { chargerCleServiceAccount } = createRequire(process.argv[1])('./_serviceAccount.cjs');
  initializeApp({ credential: cert(chargerCleServiceAccount()), projectId: projet });
} else initializeApp({ credential: applicationDefault(), projectId: projet });
const db = getFirestore();

async function restaurer(collection: 'users' | 'partners', docPrive: string, champs: readonly string[]) {
  const c = { lus: 0, aRestaurer: 0, champs: {} as Record<string, number>, ecrits: 0, erreurs: 0 };
  const prives = await db.collectionGroup(SOUS_COLLECTION_PRIVE).get();
  for (const p of prives.docs) {
    const parent = p.ref.parent.parent;
    if (!parent || parent.parent.id !== collection || p.id !== docPrive) continue;
    c.lus++;
    const data = p.data() as DocumentData;
    const copie: DocumentData = {};
    for (const k of champs) if (k in data && data[k] !== null && data[k] !== '') { copie[k] = data[k]; c.champs[k] = (c.champs[k] || 0) + 1; }
    if (!Object.keys(copie).length) continue;
    c.aRestaurer++;
    if (!ECRIRE) continue;
    try { await parent.set(copie, { merge: true }); c.ecrits++; } catch (e) { c.erreurs++; console.error(`  ÉCHEC ${parent.path} : ${(e as Error).message}`); }
  }
  console.log(`${collection}: documents privés ${c.lus} | à recopier dans le public ${c.aRestaurer} | champs ${JSON.stringify(c.champs)}`
    + (ECRIRE ? ` | écrits ${c.ecrits} | erreurs ${c.erreurs}` : ''));
  return c.erreurs;
}

(async () => {
  console.log(`276 — MIGRATION INVERSE (retour arrière) — projet ${projet}${surEmulateur ? ' (ÉMULATEUR)' : ''}`);
  console.log(ECRIRE ? 'MODE ÉCRITURE : les champs privés sont RECOPIÉS dans les documents publics' : 'MODE COMPTAGE (lecture seule, rien n\'est écrit)');
  const e = (await restaurer('users', DOC_PRIVE_USER, CHAMPS_PRIVES_USERS)) + (await restaurer('partners', DOC_PRIVE_PARTNER, CHAMPS_PRIVES_PARTNERS));
  process.exit(e > 0 ? 1 : 0);
})().catch((e) => { console.error('ÉCHEC', (e as Error).message); process.exit(1); });
