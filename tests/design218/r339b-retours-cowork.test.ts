/**
 * 339 (retours Cowork 25/12) — (1) deux cours du même nom se distinguent (rythme réel sous le titre) ;
 * (2) « Réserver pour deux » ouvre l'étape 2 avec « Avec quelqu'un » coché ; (4) aucune activité inventée ni image
 * d'Internet sur la page Activités, fond encre (jamais gris) pendant le chargement de l'image.
 * Exécution : npx tsx tests/design218/r339b-retours-cowork.test.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rythme339, jourHeure339 } from '../../src/lib/duo259/horaire339';
let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, d ?? ''); } };
const RACINE = join(__dirname, '..', '..');
const lire = (p: string) => readFileSync(join(RACINE, p), 'utf8');
const comp = lire('src/components/duo259/ActivitesCoach326.tsx');
const duo = lire('src/components/duo259/ReserverDuo.tsx');
const act = lire('src/app/activities/page.tsx');
const lang = lire('src/context/LanguageContext.tsx');

// (1) rythme — vraies dates du banc 339 (copie des vraies offres)
const mer = [{ occ: '2026-12-30T18:45:00', libelle: 'Mer. 30 déc. · 18:45' }, { occ: '2027-01-06T18:45:00' }, { occ: '2027-01-13T18:45:00' }];
const dim = [{ occ: '2027-01-03T18:30:00', libelle: 'Dim. 3 janv. · 18:30' }, { occ: '2027-01-10T18:30:00' }];
v('R1 jour/heure : mercredi = 3, dimanche = 0', jourHeure339(mer[0].occ)?.jour === 3 && jourHeure339(dim[0].occ)?.jour === 0 && jourHeure339(mer[0].occ)?.heure === '18:45');
v('R2 cours hebdomadaire -> « chaque <jour> · HH:MM »', JSON.stringify(rythme339(mer)) === JSON.stringify({ type: 'hebdo', jour: 3, heure: '18:45' }));
v('R3 les 2 « Cours à l\'unité » du banc ont des rythmes DIFFÉRENTS', JSON.stringify(rythme339(mer)) !== JSON.stringify(rythme339(dim)));
v('R4 une seule date -> la date elle-même', JSON.stringify(rythme339([mer[0]])) === JSON.stringify({ type: 'date', libelle: 'Mer. 30 déc. · 18:45' }));
v('R5 dates irrégulières -> la 1re date (jamais un faux « chaque »)', rythme339([mer[0], dim[0]])?.type === 'date');
v('R6 rien -> null (rien d\'affiché)', rythme339([]) === null && jourHeure339('n\'importe quoi') === null);
v('R7 la carte affiche le rythme sous le titre (aucune donnée changée)', comp.includes('rythme339(c.dates)') && comp.includes('data-testid="r339-rythme"') && comp.includes('r339_chaque_${rythme.jour}'));
v('R8 jours traduits FR/EN/DE (7 × 3)', [0, 1, 2, 3, 4, 5, 6].every((i) => (lang.match(new RegExp(`r339_chaque_${i}:`, 'g')) || []).length === 3) && lang.includes('r339_chaque_3: "Chaque mercredi"'));
// (2) pour deux
v('D1 « Réserver pour deux » envoie pour=deux', comp.includes('/reserver?cours=${encodeURIComponent(c.course_id)}&pour=deux'));
v('D2 pour=deux : « Avec quelqu\'un » (invite) coché d\'office, jamais « Seul(e) »', duo.includes("prenomMatch ? 'match' : pourDeux ? 'invite' : 'seul'"));
v('D3 pour=deux + UN cours avec une date : directement l\'étape 2', duo.includes('if (pourDeux && filtreCours.length === 1 && cours[0].dates[0]) setEtape(2);'));
v('D4 sans pour=deux : comportement d\'avant (Seul(e), étape 1)', /useState<1 \| 2 \| 3>\(1\)/.test(duo));
// (4) page Activités
v('A1 plus aucune activité inventée (ni « Afroboost — Cours collectif », ni 25 CHF Genève)', !act.includes("title: 'Afroboost — Cours collectif'") && !act.includes('AFROBOOST_FALLBACK') && act.includes('const AUCUNE_ACTIVITE: ActivityCard[] = [];'));
v('A2 aucune image d\'Internet (picsum) dans le code exécuté', !/https:\/\/picsum\.photos/.test(act));
v('A3 sans média : photo locale Lucas Vuitel + crédit', act.includes('photoLocale339(activity.activityId)') && act.includes('data-testid="r339-credit"'));
v('A4 bloc image : fond encre pendant le chargement (jamais gris)', act.includes("background: 'var(--sv-encre)'"));
v('A5 liste vide : message court traduit', act.includes('data-testid="r339-aucune-activite"') && (lang.match(/r339_aucune_activite:/g) || []).length === 3);

console.log(`\n${ok} PASS · ${ko} FAIL`);
if (ko) process.exit(1);
