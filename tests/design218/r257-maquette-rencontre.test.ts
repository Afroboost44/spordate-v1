/**
 * 257 — maquette 10 « Rencontre » de l'espace membre (validée par le coach le 22/12 à 19:09).
 * Exécution : npx tsx tests/design218/r257-maquette-rencontre.test.ts — lecture du code source, aucune action réelle.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ongletsBarre } from '../../src/lib/design218/navigation';
let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, d ?? ''); } };
const SRC = join(__dirname, '..', '..', 'src');
const lire = (p: string) => readFileSync(join(SRC, p), 'utf8');
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '');

const page = lire('app/discovery/page.tsx');
const entete = lire('components/layout/header.tsx');
const barre = lire('components/layout/bottom-nav.tsx');
const css = lire('app/globals.css');
const trad = lire('context/LanguageContext.tsx');

// A — le jeton violet
v('A1 violet en JETON (--sv-violet), #B04FE0 seulement en valeur de secours', /--sv-violet: var\(--accueil-accent, #B04FE0\)/.test(css) && (sansCommentaires(css).match(/#B04FE0/gi) || []).length === 1);
v('A2 aucun hex codé en dur hors var() dans les fichiers touchés', [page, entete, barre].every((s) => !/(?<!, )#[0-9a-fA-F]{6}\b(?!\))/.test(sansCommentaires(s).replace(/var\([^)]*\)/g, ''))));
v('A3 palette des maquettes dans les jetons', ['#0A0A0B', '#121214', '#1D1D20', '#F4F2EE', '#A19E98'].every((x) => css.includes(x)));

// B — la carte : ✕ et cœur DANS la carte, centrés en bas, donc au-dessus de la barre
const carte = page.slice(page.indexOf('data-testid="discovery-carte"'), page.indexOf('data-testid="discovery-actions-259"'));
const sousCarte = page.slice(page.indexOf('data-testid="discovery-actions-259"'), page.indexOf('data-testid="discovery-actions-259"') + 2200);
v('B1 la carte remplit l’écran entre l’en-tête et la barre', /h-\[calc\(100dvh-var\(--d218-entete-h\)-var\(--d218-barre-h\)(-2\.75rem)?\)\]/.test(page)); // 273 lot 4 : moins la ligne des pastilles
v('B2 ✕ et cœur centrés au bas de la carte', /data-testid="discovery-actions"/.test(carte) && /absolute left-0 right-0 bottom-4[^"]*flex justify-center gap-\[18px\]/.test(carte) && carte.indexOf('discovery-action-pass') < carte.indexOf('discovery-action-like'));
v('B3 cœur plein violet (jeton), icônes SVG au trait', /discovery-action-like"[\s\S]{0,200}bg-\[color:var\(--sv-violet\)\]/.test(carte) && /<Icone218 nom="coeur"/.test(carte) && /<Icone218 nom="croix"/.test(carte));
v('B4 ✕ sur fond encre au filet', /discovery-action-pass"[\s\S]{0,200}bg-\[color:var\(--sv-encre\)\] border border-\[color:var\(--sv-trait\)\]/.test(carte));
v('B5 nom + âge réels, « ville · sports » réels', /currentProfile\.name\}\{typeof \(currentProfile as any\)\.age === 'number'/.test(carte) && /sportsReels/.test(carte) && /(computeAge\(user\.birthDate|agePublic\(user)/.test(page));
v('B6 259 (R1) : sous la carte, « Réserver un cours » + « Où pratiquer ? », traduits fr/en/de', /t\('r259_reserver_cours'\)/.test(sousCarte) && /t\('discovery_where_to_practice'\)/.test(sousCarte) && (trad.match(/r259_reserver_cours:/g) || []).length === 3);
v('B7 rien n’est retiré : chat direct dans le « ⋯ » ; Réserver et Où pratiquer sous la carte, câblés comme avant hors espace membre', carte.includes('discovery-action-chat') && /handleDirectChat\(\)/.test(carte) && !carte.includes('discovery-points-reserver') && ['discovery-points-reserver', 'discovery-points-lieux'].every((x) => sousCarte.includes(x)) && /handleBookSession\(\)/.test(sousCarte) && /setShowWherePracticeModal\(true\)/.test(sousCarte) && /router\.push\(`\/reserver/.test(sousCarte) && /router\.push\('\/lieux'\)/.test(sousCarte));
v('B8 portrait 3:4 sur ordinateur (pas de photo écrasée à 1280)', /md:w-auto md:aspect-\[3\/4\][^"]*"\s*\n?\s*data-testid="discovery-carte"/.test(page));

// C — la barre du bas : 4 onglets centrés, actif en violet, la même partout
const o = ongletsBarre({ integre: true, connecte: true });
v('C1 quatre onglets : Accueil, Chat, Live, SporDate (273)', o.map((x) => x.label).join() === 'Accueil,Chat,Live,SporDate');
v('C2 260 : écarts du site (4 colonnes, onglets 52 px, gap 3 px), actif violet souligné', /\.d218-barre \{[^}]*grid-template-columns: repeat\(4/.test(css) && /\.d218-barre a \{[^}]*gap: 3px;\s*min-height: 52px/.test(css) && /\.d218-barre a\[aria-current="page"\] \{ color: var\(--sv-violet\); \}/.test(css) && /a\[aria-current="page"\]::after/.test(css));

// D — l'en-tête : ☰, ←, titre, QR, cloche — une seule fois chacun
const bloc = entete.slice(entete.indexOf('data-testid="entete-257"'), entete.indexOf('</header>', entete.indexOf('data-testid="entete-257"')));
v('D1 QR → l’espace membre d’Afroboost (#mon-qr), cloche → /notifications', /\/#mon-qr`\}/.test(bloc) && /href="\/notifications"/.test(bloc));
v('D2 zéro doublon : pas de cloche dans le menu, pas d’icône chat dans l’en-tête', !/<NotificationBadge/.test(entete.slice(entete.indexOf('const MenuIntegre'), entete.indexOf('return (\n    <>'))) && !/Icone218 nom="chat"/.test(entete));
v('D4 zéro doublon : Activités (onglet Rencontre) hors du menu, titre en texte (Rencontres est dans le menu)', /DEJA_A_L_ECRAN = new Set\(\[[^\]]*'\/activities'/.test(entete) && /<span className="d218-titre-257"/.test(bloc));
v('D5 pas de défilement parasite sous la carte (plus de pb-20 en plus de l’espaceur)', !/className="pb-20/.test(lire('app/discovery/layout.tsx')));
v('D3 titre en Newsreader 24 px', /\.d218-titre-257 \{[^}]*font-family: var\(--sv-serif\); font-size: 24px/.test(css));

console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
