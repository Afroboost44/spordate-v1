/**
 * 276 — MIGRATION des champs privés vers leurs sous-collections privées.
 *
 *   users/{uid}       -> users/{uid}/prive/compte          : selfieVerificationUrl, selfieVerificationSubmittedAt,
 *                                                            fcmToken, hiddenFromUids, bioModeration, leakFlagged
 *   partners/{id}     -> partners/{id}/prive/coordonnees   : phone, iban, ibanHolder, ibanUpdatedAt
 * 287 (même script, mêmes options) :
 *   users/{uid}       -> users/{uid}/prive/compte          : email, birthDate  (+ birthYear PUBLIC posé depuis birthDate)
 *   partners/{id}     -> partners/{id}/prive/revenus       : balance, totalRevenue, commissionPaid, payoutCount
 *                                                            (ADDITIONNÉS au nouvel endroit : le serveur y incrémente déjà),
 *                                                            stripeAccountId, stripe*Enabled, stripeDetailsSubmitted,
 *                                                            bankConnectedAt, lastSaleAt, lastPayoutRequestAt (nouvel endroit gagne)
 *
 * PAR DÉFAUT : LECTURE SEULE. Le script compte ce qu'il ferait et n'écrit RIEN.
 *   --projet <id>          OBLIGATOIRE (aucun projet implicite).
 *   --ecrire               copie PUIS efface les champs des documents publics.
 *   --rattacher-verifies   (avec --ecrire) pose userId sur une fiche partenaire sans rattachement SEULEMENT
 *                          si un compte Firebase Auth porte son e-mail ET l'a vérifié. Les autres : l'admin.
 *   --revoquer-selfies     (avec --ecrire) remplace le jeton de téléchargement de chaque selfie
 *                          existant : les anciennes URL, lisibles jusqu'ici dans les profils publics,
 *                          cessent de fonctionner ; la nouvelle URL n'est écrite QUE dans prive/compte.
 *
 * Règles de la copie : la valeur DÉJÀ présente au nouvel endroit gagne (elle est plus récente :
 * le code 276 écrit là). Un champ vide ('' ou null) n'est pas copié, mais il est effacé du public.
 * Idempotent : relancer ne fait plus rien.
 *
 * Exemples :
 *   npx tsx scripts/migrer-prive-276.ts --projet spordate-prod                       (comptage)
 *   npx tsx scripts/migrer-prive-276.ts --projet spordate-prod --ecrire              (écriture)
 *   npx tsx scripts/migrer-prive-276.ts --projet spordate-prod --ecrire --revoquer-selfies
 * Identifiants : FIREBASE_SERVICE_ACCOUNT_KEY (lu via scripts/_serviceAccount.cjs, jamais imprimé)
 * ou GOOGLE_APPLICATION_CREDENTIALS. Sur émulateurs : FIRESTORE_EMULATOR_HOST (+ FIREBASE_STORAGE_EMULATOR_HOST).
 */
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { initializeApp, cert, applicationDefault } from 'firebase-admin/app';
import { getFirestore, FieldValue, type Firestore, type DocumentData } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { getAuth } from 'firebase-admin/auth';
import {
  CHAMPS_PRIVES_PARTNERS, CHAMPS_PRIVES_USERS, DOC_PRIVE_PARTNER, DOC_PRIVE_USER, SOUS_COLLECTION_PRIVE,
  CHAMP_ANNEE_PUBLIQUE, CHAMPS_REVENUS_CUMULS, CHAMPS_REVENUS_PARTNERS, DOC_REVENUS_PARTNER, anneeDeNaissance,
} from '../src/lib/prive/chemins';

const args = process.argv.slice(2);
const val = (nom: string) => { const i = args.indexOf(nom); return i >= 0 ? args[i + 1] : undefined; };
const projet = val('--projet');
const ECRIRE = args.includes('--ecrire');
const REVOQUER = args.includes('--revoquer-selfies');
const RATTACHER = args.includes('--rattacher-verifies');

if (!projet || projet.startsWith('--')) {
  console.error('ARRÊT : --projet <id> est obligatoire (ex. --projet spordate-prod).');
  process.exit(2);
}
if (RATTACHER && !ECRIRE) {
  console.error('ARRÊT : --rattacher-verifies exige --ecrire.');
  process.exit(2);
}
if (REVOQUER && !ECRIRE) {
  console.error('ARRÊT : --revoquer-selfies exige --ecrire.');
  process.exit(2);
}

const surEmulateur = !!process.env.FIRESTORE_EMULATOR_HOST;
function initialiser() {
  if (surEmulateur) return initializeApp({ projectId: projet });
  if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
    const req = createRequire(process.argv[1]);
    const { chargerCleServiceAccount } = req('./_serviceAccount.cjs');
    return initializeApp({ credential: cert(chargerCleServiceAccount()), projectId: projet });
  }
  return initializeApp({ credential: applicationDefault(), projectId: projet });
}
initialiser();
const db: Firestore = getFirestore();

const vide = (v: unknown) => v === undefined || v === null || v === '';

/** Chemin Storage et jeton d'une URL de téléchargement Firebase (…/v0/b/<bucket>/o/<chemin>?…&token=…). */
export function analyserUrlTelechargement(url: string): { bucket: string; chemin: string; token: string } | null {
  try {
    const u = new URL(url);
    const m = u.pathname.match(/\/v0\/b\/([^/]+)\/o\/(.+)$/);
    if (!m) return null;
    return { bucket: decodeURIComponent(m[1]), chemin: decodeURIComponent(m[2]), token: u.searchParams.get('token') || '' };
  } catch {
    return null;
  }
}

type Compte = { lus: number; aMigrer: number; champs: Record<string, number>; ecrits: number; erreurs: number; selfies: number; selfiesRevoques: number; annees: number };
const nouveau = (): Compte => ({ lus: 0, aMigrer: 0, champs: {}, ecrits: 0, erreurs: 0, selfies: 0, selfiesRevoques: 0, annees: 0 });

async function revoquerSelfie(url: string): Promise<string | null> {
  const a = analyserUrlTelechargement(url);
  if (!a || !a.chemin.startsWith('selfies/')) return null;
  const fichier = getStorage().bucket(a.bucket).file(a.chemin);
  const [existe] = await fichier.exists();
  if (!existe) return null;
  const jeton = randomUUID();
  // Révocation = RÉÉCRIRE l'objet (même octets, même type) avec un seul jeton neuf : une nouvelle
  // génération d'objet repart de métadonnées propres, toutes les URL déjà distribuées meurent.
  // (Un simple setMetadata AJOUTE le jeton à la liste sur l'émulateur — mesuré le 23/12 — et ne
  // révoquerait donc rien : on ne s'y fie pas.)
  const [octets] = await fichier.download();
  const [meta] = await fichier.getMetadata();
  const perso: Record<string, string> = {};
  for (const [k, v] of Object.entries(meta.metadata || {})) {
    if (k !== 'firebaseStorageDownloadTokens' && v != null) perso[k] = String(v);
  }
  perso.firebaseStorageDownloadTokens = jeton;
  await fichier.save(octets, {
    resumable: false,
    metadata: { contentType: meta.contentType, cacheControl: meta.cacheControl, metadata: perso },
  });
  const u = new URL(url);
  u.searchParams.set('token', jeton);
  return u.toString();
}

async function migrerCollection(
  collection: 'users' | 'partners', docPrive: string, champs: readonly string[], compte: Compte,
) {
  let dernier: string | null = null;
  for (;;) {
    let q = db.collection(collection).orderBy('__name__').limit(300);
    if (dernier) q = q.startAfter(dernier);
    const page = await q.get();
    if (page.empty) break;
    for (const d of page.docs) {
      dernier = d.id;
      compte.lus++;
      const data = d.data() as DocumentData;
      const presents = champs.filter((c) => c in data);
      const refPrive = d.ref.collection(SOUS_COLLECTION_PRIVE).doc(docPrive);
      // Un selfie déjà migré peut encore porter un jeton ancien : il compte pour la révocation.
      let prive: DocumentData = {};
      if (collection === 'users' || presents.length > 0) {
        const ps = await refPrive.get();
        prive = ps.exists ? ps.data() || {} : {};
      }
      const urlSelfie = collection === 'users'
        ? ((!vide(prive.selfieVerificationUrl) ? prive.selfieVerificationUrl : data.selfieVerificationUrl) as string | undefined)
        : undefined;
      if (typeof urlSelfie === 'string' && urlSelfie) compte.selfies++;
      if (presents.length === 0 && !(REVOQUER && urlSelfie)) continue;
      if (presents.length > 0) compte.aMigrer++;
      for (const c of presents) compte.champs[c] = (compte.champs[c] || 0) + 1;
      // 287 — l'âge reste public par l'année seule.
      const annee = collection === 'users' && 'birthDate' in data && vide(data[CHAMP_ANNEE_PUBLIQUE])
        ? anneeDeNaissance(data.birthDate) : null;
      if (annee !== null) compte.annees++;
      if (!ECRIRE) continue;
      try {
        const copie: DocumentData = {};
        for (const c of presents) if (!vide(data[c]) && vide(prive[c])) copie[c] = data[c];
        if (REVOQUER && typeof urlSelfie === 'string' && urlSelfie) {
          const nouvelle = await revoquerSelfie(urlSelfie);
          if (nouvelle) { copie.selfieVerificationUrl = nouvelle; compte.selfiesRevoques++; }
        }
        // Copie D'ABORD, effacement ENSUITE : en cas d'arrêt entre les deux, rien n'est perdu
        // (le code lit le nouvel endroit puis l'ancien).
        if (Object.keys(copie).length > 0) await refPrive.set(copie, { merge: true });
        if (presents.length > 0) {
          const effacer: DocumentData = {};
          for (const c of presents) effacer[c] = FieldValue.delete();
          if (annee !== null) effacer[CHAMP_ANNEE_PUBLIQUE] = annee;
          await d.ref.update(effacer);
        }
        compte.ecrits++;
      } catch (err) {
        compte.erreurs++;
        console.error(`  ÉCHEC ${collection}/${d.id} : ${(err as Error).message}`);
      }
    }
  }
}

/**
 * 287 — Revenus des partenaires vers partners/{id}/prive/revenus, dans UNE transaction par fiche :
 * cumuls = nouvel endroit + ancien champ (le serveur incrémente déjà au nouvel endroit depuis la mise en ligne),
 * valeurs = nouvel endroit s'il a une valeur, sinon l'ancien champ ; puis l'ancien champ est effacé.
 */
async function migrerRevenus(compte: Compte) {
  const page = await db.collection('partners').get();
  for (const d of page.docs) {
    compte.lus++;
    const data = d.data() as DocumentData;
    const presents = CHAMPS_REVENUS_PARTNERS.filter((c) => c in data);
    if (presents.length === 0) continue;
    compte.aMigrer++;
    for (const c of presents) compte.champs[c] = (compte.champs[c] || 0) + 1;
    if (!ECRIRE) continue;
    const refRev = d.ref.collection(SOUS_COLLECTION_PRIVE).doc(DOC_REVENUS_PARTNER);
    try {
      await db.runTransaction(async (tx) => {
        const [pub, rev] = await Promise.all([tx.get(d.ref), tx.get(refRev)]);
        const p = pub.data() || {}; const r = rev.exists ? rev.data() || {} : {};
        const copie: DocumentData = {}; const effacer: DocumentData = {};
        for (const c of CHAMPS_REVENUS_PARTNERS) {
          if (!(c in p)) continue;
          effacer[c] = FieldValue.delete();
          if ((CHAMPS_REVENUS_CUMULS as readonly string[]).includes(c)) {
            const somme = Number(r[c] ?? 0) + Number(p[c] ?? 0);
            if (Number.isFinite(somme)) copie[c] = somme;
          } else if (!vide(p[c]) && vide(r[c])) copie[c] = p[c];
        }
        if (Object.keys(copie).length) tx.set(refRev, copie, { merge: true });
        if (Object.keys(effacer).length) tx.update(d.ref, effacer);
      });
      compte.ecrits++;
    } catch (err) {
      compte.erreurs++;
      console.error(`  ÉCHEC partners/${d.id} (revenus) : ${(err as Error).message}`);
    }
  }
}

/**
 * Fiches partenaires que les règles 276 ne rattachent à AUCUN compte (l'e-mail ne vaut pas preuve :
 * l'inscription est ouverte sans vérification d'adresse). Rattachement sûr proposé :
 *   - automatique (--ecrire --rattacher-verifies) SEULEMENT si un compte Firebase Auth porte cette
 *     adresse ET l'a vérifiée (emailVerified) ;
 *   - sinon par l'admin (poser userId sur la fiche dans la console, après vérification humaine).
 */
async function rattachements() {
  const res = { sans: 0, rattachables: 0, rattaches: 0, erreurs: 0, admin: [] as string[] };
  const auth = getAuth();
  const page = await db.collection('partners').get();
  for (const d of page.docs) {
    const data = d.data();
    if (d.id.startsWith('partner-') || data.userId || data.uid) continue;
    try { await auth.getUser(d.id); continue; } catch { /* l'identifiant n'est pas un compte */ }
    res.sans++;
    const email = typeof data.email === 'string' ? data.email.trim() : '';
    let compte: { uid: string; emailVerified: boolean } | null = null;
    if (email) { try { compte = await auth.getUserByEmail(email); } catch { compte = null; } }
    if (!compte || compte.emailVerified !== true) { res.admin.push(d.id); continue; }
    res.rattachables++;
    if (!RATTACHER) continue;
    try { await d.ref.update({ userId: compte.uid }); res.rattaches++; } catch (err) {
      res.erreurs++; console.error(`  ÉCHEC rattachement partners/${d.id} : ${(err as Error).message}`);
    }
  }
  return res;
}

(async () => {
  console.log(`276 — migration des champs privés — projet ${projet}${surEmulateur ? ' (ÉMULATEUR)' : ''}`);
  console.log(ECRIRE ? `MODE ÉCRITURE${REVOQUER ? ' + révocation des jetons de selfie' : ''}` : 'MODE COMPTAGE (lecture seule, rien n\'est écrit)');
  const u = nouveau(); const p = nouveau();
  await migrerCollection('users', DOC_PRIVE_USER, CHAMPS_PRIVES_USERS, u);
  await migrerCollection('partners', DOC_PRIVE_PARTNER, CHAMPS_PRIVES_PARTNERS, p);
  const rv = nouveau();
  await migrerRevenus(rv);
  const ligne = (nom: string, c: Compte) =>
    `${nom}: lus ${c.lus} | à migrer ${c.aMigrer} | champs ${JSON.stringify(c.champs)}`
    + (nom === 'users' ? ` | selfies ${c.selfies} | années publiques à poser ${c.annees}` : '')
    + (ECRIRE ? ` | écrits ${c.ecrits} | erreurs ${c.erreurs}${nom === 'users' ? ` | jetons de selfie révoqués ${c.selfiesRevoques}` : ''}` : '');
  console.log(ligne('users', u));
  console.log(ligne('partners', p));
  console.log(ligne('partners/revenus', rv));
  const r = await rattachements();
  console.log(`partners sans rattachement ${r.sans} (ni id partner-<uid>/<uid>, ni userId/uid : le partenaire ne lit PAS ses coordonnées)`
    + ` | rattachables (compte au courriel VÉRIFIÉ) ${r.rattachables} | à rattacher par l'admin ${r.sans - r.rattachables}`
    + (RATTACHER ? ` | rattachés ${r.rattaches} | erreurs ${r.erreurs}` : ''));
  for (const l of r.admin) console.log(`  à l'admin : partners/${l}`);
  process.exit(u.erreurs + p.erreurs + rv.erreurs + r.erreurs > 0 ? 1 : 0);
})().catch((e) => { console.error('ÉCHEC', (e as Error).message); process.exit(1); });
