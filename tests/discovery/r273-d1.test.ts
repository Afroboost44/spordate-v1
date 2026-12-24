/**
 * 273 lot 3 (D1) — le filtre participants-only ne doit jamais être sauté ni « ouvert » par erreur.
 * Exécution : npx tsx tests/discovery/r273-d1.test.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
let ok = 0, ko = 0;
const v = (l: string, c: boolean) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`); } };
const PAGE = readFileSync(join(__dirname, '..', '..', 'src/app/discovery/page.tsx'), 'utf8');
// 327b : les lectures et filtres vivent dans src/lib/discovery/lectures327b.ts (équivalence prouvée par r327b).
const MODULE = readFileSync(join(__dirname, '..', '..', 'src/lib/discovery/lectures327b.ts'), 'utf8');
const effet = PAGE.slice(PAGE.indexOf('const loadFirestoreProfiles = async'), PAGE.indexOf('}, [user, userProfile, refreshTick'));
v('D1-1 le chargement attend les drapeaux (flagsLoading) avant toute requête',
  /if \(flagsLoading\) return;/.test(effet) && effet.indexOf('if (flagsLoading) return;') < effet.indexOf('profilsVisibles327b(') && effet.indexOf('profilsVisibles327b(') > 0);
v('D1-2 l\'effet repart quand les drapeaux arrivent (flagsLoading, discoveryMode dans les dépendances)',
  /\}, \[user, userProfile, refreshTick, flagsLoading, discoveryMode(, [a-zA-Z0-9]+)*\]\);/.test(PAGE));
v('D1-3 échec du filtre participants-only = aucun profil (fermé), jamais « tout le monde »',
  /participants-only filter failed[\s\S]{0,120}visibles = \[\];/.test(MODULE) && !/all visible/.test(MODULE + effet));
v('D1-4 « Revoir » ne saute pas le filtre participants-only', /participantsSeulement: discoveryMode === 'participants-only' && !isAdminUser,/.test(effet) && !/bypassSwipeFilter/.test(MODULE));
v('D1-5 l\'admin garde la vue complète (modération)', /isAdminUser/.test(effet));
console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
