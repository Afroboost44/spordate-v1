/**
 * 273 lot 4 — préférences réellement appliquées + pastilles + « Élargir ma recherche » + pagination.
 * Exécution : npx tsx tests/discovery/r273-preferences.test.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PAYS_273, regionsDe273, nomPays273, nomRegion273, estPays273, estRegionDe273 } from '../../src/lib/geo/paysRegions273';
import {
  paysRegionProfil273, preferencePaysRegion273,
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
v('D1 lecture paginée (startAfter + continuerPagination273), plus de limite fixe à 50', /startAfter\(curseur/.test(effet) && /continuerPagination273\(/.test(lire('src/lib/discovery/lectures327b.ts')) && !/firestoreLimit\(50\)/.test(effet));  // 327b : pagination dans lectures327b.ts
v('D2 préférences appliquées APRÈS blocages et participants-only', effet.indexOf('filtrerPreferences273(') > effet.indexOf("discoveryMode === 'participants-only'")
  && effet.indexOf('profilsVisibles327b(') > 0 && effet.indexOf('filtrerPreferences273(') > effet.indexOf('profilsVisibles327b('));  // 327b : blocages + cercle dans lectures327b.ts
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
v('F1 /preferences enregistre intentions nettoyées avec les préférences', /updateUser\(user\.uid, \{ \.\.\.\(ecriture as Partial<UserProfile>\), intentions: normaliserIntentions273\(intentions\) \}\)/.test(PREF));
v('F2 /preferences : setState comparé (pas de boucle)', /setIntentions\(\(prev\) => \(prev\.join\(','\) === intentionsProfil \? prev/.test(PREF) && /\}, \[intentionsProfil\]\);/.test(PREF));
v('F3 intentions : champ non protégé, aucune règle à publier', !/'intentions'/.test(lire('firestore.rules')));

// G — consigne 299 : pays (ISO 3166-1) et région (ISO 3166-2), données embarquées
v('G1 tous les pays du monde, noms français', PAYS_273.length >= 249 && nomPays273('CH') === 'Suisse' && nomPays273('FR') === 'France' && nomPays273('CM') === 'Cameroun' && nomPays273('CA') === 'Canada');
v('G2 Suisse : 26 cantons, noms français', regionsDe273('CH').length === 26 && nomRegion273('CH-NE') === 'Neuchâtel' && nomRegion273('CH-GE') === 'Genève');
v('G3 France : régions de premier niveau (pas les départements)', regionsDe273('FR').some(([c]) => c === 'FR-IDF') && !regionsDe273('FR').some(([c]) => c === 'FR-75' || c === 'FR-01'));
v('G4 Cameroun : 10 régions', regionsDe273('CM').length === 10 && nomRegion273('CM-EN') === 'Extrême-Nord');
v('G5 Canada : 13 provinces et territoires', regionsDe273('CA').length === 13 && nomRegion273('CA-QC') !== '');
v('G6 liste fermée : région d\'un autre pays refusée', estRegionDe273('CH', 'CH-VD') && !estRegionDe273('CH', 'FR-IDF') && !estPays273('XX'));
v('G7 aucune donnée chargée par appel externe (JSON du dépôt)', !/fetch\(|https?:\/\//.test(sansComm(lire('src/lib/geo/paysRegions273.ts'))));
type G = { id: string; countryCode?: string; regionCode?: string; canton?: string; age: number | null };
const G_: G[] = [
  { id: 'n', countryCode: 'CH', regionCode: 'CH-NE', age: 30 },
  { id: 'g', countryCode: 'CH', regionCode: 'CH-GE', age: 30 },
  { id: 's', countryCode: 'CH', age: 30 },
  { id: 'f', countryCode: 'FR', regionCode: 'FR-IDF', age: 30 },
  { id: 'y', countryCode: 'CM', regionCode: 'CM-CE', age: 30 },
  { id: 'q', countryCode: 'CA', regionCode: 'CA-QC', age: 30 },
  { id: 'x', age: 30 },
  { id: 'k', canton: 'NE', age: 30 },
];
const gid = (r: { gardes: G[] }) => r.gardes.map((p) => p.id).join('');
const ag = (p: G) => p.age;
v('G8 pays Suisse : les autres pays retirés, profil sans pays GARDÉ, ancien canton lu', gid(filtrerPreferences273(G_, { countryCode: 'CH' }, 'tout', ag)) === 'ngsxk');
const gn = filtrerPreferences273(G_, { countryCode: 'CH', regionCode: 'CH-NE' }, 'tout', ag);
v('G9 région Neuchâtel : Genève retiré, sans région et sans pays gardés', gid(gn) === 'nsxk' && gn.exclusPreferences === 4, gn);
v('G10 région Genève (2e région) : Neuchâtel et ancien canton NE retirés', gid(filtrerPreferences273(G_, { countryCode: 'CH', regionCode: 'CH-GE' }, 'tout', ag)) === 'gsx');
v('G11 pays France', gid(filtrerPreferences273(G_, { countryCode: 'FR' }, 'tout', ag)) === 'fx');
v('G12 pays Cameroun', gid(filtrerPreferences273(G_, { countryCode: 'CM' }, 'tout', ag)) === 'yx');
v('G13 pays Canada, région Québec', gid(filtrerPreferences273(G_, { countryCode: 'CA', regionCode: 'CA-QC' }, 'tout', ag)) === 'qx');
v('G14 région incohérente avec le pays : ignorée', JSON.stringify(preferencePaysRegion273({ countryCode: 'CH', regionCode: 'FR-IDF' })) === '{"pays":"CH","region":null}');
v('G15 sans préférence de pays : personne retiré', gid(filtrerPreferences273(G_, {}, 'tout', ag)) === 'ngsfyqxk');
v('G16 ancien canton invalide ignoré ; region seule donne le pays', JSON.stringify(paysRegionProfil273({ canton: 'Genève' })) === '{"pays":null,"region":null}'
  && JSON.stringify(paysRegionProfil273({ regionCode: 'FR-IDF' })) === '{"pays":"FR","region":"FR-IDF"}');
v('G17 ancienne préférence « country » (texte) jamais appliquée', gid(filtrerPreferences273(G_, { country: 'France' } as never, 'tout', ag)) === 'ngsfyqxk');
// H — /preferences et profil (consigne 299)
const PREF2 = sansComm(lire('src/app/preferences/page.tsx'));
v('H1 /preferences : religion, distance et quartier retirés de l\'écran', !/religions/.test(PREF2) && !/maxDistanceKm/.test(PREF2) && !/neighborhood/.test(PREF2) && !/Religion(?!273)/.test(PREF2));
v('H2 /preferences : pays et région ISO (countryCode / regionCode)', /<ChoixPaysRegion273/.test(PREF2) && /update\('countryCode'/.test(PREF2) && /update\('regionCode'/.test(PREF2));
v('H3 phrase « filtrent » = seulement ce qui filtre ; le reste annoncé comme non filtrant', /t\('d273_prefs_filtrent'\)/.test(PREF2) && /t\('d273_prefs_non_filtrant'\)/.test(PREF2)
  && !/Ces critères filtrent les profils que tu vois dans Découverte\./.test(PREF2) && !/distance|religion|quartier/i.test((TR.match(/d273_prefs_filtrent: "([^"]*)"/) || ['', ''])[1]));
v('H4 aucune valeur supprimée : l\'enregistrement repart des préférences existantes', /setPrefs\(\{ \.\.\.userProfile\.matchingPreferences \}\)/.test(PREF2));
v('H5 profil : religion plus demandée ni affichée', !/religion/.test(sansComm(lire('src/components/profile/ProfileExtrasEditor.tsx'))) && !/religion/i.test(sansComm(lire('src/components/profile/ProfileInfoList.tsx'))));
v('H6 profil : une seule entrée pays/région', (sansComm(lire('src/app/profile/page.tsx')).match(/<PaysRegionProfil273/g) || []).length === 1
  && !/countryCode/.test(sansComm(lire('src/app/profile/infos/page.tsx'))));
v('H7 entrée profil : setState comparé, champs du propriétaire', /setPays\(\(prev\) => \(prev === p0 \? prev : p0\)\)/.test(lire('src/components/geo/PaysRegionProfil273.tsx'))
  && /updateUser\(uid, \{ countryCode: pays, regionCode: region \}\)/.test(lire('src/components/geo/PaysRegionProfil273.tsx'))
  && !/'countryCode'|'regionCode'/.test(lire('firestore.rules')));
v('H8 Découverte ne charge pas les listes (codes seulement)', !/paysRegions273/.test(lire('src/app/discovery/page.tsx')) && !/paysRegions273/.test(lire('src/lib/discovery/preferences273.ts')));
// I — revue de sécurité : le code n'écrit plus jamais religion / religions et n'efface pas la valeur existante
const PROF = sansComm(lire('src/app/profile/page.tsx'));
v('I1 /profile : les DEUX chemins d\'enregistrement passent par l\'écriture champ par champ', (PROF.match(/ecritureMapSansReligion273\('profileExtras'/g) || []).length === 2
  && !/profileExtras: cleanedExtras/.test(PROF) && !/cleanedExtras/.test(PROF));
v('I2 /preferences : écriture champ par champ, plus de map entière', /ecritureMapSansReligion273\('matchingPreferences', cleaned/.test(PREF2) && !/matchingPreferences: cleaned/.test(PREF2));
v('I3 aucune autre écriture des maps entières dans src', !/(profileExtras|matchingPreferences): (cleaned|prefs|profileExtras)\b/.test(PROF + PREF2));
console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
