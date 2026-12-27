/**
 * 339 (coach 25/12) — pied de page sans Twitter ni LinkedIn, « © … SporDate », photos Lucas Vuitel alternées
 * sur les cartes d'offre sans média, « Réserver un cours » de l'affiche 3 -> /activities.
 * Exécution : npx tsx tests/design218/r339-pied-photos.test.ts
 */
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { mediaCours335, PHOTOS_DEFAUT_335 } from '../../src/lib/duo259/media335';
import { AFFICHES_331, cheminAffiche331 } from '../../src/lib/discovery/affiches331';
let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, d ?? ''); } };
const RACINE = join(__dirname, '..', '..');
const lire = (p: string) => readFileSync(join(RACINE, p), 'utf8');
const pied = lire('src/components/layout/footer.tsx');
const lang = lire('src/context/LanguageContext.tsx');
const comp = lire('src/components/duo259/ActivitesCoach326.tsx');

v('P1 plus de lien Twitter ni LinkedIn dans le pied', !/Twitter|Linkedin|LinkedIn/.test(pied.replace(/\{\/\*[\s\S]*?\*\/\}/g, '')));
v('P2 plus de lien vide href="#" dans le pied', !pied.includes('href="#"'));
v('P3 mention du bas « SporDate », plus « Spordateur »', /getFullYear\(\)\} SporDate — Neuchâtel/.test(pied) && !/\} Spordateur/.test(pied));
v('P4 les liens CGU / confidentialité / mentions restent', ['/terms', '/privacy', '/legal'].every((h) => pied.includes(`href="${h}"`)));
v('P6 339 page partenaires : « 2026 SporDate — Neuchâtel » (FR/EN/DE), plus Genève', ['2026 SporDate — Neuchâtel, Suisse', '2026 SporDate — Neuchâtel, Switzerland', '2026 SporDate — Neuenburg, Schweiz'].every((x) => lang.includes(`partners_footer_copyright: "${x}"`)) && !/partners_footer_copyright: "[^"]*(Genève|Geneva|Genf|Spordateur)/.test(lang));
v('P7 339 pieds des e-mails FR/EN/DE : « © 2026 SporDate »', (lire('src/lib/email/templates.ts').match(/'© 2026 SporDate · /g) || []).length === 3 && !lire('src/lib/email/templates.ts').includes('© 2026 Spordateur'));
v('P5 footer_copyright FR/EN/DE = « © 2026 SporDate »', (lang.match(/footer_copyright: "© 2026 SporDate\./g) || []).length === 3 && !/footer_copyright: "© 2026 Spordateur/.test(lang));

const srcs = [0, 1, 2, 3].map((i) => mediaCours335({}, '', i).src);
v('F1 3 photos Lucas Vuitel distinctes', new Set(PHOTOS_DEFAUT_335).size === 3);
v('F2 elles alternent d\'une carte à l\'autre (0,1,2 puis 0)', srcs[0] !== srcs[1] && srcs[1] !== srcs[2] && srcs[0] !== srcs[2] && srcs[3] === srcs[0], srcs);
v('F3 rang absent ou faux -> 1re photo (jamais de gris)', mediaCours335({}).src === PHOTOS_DEFAUT_335[0] && mediaCours335({}, '', -1).src === PHOTOS_DEFAUT_335[0] && mediaCours335({}, '', 1.5).src === PHOTOS_DEFAUT_335[0]);
v('F4 un vrai média du coach passe avant l\'alternance', mediaCours335({ thumbnail: 'https://res.cloudinary.com/x/image/upload/a.jpg' }, '', 1).type === 'image');
v('F5 la carte passe son rang (366 : et l\'origine des médias)', /mediaCours335\(c, base, i[,)]/.test(comp));
v('F6 les 3 fichiers existent dans public/', PHOTOS_DEFAUT_335.every((p) => statSync(join(RACINE, 'public', p)).size > 10000));
v('F7 chaque photo garde le crédit', [0, 1, 2].every((i) => { const m = mediaCours335({}, '', i); return m.type === 'defaut' && m.credit === 'Photo : Lucas Vuitel - MaVu'; }));

v('R1 affiche 3 « Réserver un cours » -> /activities (dans l\'espace aussi)', AFFICHES_331[2].cible === 'reserver' && cheminAffiche331('reserver', true) === '/activities' && cheminAffiche331('reserver', false) === '/activities');
v('R2 « Réserver pour deux » inchangé', cheminAffiche331('reserverDeux', true) === '/reserver');

const esp = lire('src/lib/duo259/espace.ts');
v('L1 339 lecture en direct : /cours sans cache navigateur (no-store), en POST', esp.includes("cache: 'no-store'") && /method: 'POST'/.test(esp));
v('L2 339 relecture au retour sur la page (visibilitychange + focus), nettoyée au démontage', comp.includes("addEventListener('visibilitychange', relire)") && comp.includes("removeEventListener('visibilitychange', relire)") && comp.includes("removeEventListener('focus', relire)"));
v('L3 339 pas de boucle : même réponse -> même objet (prev), effet sans dépendance', comp.includes('JSON.stringify(prev) === JSON.stringify(c) ? prev : c') && /relire\);\n    return \(\) => \{[^}]*\};\n  \}, \[\]\);/.test(comp));
v('L4 339 aucun stockage local du catalogue', !/localStorage\.setItem|sessionStorage\.setItem/.test(comp + esp));
console.log(`\n${ok} PASS · ${ko} FAIL`);
if (ko) process.exit(1);
