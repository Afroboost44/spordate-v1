/**
 * 273 lot 4 — religion : le code ne l'écrit plus et ne l'efface pas (écriture champ par champ) ; le script
 * scripts/religion-273.ts compte par défaut, --deplacer / --supprimer, et l'inverse restaure.
 * Lancer : firebase emulators:exec --project demo-spordate-276 --only firestore 'npx tsx tests/rules/religion-273.test.ts'
 */
const PROJET = 'demo-religion-273';
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
import { execFileSync } from 'node:child_process';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { ecritureMapSansReligion273 } from '../../src/lib/profile/ecritureSansReligion273';

let ok = 0, ko = 0;
const v = (n: string, c: boolean, d: unknown = '') => { if (c) ok++; else ko++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${c ? '' : ' — ' + JSON.stringify(d)}`); };
const lancer = (script: string, ...a: string[]) => {
  try { return execFileSync('npx', ['tsx', script, ...a], { encoding: 'utf8', env: { ...process.env } }); }
  catch (e) { return 'CODE≠0 ' + String((e as { stdout?: string }).stdout || '') + String((e as { stderr?: string }).stderr || ''); }
};
const json = (sortie: string) => { const i = sortie.indexOf('{'); try { return JSON.parse(sortie.slice(i)); } catch { return {}; } };

(async () => {
  initializeApp({ projectId: PROJET }); const db = getFirestore();
  const vider = () => fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJET}/databases/(default)/documents`, { method: 'DELETE' });
  const semer = async () => {
    await vider();
    await db.doc('users/u1').set({ uid: 'u1', profileExtras: { religion: 'christian', height: 170 }, matchingPreferences: { religions: ['muslim'], ageRange: { min: 20, max: 40 } } });
    await db.doc('users/u2').set({ uid: 'u2', profileExtras: { religion: 'buddhist' } });
    await db.doc('users/u3').set({ uid: 'u3', matchingPreferences: { religions: ['jewish'] } });
    await db.doc('users/u4').set({ uid: 'u4', profileExtras: { height: 180 } });
  };

  // A — l'écriture du code (même forme que profile/page.tsx et preferences/page.tsx)
  await semer();
  const avant = (await db.doc('users/u1').get()).data()!;
  const ecr = ecritureMapSansReligion273('profileExtras', { ...avant.profileExtras, height: undefined, profession: 'Prof' }, avant.profileExtras, () => FieldValue.delete());
  await db.doc('users/u1').update(ecr);
  const ecr2 = ecritureMapSansReligion273('matchingPreferences', { ageRange: { min: 25, max: 35 } }, avant.matchingPreferences, () => FieldValue.delete());
  await db.doc('users/u1').update(ecr2);
  const apres = (await db.doc('users/u1').get()).data()!;
  v('A1 sauvegarde du profil : religion existante ni réécrite ni effacée', apres.profileExtras.religion === 'christian', apres.profileExtras);
  v('A2 sauvegarde du profil : champ vidé effacé, champ ajouté écrit', !('height' in apres.profileExtras) && apres.profileExtras.profession === 'Prof', apres.profileExtras);
  v('A3 sauvegarde des préférences : religions intactes, âge mis à jour', JSON.stringify(apres.matchingPreferences.religions) === '["muslim"]' && apres.matchingPreferences.ageRange.min === 25, apres.matchingPreferences);
  v('A4 le code ne produit JAMAIS de clé religion/religions', !Object.keys({ ...ecr, ...ecr2 }).some((k) => /religion/.test(k))
    && !Object.keys(ecritureMapSansReligion273('profileExtras', { religion: 'x' }, {}, () => null)).length);

  // B — comptage (défaut) : n'écrit rien
  await semer();
  const comptage = json(lancer('scripts/religion-273.ts', '--projet', PROJET));
  v('B1 comptage : 2 dans le profil, 2 dans les préférences, 1 les deux, 3 profils', comptage.religionDansLeProfil === 2 && comptage.religionDansLesPreferences === 2 && comptage.lesDeux === 1 && comptage.profilsConcernes === 3, comptage);
  v('B2 comptage : aucune écriture', (await db.doc('users/u1').get()).get('profileExtras.religion') === 'christian' && !(await db.doc('users/u1/prive/compte').get()).exists);
  v('B3 --projet obligatoire', /ARRÊT/.test(lancer('scripts/religion-273.ts')));
  v('B4 --deplacer et --supprimer s\'excluent', /ARRÊT/.test(lancer('scripts/religion-273.ts', '--projet', PROJET, '--deplacer', '--supprimer')));
  v('B5 aucune valeur imprimée', !/christian|muslim|buddhist|jewish|u1|u2|u3/.test(lancer('scripts/religion-273.ts', '--projet', PROJET)));

  // C — déplacer puis restaurer
  const dep = json(lancer('scripts/religion-273.ts', '--projet', PROJET, '--deplacer'));
  const u1 = (await db.doc('users/u1').get()).data()!;
  const p1 = (await db.doc('users/u1/prive/compte').get()).get('religion273');
  v('C1 --deplacer : 3 traités, 0 erreur', dep.traites === 3 && dep.erreurs === 0, dep);
  v('C2 --deplacer : plus rien dans le document public, le reste intact', !('religion' in u1.profileExtras) && !('religions' in u1.matchingPreferences) && u1.profileExtras.height === 170 && u1.matchingPreferences.ageRange.max === 40, u1);
  v('C3 --deplacer : valeurs dans prive/compte', p1?.profileExtras === 'christian' && JSON.stringify(p1?.matchingPreferences) === '["muslim"]', p1);
  v('C4 --deplacer relancé : rien de plus (idempotent)', json(lancer('scripts/religion-273.ts', '--projet', PROJET, '--deplacer')).traites === 0);
  v('C5 profil sans religion jamais touché', !(await db.doc('users/u4/prive/compte').get()).exists && (await db.doc('users/u4').get()).get('profileExtras.height') === 180);
  const res0 = json(lancer('scripts/religion-273-restaurer.ts', '--projet', PROJET));
  v('C6 restaurer : comptage par défaut (3), rien écrit', res0.aRestaurer === 3 && (await db.doc('users/u1').get()).get('profileExtras.religion') === undefined, res0);
  const res = json(lancer('scripts/religion-273-restaurer.ts', '--projet', PROJET, '--ecrire'));
  const r1 = (await db.doc('users/u1').get()).data()!;
  v('C7 restaurer --ecrire : valeurs remises, copie privée retirée', res.restaures === 3 && r1.profileExtras.religion === 'christian' && JSON.stringify(r1.matchingPreferences.religions) === '["muslim"]'
    && (await db.doc('users/u1/prive/compte').get()).get('religion273') === undefined, res);

  // D — supprimer
  await semer();
  const sup = json(lancer('scripts/religion-273.ts', '--projet', PROJET, '--supprimer'));
  const s1 = (await db.doc('users/u1').get()).data()!;
  v('D1 --supprimer : effacé du public, sans copie', sup.traites === 3 && !('religion' in s1.profileExtras) && !('religions' in s1.matchingPreferences) && !(await db.doc('users/u1/prive/compte').get()).exists, sup);
  v('D2 --supprimer : le reste intact', s1.profileExtras.height === 170 && s1.matchingPreferences.ageRange.min === 20);

  await vider();
  console.log(`\n${ok} PASS · ${ko} FAIL`);
  process.exit(ko ? 1 : 0);
})();
