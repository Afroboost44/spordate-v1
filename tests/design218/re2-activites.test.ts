/**
 * 218 — RE-2 ACTIVITÉS au nouveau design. Exécution : npx tsx tests/design218/re2-activites.test.ts
 * Lecture du code source : nouveau design ET aucune fonction perdue.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
let ok = 0, ko = 0;
const v = (l: string, c: boolean) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`); } };
const S = readFileSync(join(__dirname, '..', '..', 'src', 'app', 'activities', 'page.tsx'), 'utf8');
const PAGE = S.slice(S.indexOf('export default function ActivitiesPage'));
const CARTE = S.slice(S.indexOf('function ActivityCardComponent'), S.indexOf('export default function ActivitiesPage'));
const RB = readFileSync(join(__dirname, '..', '..', 'src', 'components', 'activities', 'ReserveButtonListing.tsx'), 'utf8');

v('A1 page sous la classe du nouveau design', /<div className="d218 container/.test(PAGE));
v('A2 titre « Activités » en serif', /<h1 className="d218-titre">\s*Activités\s*<\/h1>/.test(PAGE));
v('A3 recherche avec libellé « Rechercher » et champ du nouveau design', /\{t\('d218_activites_rechercher'\)\}<\/label>/.test(PAGE) && /className="d218-champ/.test(PAGE));
v('A4 « ⋯ » : préférences, inviter, aide', /<MenuPoints actions=\{ACTIONS_POINTS\.activites\} \/>/.test(PAGE));
v('A5 carte du nouveau design (plus d’ombre rose ni de saut au survol)', /d218-carte/.test(CARTE) && !/shadow-accent|hover:-translate-y-2/.test(CARTE));
v('A6 « Réserver » en pilule fine pleine largeur', /<ReserveButtonListing[\s\S]{0,900}className="d218-pilule-2 w-full"/.test(CARTE));
v('A7 plus de texte ni de prix en rose dans la carte et la page', !/text-accent/.test(CARTE) && !/text-accent|bg-accent/.test(PAGE));
v('A8 « Voir ma réservation » en pilule papier', /className="d218-pilule w-full"[\s\S]{0,120}\/sessions\/\$\{existingBookingId\}\?status=success/.test(CARTE));
v('A9 le bouton Réserver accepte le style du nouveau design sans rose au survol', /className=\{`font-semibold text-sm px-4 \$\{/.test(RB) && /\$\{className \?\? ''\}/.test(RB));
v('A10 aucun émoji', !/\p{Extended_Pictographic}/u.test(S));

v('B1 chargement des activités ; 339 : repli VIDE (jamais d\'activité inventée)', /AUCUNE_ACTIVITE: ActivityCard\[\] = \[\]/.test(S) && /setActivities\(data\.length > 0 \? data : AUCUNE_ACTIVITE\)/.test(PAGE));
v('B2 prochaine séance par activité', /setNextSessionByActivity\(map\)/.test(PAGE));
v('B3 recherche par ville + effacer', /setCitySearch\(e\.target\.value\)/.test(PAGE) && /onClick=\{\(\) => setCitySearch\(''\)\}/.test(PAGE));
v('B4 groupement par partenaire (nom, ville, nombre)', /partnerGroups/.test(PAGE) && /activité\{partnerActivities\.length > 1 \? 's' : ''\}/.test(PAGE));
v('B5 carte : médias plein écran, titre vers le détail, description, prochaine séance, prix, partage', /FullscreenLightbox/.test(CARTE) && /href=\{`\/activities\/\$\{activity\.activityId\}`\}/.test(CARTE) && /activity\.description/.test(CARTE) && /Prochaine séance/.test(CARTE) && /effectivePriceCHF === 0 \? 'Gratuit'/.test(CARTE) && /<ShareButton/.test(CARTE));
v('B6 lien « Rejoindre le réseau » pour les partenaires', /href="\/partner\/register"/.test(PAGE));

console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
