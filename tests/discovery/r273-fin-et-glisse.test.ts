/**
 * 273 lot 2 — R8 « Fin des profils » + glissé de la carte.
 * Exécution : npx tsx tests/discovery/r273-fin-et-glisse.test.ts
 *
 * A — la décision du glissé (module pur glisser273.ts)
 * B — le branchement dans /discovery : même action que ✕ / ♥, aucune action rouverte en fin de pile
 * C — l'écran R8 : lignes affichées seulement si elles marchent, couleurs = jetons, SVG, animations coupables
 * D — les textes FR / EN / DE
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  decisionGlisse, estGlisseHorizontal, styleCarte, decalageDepart, intensiteBouton,
  SEUIL_GLISSE_PX, DISTANCE_TOUCHER_PX,
} from '../../src/lib/discovery/glisser273';
import { defaultTranslations } from '../../src/context/LanguageContext';

let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, d ?? ''); } };
const RACINE = join(__dirname, '..', '..');
const lire = (p: string) => readFileSync(join(RACINE, p), 'utf8');
const PAGE = lire('src/app/discovery/page.tsx');
const FIN = lire('src/components/discovery/FinDesProfils273.tsx');
const sansCommentaires = (x: string) => x.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const FIN_CODE = sansCommentaires(FIN);
const HOOK = lire('src/lib/discovery/useGlisserCarte273.ts');
const CSS = lire('src/app/globals.css');

// ---------------------------------------------------------------- A
v('A1 glissé long à droite = J\'aime', decisionGlisse({ dx: SEUIL_GLISSE_PX + 1 }) === 'like');
v('A2 glissé long à gauche = Je passe', decisionGlisse({ dx: -(SEUIL_GLISSE_PX + 1) }) === 'pass');
v('A3 glissé court et lent : la carte revient', decisionGlisse({ dx: 50, vitesse: 0.1 }) === null);
v('A4 glissé court mais vif : part', decisionGlisse({ dx: 40, vitesse: 0.9 }) === 'like');
v('A5 vif mais dans l\'autre sens : revient', decisionGlisse({ dx: 40, vitesse: -0.9 }) === null);
v('A6 toucher (3 px) très vif : rien', decisionGlisse({ dx: 3, vitesse: 5 }) === null);
v('A7 actions fermées : rien ne part', decisionGlisse({ dx: 400, vitesse: 3, bloque: true }) === null);
v('A8 valeurs absurdes : rien', decisionGlisse({ dx: NaN as unknown as number, vitesse: Infinity }) === null);
v('A9 geste vertical : pas un glissé', !estGlisseHorizontal(5, 40) && !estGlisseHorizontal(30, 60));
v('A10 geste horizontal net : glissé', estGlisseHorizontal(DISTANCE_TOUCHER_PX + 2, 3));
v('A11 départ hors écran du bon côté', decalageDepart('like', 390) > 390 && decalageDepart('pass', 390) < -390);
v('A12 réduire les animations : ni rotation ni transition',
  !styleCarte(120, 'glisse', true).transform.includes('rotate(1') && styleCarte(500, 'depart', true).transition === 'none'
  && /rotate\(0\.00deg\)/.test(styleCarte(120, 'glisse', true).transform));
v('A13 au repos sans geste : aucune transformation', styleCarte(0, 'repos', false).transform === 'none');
v('A14 rotation bornée à 12°', /rotate\(12\.00deg\)/.test(styleCarte(9999, 'glisse', false).transform));
v('A15 intensité du bouton du bon côté seulement',
  intensiteBouton(48, 'like') === 0.5 && intensiteBouton(48, 'pass') === 0 && intensiteBouton(-500, 'pass') === 1);

// ---------------------------------------------------------------- B
v('B1 la page utilise le hook de glissé', /useGlisserCarte273\(\{/.test(PAGE));
v('B2 le glissé appelle handleLike / handlePass (mêmes fonctions que les boutons)',
  /onLike:\s*handleLike/.test(PAGE) && /onPass:\s*handlePass/.test(PAGE));
v('B3 les boutons passent par la même animation de départ',
  /onClick=\{\(\) => \{ void glisse\.partir\('pass'\); \}\}/.test(PAGE) && /onClick=\{\(\) => \{ void glisse\.partir\('like'\); \}\}/.test(PAGE));
v('B4 le glissé est fermé quand les actions le sont', /bloque:\s*actionsConsommees/.test(PAGE));
v('B5 la carte laisse défiler la page verticalement', /touch-action:\s*pan-y|touchAction:\s*'pan-y'/.test(PAGE));
v('B6 un glissé n\'ouvre pas la fiche (clic avalé après glissé)', /onClickCapture/.test(HOOK) && /preventDefault\(\)/.test(HOOK));
v('B7 handlePass / handleLike gardent leur ceinture « déjà consommé »',
  (PAGE.match(/if \(actionsConsommees\) return;/g) || []).length >= 2);
v('B8 en fin de pile la carte est remplacée par R8 (pas de boutons rouverts)',
  /currentProfile && !finDePile \?/.test(PAGE) && /<FinDesProfils273/.test(PAGE));
v('B9 le bandeau R1 posé sur la photo a disparu', !PAGE.includes('data-testid="discovery-fin-de-pile-bandeau"'));
v('B10 une nouvelle carte arrive au centre (clé du profil)', /cle:\s*String\(/.test(PAGE) && /\[cle\]/.test(HOOK));
v('B11 setState comparés (pas de boucle)', /prev === 0 \? prev : 0/.test(HOOK));

// ---------------------------------------------------------------- C
v('C1 « Revoir » passe par la confirmation (jamais resetProfiles en direct)',
  /onRevoir=\{[^}]*setConfirmerReprise\(true\)/.test(PAGE) && !/onRevoir=\{[^}]*resetProfiles/.test(PAGE));
v('C2 « Revoir » masqué quand il n\'y a aucun historique', /onRevoir=\{lastSeenProfile \|\| finDePile \?/.test(PAGE));
v('C3 aucune ligne sans fonction : ni « Élargir » ni « Me prévenir » ni pastilles',
  !/Élargir|Me prévenir|Partenaire de danse/.test(FIN_CODE + PAGE.slice(PAGE.indexOf('<FinDesProfils273'), PAGE.indexOf('<FinDesProfils273') + 1500)));
v('C4 « Inviter un ami » masqué sans code de parrainage', /onInviterAmi=\{codeInvitation273 \?/.test(PAGE));
v('C5 lien d\'invitation = page d\'inscription avec ?ref=, sous le bon chemin',
  /NEXT_PUBLIC_BASE_PATH/.test(PAGE) && /\/signup\?ref=\$\{encodeURIComponent\(codeInvitation273\)\}/.test(PAGE));
v('C6 aucun envoi depuis cet écran : « Inviter des membres » ouvre la page contacts', /router\.push\('\/profile\/contacts'\)/.test(PAGE));
v('C7 couleurs : aucun hex codé en dur dans R8', !/#[0-9a-fA-F]{3,8}\b/.test(FIN_CODE));
v('C8 icônes en SVG en ligne, aucun emoji', /<svg/.test(FIN_CODE) && !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(FIN_CODE));
v('C9 animations R8 définies et coupées par « réduire les animations »',
  /@keyframes d273-arrivee/.test(CSS) && /@keyframes d273-battement/.test(CSS) && /@keyframes d273-halo/.test(CSS)
  && /prefers-reduced-motion: reduce\)\s*\{[^}]*\.d273-arrivee/.test(CSS));
v('C11 « Revoir » ne saute plus le filtre participants-only', /participantsSeulement: discoveryMode === 'participants-only' && !isAdminUser,/.test(PAGE) && !/participants-only' && !bypassSwipeFilter/.test(PAGE));
v('C12 « Revoir » ne ramène que les PASSÉS : les likes restent filtrés (pas de second create-mutual)',
  // 327b : lectures dans src/lib/discovery/lectures327b.ts — likes TOUJOURS lus, passes sautées seulement pour « Revoir ».
  /const likesP = sansRejetNonTraite\(l\.likes\(o\.uid\)\);/.test(lire('src/lib/discovery/lectures327b.ts'))
  && /const passesP = o\.revoirPasses \? null :/.test(lire('src/lib/discovery/lectures327b.ts')) && /revoirPasses: bypassSwipeFilter/.test(PAGE));
v('C10 la ligne principale est « Inviter des membres Afroboost » (en tête)', FIN.indexOf("'membres'") < FIN.indexOf("'ami'"));

// ---------------------------------------------------------------- D
const cles = [...new Set([...FIN.matchAll(/t\('(d273_[a-z_0-9]+)'\)/g), ...PAGE.matchAll(/t\('(d273_[a-z_0-9]+)'\)/g)].map((m) => m[1]))];
v('D1 des clés d273_ sont utilisées', cles.length >= 10, cles.length);
for (const lang of ['fr', 'en', 'de'] as const) {
  const manq = cles.filter((k) => typeof defaultTranslations[lang][k] !== 'string' || !defaultTranslations[lang][k].trim());
  v(`D2 ${lang} : chaque clé est traduite`, manq.length === 0, manq);
}
v('D3 titre FR conforme à la maquette', defaultTranslations.fr.d273_fin_titre_1 === 'Tu as vu tous les profils' && defaultTranslations.fr.d273_fin_titre_2 === 'près de toi');
v('D4 le nom affiché est SporDate', /SporDate/.test(defaultTranslations.fr.d273_fin_texte) && !/Rencontre/.test(defaultTranslations.fr.d273_fin_texte));

console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
