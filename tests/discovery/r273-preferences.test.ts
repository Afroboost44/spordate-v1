/**
 * 273 lot 4 — préférences réellement appliquées + pastilles + « Élargir ma recherche » + pagination.
 * Exécution : npx tsx tests/discovery/r273-preferences.test.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  filtrerPreferences273, actionElargir273, plageAge273, normaliserIntentions273, continuerPagination273,
  estPastille273, INTENTIONS_273, TAILLE_PAGE_273, PAGES_MAX_273,
} from '../../src/lib/discovery/preferences273';

let ok = 0, ko = 0;
const v = (l: string, c: boolean, x?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, x ?? ''); } };
const lire = (f: string) => readFileSync(join(__dirname, '..', '..', f), 'utf8');
const sansComm = (x: string) => x.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

type P = { id: string; gender?: string; intentions?: unknown; age: number | null };
const P_: P[] = [
  { id: 'a', gender: 'female', intentions: ['danse', 'amis'], age: 25 },
  { id: 'b', gender: 'male', intentions: ['sport'], age: 40 },
  { id: 'c', gender: 'female', age: null },
  { id: 'd', gender: 'other', intentions: ['danse'], age: 70 },
];
const age = (p: P) => p.age;
const ids = (r: { gardes: P[] }) => r.gardes.map((p) => p.id).join('');

// A — module pur
v('A1 sans préférence, « Tout » : personne n\'est retiré', ids(filtrerPreferences273(P_, undefined, 'tout', age)) === 'abcd');
const r2 = filtrerPreferences273(P_, {}, 'danse', age);
v('A2 pastille « danse » : seuls ceux qui l\'ont déclarée', ids(r2) === 'ad' && r2.exclusPastille === 2 && r2.exclusPreferences === 0, r2);
const r3 = filtrerPreferences273(P_, { interestedIn: 'female' }, 'tout', age);
v('A3 interestedIn female : genre appliqué (other exclu)', ids(r3) === 'ac' && r3.exclusPreferences === 2, r3);
v('A4 interestedIn both : aucun filtre de genre', ids(filtrerPreferences273(P_, { interestedIn: 'both' }, 'tout', age)) === 'abcd');
const r5 = filtrerPreferences273(P_, { ageRange: { min: 20, max: 45 } }, 'tout', age);
v('A5 âge 20-45 : 70 ans exclu, âge inconnu GARDÉ', ids(r5) === 'abc' && r5.exclusPreferences === 1, r5);
v('A6 plage 18-99 = aucun filtre', plageAge273({ ageRange: { min: 18, max: 99 } }) === null);
v('A7 plage incohérente (min > max) = aucun filtre', plageAge273({ ageRange: { min: 60, max: 30 } }) === null);
v('A8 bornes ramenées dans 18-99', JSON.stringify(plageAge273({ ageRange: { min: 10, max: 120 } })) === 'null'
  && JSON.stringify(plageAge273({ ageRange: { min: 30, max: 120 } })) === '{"min":30,"max":99}');
v('A9 intentions nettoyées (ordre canonique, sans doublon ni inconnu)',
  JSON.stringify(normaliserIntentions273(['amour', 'x', 'danse', 'danse', 3])) === '["danse","amour"]' && normaliserIntentions273('danse').length === 0);
v('A10 pastilles reconnues', estPastille273('tout') && INTENTIONS_273.every(estPastille273) && !estPastille273('x'));
v('A11 intentions = pastilles de la maquette R8 (5 + Tout)', INTENTIONS_273.join(',') === 'danse,sport,amis,couple,amour');
// B — Élargir
v('B1 rien de retiré : « Élargir » absent', actionElargir273({ exclusPastille: 0, exclusPreferences: 0 }, 'tout') === null);
v('B2 pastille qui retire : retour à « Tout » d\'abord', actionElargir273({ exclusPastille: 3, exclusPreferences: 2 }, 'danse') === 'tout');
v('B3 préférences qui retirent : ouvrir /preferences', actionElargir273({ exclusPastille: 0, exclusPreferences: 2 }, 'tout') === 'preferences');
v('B4 pastille sans effet mais préférences qui retirent : /preferences', actionElargir273({ exclusPastille: 0, exclusPreferences: 1 }, 'sport') === 'preferences');
// C — pagination
v('C1 page pleine : on continue', continuerPagination273(TAILLE_PAGE_273, 1));
v('C2 page incomplète : on s\'arrête', !continuerPagination273(TAILLE_PAGE_273 - 1, 1));
v('C3 au plus 4 pages (200 lectures)', PAGES_MAX_273 === 4 && !continuerPagination273(TAILLE_PAGE_273, PAGES_MAX_273));

// D — branchement Découverte
const PAGE = sansComm(lire('src/app/discovery/page.tsx'));
const effet = PAGE.slice(PAGE.indexOf('const loadFirestoreProfiles = async'), PAGE.indexOf('}, [user, userProfile, refreshTick'));
v('D1 lecture paginée (startAfter + continuerPagination273), plus de limite fixe à 50', /startAfter\(dernier\)/.test(effet) && /continuerPagination273\(/.test(effet) && !/firestoreLimit\(50\)/.test(effet));
v('D2 préférences appliquées APRÈS blocages et participants-only', effet.indexOf('filtrerPreferences273(') > effet.indexOf("discoveryMode === 'participants-only'")
  && effet.indexOf('filtrerPreferences273(') > effet.indexOf('blockSet.has'));
v('D3 lit matchingPreferences et la pastille', /filtrerPreferences273\(\s*visibleUsers,\s*userProfile\?\.matchingPreferences,\s*pastille273/.test(effet));
v('D4 compteur des exclus comparé avant setState (pas de boucle)', /setExclus273\(\(prev\) =>[\s\S]{0,200}\? prev/.test(effet));
v('D5 la pastille relance le chargement (dépendance primitive)', /\}, \[user, userProfile, refreshTick, flagsLoading, discoveryMode, pastille273\]\);/.test(PAGE));
v('D6 pastilles affichées pour un connecté', /\{user && \(\s*<Pastilles273 t=\{t\} valeur=\{pastille273\} onChange=\{setPastille273\} \/>/.test(PAGE));
v('D7 « Élargir » passé à R8 et à l\'état vide, seulement s\'il existe', /onElargir=\{elargir273\}/.test(PAGE) && /\{elargir273 && \(/.test(PAGE));
v('D8 la carte laisse la place aux pastilles (hauteur − 2.75rem)', /var\(--d218-barre-h\)-2\.75rem\)/.test(PAGE));
// E — écran R8 et pastilles
const FIN = lire('src/components/discovery/FinDesProfils273.tsx');
v('E1 R8 : ligne « Élargir » seulement si onElargir', /if \(onElargir\) lignes\.push\(\{ id: 'elargir'/.test(FIN));
v('E2 R8 : « Élargir » avant « Revoir » (ordre de la maquette)', FIN.indexOf("if (onElargir)") < FIN.indexOf("if (onRevoir)"));
const PAS = lire('src/components/discovery/Pastilles273.tsx');
v('E3 pastilles : radiogroup accessible, aucune couleur en dur', /role="radiogroup"/.test(PAS) && /role="radio"/.test(PAS) && !/#[0-9a-fA-F]{6}/.test(sansComm(PAS)));
const TR = lire('src/context/LanguageContext.tsx');
const cles = ['d273_fin_elargir', 'd273_fin_elargir_sous', 'd273_pastilles_label', 'd273_prefs_cherche', 'd273_prefs_cherche_sous', ...['tout', ...INTENTIONS_273].map((p) => `d273_pastille_${p}`)];
v('E4 textes en FR, EN, DE', cles.every((c) => (TR.match(new RegExp(`\\b${c}:`, 'g')) || []).length === 3));
v('E5 sous-titre honnête : pas de « Distance » (non branchée)', !/d273_fin_elargir_sous: "[^"]*[Dd]istance/.test(TR));
// F — /preferences
const PREF = sansComm(lire('src/app/preferences/page.tsx'));
v('F1 /preferences enregistre intentions nettoyées avec les préférences', /updateUser\(user\.uid, \{ matchingPreferences: cleaned as any, intentions: normaliserIntentions273\(intentions\) \}\)/.test(PREF));
v('F2 /preferences : setState comparé (pas de boucle)', /setIntentions\(\(prev\) => \(prev\.join\(','\) === intentionsProfil \? prev/.test(PREF) && /\}, \[intentionsProfil\]\);/.test(PREF));
v('F3 intentions : champ non protégé, aucune règle à publier', !/'intentions'/.test(lire('firestore.rules')));

console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
