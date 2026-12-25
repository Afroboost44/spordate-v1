/**
 * 331 (GO du coach, 25/12) — affiches SporDate dans Découverte, codées à l'identique de la maquette validée
 * (~/afroboost-qa/331/maquette.html). Exécution : npx tsx tests/design218/r331-affiches.test.ts
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { AFFICHES_331, cheminAffiche331, photoAffiche331, cheminLocalSur, CREDIT_AFFICHES_331, PHOTOS_DEFAUT_331 } from '../../src/lib/discovery/affiches331';
import { defaultTranslations } from '../../src/context/LanguageContext';
let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, d ?? ''); } };
const RACINE = join(__dirname, '..', '..');
const lire = (p: string) => readFileSync(join(RACINE, p), 'utf8');
const comp = lire('src/components/discovery/Affiches331.tsx');
const page = lire('src/app/discovery/page.tsx');
const css = lire('src/app/globals.css');
const bloc331 = css.slice(css.indexOf('/* 331 —'));

// A — contenu de la maquette validée
v('A1 trois affiches ; 336 : « Viens à deux » EN PREMIER', AFFICHES_331.map((a) => a.id).join(',') === 'deux,danse,cours');
v('A2 « Compléter mon profil » -> page profil existante', cheminAffiche331('profil', false) === '/profile' && cheminAffiche331('profil', true) === '/profile');
v('A3 336 « Réserver pour deux » -> /reserver dans l\'espace, /activities sinon', AFFICHES_331[0].cible === 'reserverDeux' && cheminAffiche331('reserverDeux', true) === '/reserver' && cheminAffiche331('reserverDeux', false) === '/activities');
v('A4 « Réserver un cours » -> /reserver dans l\'espace, /activities sinon (comme Fin des profils)', cheminAffiche331('reserver', true) === '/reserver' && cheminAffiche331('reserver', false) === '/activities');
v('A5 repère « n / 3 » affiché', /\{rang \+ 1\} \/ \{AFFICHES_331\.length\}/.test(comp));
const fr = defaultTranslations.fr as Record<string, string>;
v('A6 textes français de la maquette', fr.r331_a1_titre === 'Rencontre quelqu’un' && fr.r331_a1_em === 'en dansant.' && fr.r331_a2_titre === 'Viens à deux,'
  && fr.r331_a2_em === 'c’est plus fun.' && fr.r331_a3_titre === 'Essaie un cours' && fr.r331_a3_em === 'près de chez toi.'
  && fr.r331_a1_bouton === 'Compléter mon profil' && fr.r331_a2_bouton === 'Réserver pour deux' && /couple/.test(fr.r331_a2_texte) && fr.r331_a3_bouton === 'Réserver un cours'
  && fr.r331_glisse === 'Glisse pour la suite' && fr.r331_aucun === 'Aucun profil pour l’instant');

// B — jamais l'air d'un faux profil, aucune promesse
const textes331 = (['fr', 'en', 'de'] as const).flatMap((l) => Object.entries(defaultTranslations[l] as Record<string, string>).filter(([k]) => k.startsWith('r331_')).map(([, t]) => t));
v('B1 aucune promesse de cours offert / gratuit', !textes331.some((t) => /offert|gratuit|free|gratis|kostenlos|geschenkt/i.test(t)), textes331.filter((t) => /offert|gratuit|free/i.test(t)));
v('B2 aucun % de match, âge, prénom ni lieu dans l\'affiche', !/match|matchScore|\.age\b|\.name\b|location/.test(comp));
v('B3 pas de ✕ ni de cœur (J\'aime / Passer)', !/discovery-action-(pass|like)|nom="croix"|d218_decouverte_(passer|like)/.test(comp));
v('B4 un seul bouton par affiche', (comp.match(/<button /g) || []).length === 1);
v('B5 aucun emoji', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(comp + bloc331));

// C — place dans la pile, à l'identique de la carte de profil
v('C1 même conteneur que la carte de Découverte (hauteur, largeur, 3:4 sur ordinateur, rayon 20)',
  comp.includes('h-[calc(100dvh-var(--d218-entete-h)-var(--d218-barre-h)-2.75rem)] min-h-[440px]') && comp.includes('md:aspect-[3/4]') && comp.includes('rounded-[20px]')
  && page.includes('h-[calc(100dvh-var(--d218-entete-h)-var(--d218-barre-h)-2.75rem)] min-h-[440px]'));
v('C2 même glissé que les profils (useGlisserCarte273 + styleCarte)', comp.includes('useGlisserCarte273(') && comp.includes('styleCarte('));
v('C3 après les vrais profils (fin de pile) ou seules (personne)', /affiches331Visibles = !affiches331\.finies && \(finDePile \|\| \(!currentProfile && !loadingProfiles && !repliEnCours\)\)/.test(page)
  && page.includes('<Affiches331 t={t} seules={!finDePile}'));
v('C4 l\'écran « Fin des profils » et l\'état « aucun profil » restent, après les affiches', page.includes('<FinDesProfils273') && page.includes('data-testid="discovery-aucun-profil"'));
v('C5 pendant le chargement : jamais d\'affiche', /!loadingProfiles && !repliEnCours/.test(page));
v('C6 affiches vues retenues pour l\'onglet (sessionStorage)', comp.includes('sessionStorage.setItem(CLE_AFFICHES_331'));

// D — charte
v('D1 aucune nouvelle couleur (hex) dans le CSS 331', !/#[0-9a-fA-F]{3,8}\b/.test(bloc331) && !/#[0-9a-fA-F]{3,8}\b/.test(comp));
v('D2 animations coupées si « réduire les animations »', /prefers-reduced-motion: reduce[\s\S]*d331-arrivee/.test(bloc331));
// 336 — photos de Lucas Vuitel (une par affiche), servies par SporDate, crédit affiché, violet « Léger 1 »
v('D3 336 une photo locale par affiche (public/affiches331), aucune adresse externe',
  (['deux', 'danse', 'cours'] as const).every((id) => PHOTOS_DEFAUT_331[id] === `/affiches331/${id}.jpg` && statSync(join(RACINE, 'public', PHOTOS_DEFAUT_331[id])).size > 10000)
  && !/https?:\/\//.test(comp));
v('D4 chemin de la photo préfixé par le basePath', photoAffiche331('deux', '/rencontre/').src === '/rencontre/affiches331/deux.jpg' && comp.includes("photoAffiche331(a.id, process.env.NEXT_PUBLIC_BASE_PATH || '')"));
v('D4b 336 crédit « Photo : Lucas Vuitel - MaVu » affiché avec la photo par défaut', CREDIT_AFFICHES_331 === 'Photo : Lucas Vuitel - MaVu' && photoAffiche331('cours').credit && comp.includes('{CREDIT_AFFICHES_331}'));
v('D4c 336 source future (A/B) : seul un chemin local sûr remplace la photo, sinon la photo par défaut',
  photoAffiche331('danse', '', { danse: '/medias/x.jpg' }).src === '/medias/x.jpg' && !photoAffiche331('danse', '', { danse: '/medias/x.jpg' }).credit
  && ['https://evil.example/x.jpg', '//evil.example/x.jpg', '/a/../b.jpg', 'javascript:alert(1)', '/x.jpg" onerror="', 42, null].every((c) => !cheminLocalSur(c))
  && photoAffiche331('danse', '', { danse: 'https://evil.example/x.jpg' }).src === '/affiches331/danse.jpg');
v('D4d 336 violet « Léger 1 » : grayscale(.6) contrast(1.05) brightness(.95), teinte .30',
  bloc331.includes('.d331-photo { filter: grayscale(.6) contrast(1.05) brightness(.95); }') && /\.d331-teinte \{[^}]*opacity: \.30;/.test(bloc331));
v('D4e 336 l\'ancienne photo d\'accueil n\'est plus servie', !existsSync(join(RACINE, 'public/affiches331/salle.jpg')));

// E — traductions
for (const l of ['fr', 'en', 'de'] as const) {
  const dico = defaultTranslations[l] as Record<string, string>;
  const cles = Object.keys(defaultTranslations.fr).filter((k) => k.startsWith('r331_'));
  v(`E1 ${l} : ${cles.length} clés r331 traduites`, cles.length === 15 && cles.every((k) => typeof dico[k] === 'string' && dico[k].trim()));
}
const utilisees = [...comp.matchAll(/t\(`r331_\$\{a\.cle\}_(titre|em|texte|bouton)`\)/g)].length + [...comp.matchAll(/t\('(r331_[a-z0-9_]+)'\)/g)].length;
v('E2 le composant lit les clés r331', utilisees >= 7, utilisees);

console.log(`\n${ok} PASS · ${ko} FAIL`);
if (ko) process.exit(1);
