/**
 * 252 — Rencontre s'ouvre tout de suite (squelette) + une seule icône Chat.
 * Exécution : npx tsx tests/design218/r252-ouverture-chat.test.ts — lecture des sources + fonctions pures.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ongletsBarre } from '../../src/lib/design218/navigation';
import { flecheEnteteMasquee, signalerFlechePage, etatFleches } from '../../src/lib/design218/flechePage';

let ok = 0, ko = 0;
const v = (l: string, c: boolean) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`); } };
const src = (f: string) => readFileSync(join(__dirname, '..', '..', 'src', f), 'utf8');

// A — ouverture immédiate
const garde = src('components/auth/AuthGuard.tsx');
v('A1 la garde n\'affiche plus « Chargement... » ni de rond qui tourne', !/Chargement/.test(garde) && !/Loader2/.test(garde));
v('A2 la garde affiche le squelette de page pendant le chargement', /if \(loading \|\| !isLoggedIn\) \{\s*return <SquelettePage218 \/>;/.test(garde));
// 327 (P2) : sans voile du pont, la décision est la même (pas connecté -> /login) ; prouvé aussi par r327-p1-p2 P2-1.
v('A3 la redirection vers /login est inchangée', /if \(decisionGarde\(\{ loading, isLoggedIn, attentePont \}\) === 'login'\) \{\s*router\.replace\('\/login'\);/.test(garde)
  && /if \(etat\.loading \|\| etat\.attentePont\) return 'attendre';\n\s*return 'login';/.test(garde));
const decouverte = src('app/discovery/page.tsx');
const i = decouverte.indexOf('data-testid="discovery-chargement"');
v('A4 /discovery : squelette de carte au lieu du rond', i > 0 && /<SqueletteCarte218 \/>/.test(decouverte.slice(i, i + 200)));
const racine = src('app/layout.tsx');
v('A5 page du pont : plus de rond qui tourne', !/pont-tourne/.test(racine) && !/html\[data-pont-afroboost\]::after/.test(racine));
// 318 : le voile du pont n'est plus un squelette mais l'écran SporDate (r318-pont-spordate.test.ts) ; il se lève toujours à 8 s.
v('A6 page du pont : voile qui se lève toujours à 8 s', /\.pont-voile \{[^}]*animation: pont-abandon 0s linear 8s forwards;/.test(racine));
const sq = src('components/design218/Squelette218.tsx');
v('A7 le squelette n\'appelle rien (aucun fetch, aucun Firebase)', !/fetch\(|firebase|useEffect/.test(sq));
v('A8 le squelette respecte « réduire les animations »', /prefers-reduced-motion: reduce\) \{ \.d218-squelette \{ animation: none/.test(src('app/globals.css')));

// B — une seule icône Chat
const entete = src('components/layout/header.tsx');
v('B1 en-tête : plus d\'icône de chat', !/LienMessages/.test(entete) && !/nom="chat"/.test(entete));
const c = ongletsBarre({ integre: true, connecte: true });
const h = ongletsBarre({ integre: true, connecte: false });
v('B2 dans Rencontre (connecté), l\'onglet Chat ouvre les conversations de Rencontre', c[1].id === 'chat' && c[1].href === '/chat' && !c[1].dehors);
v('B3 non connecté : l\'onglet Chat ouvre le chat d\'Afroboost comme avant', h[1].href === '/?chat=1' && h[1].dehors);
v('B4 257 : quatre onglets, dans l’ordre des maquettes', c.map((o) => o.id).join() === 'accueil,chat,live,rencontre');
const barre = src('components/layout/bottom-nav.tsx');
v('B5 l\'onglet actif suit la page (Chat sur /chat)', /const courant = o\.id === \(surChat \? 'chat' : 'rencontre'\);/.test(barre));
v('B6 le menu ne répète plus Messages', !/href: "\/chat"/.test(entete) && /DEJA_A_L_ECRAN = new Set\(\['\/chat', '\/notifications', '\/activities'\]\)/.test(entete));

// C — une seule flèche retour (décision du coach : garder celle de la page)
v('C1 aucune page ne signale sa flèche : l\'en-tête garde la sienne', !flecheEnteteMasquee({ partout: 0, mobile: 0 }, 'mobile') && !flecheEnteteMasquee({ partout: 0, mobile: 0 }, 'ordinateur'));
v('C2 conversation (flèche « md:hidden ») : en-tête sans flèche sur téléphone, flèche gardée sur ordinateur', flecheEnteteMasquee({ partout: 0, mobile: 1 }, 'mobile') && !flecheEnteteMasquee({ partout: 0, mobile: 1 }, 'ordinateur'));
v('C3 profil d\'une autre personne : en-tête sans flèche partout', flecheEnteteMasquee({ partout: 1, mobile: 0 }, 'mobile') && flecheEnteteMasquee({ partout: 1, mobile: 0 }, 'ordinateur'));
const fin = signalerFlechePage('partout'); const pendant = etatFleches().partout; fin(); fin();
v('C4 démontage : le compteur revient à zéro, jamais négatif', pendant === 1 && etatFleches().partout === 0);
v('C5 l\'en-tête lit le signal et se retire', /const flecheDeLaPage = useFlechePageActive\(zone \?\? \(compact \? 'mobile' : 'ordinateur'\)\);/.test(entete) && /if \(!EN_MODE_INTEGRE \|\| flecheDeLaPage\) return null;/.test(entete));
const chat = src('app/chat/page.tsx');
const fenetre = chat.slice(chat.indexOf('function ChatWindow('), chat.indexOf('function ChatWindow(') + 900);
v('C6 la conversation signale sa flèche (téléphone seulement, comme sa flèche md:hidden)', /useFlecheDeLaPage\('mobile'\);/.test(fenetre) && /md:hidden[\s\S]{0,80}onClick=\{onBack\}/.test(chat));
const autre = src('app/profile/[uid]/page.tsx');
v('C7 le profil d\'une autre personne signale sa flèche une fois chargé', /useFlecheDeLaPage\('partout', !loading\);/.test(autre) && (autre.match(/router\.back\(\)/g) || []).length >= 3);
v('C8 la flèche de l\'en-tête reste ailleurs (liste des conversations, découverte)', !/useFlecheDeLaPage/.test(src('app/discovery/page.tsx')) && (chat.match(/useFlecheDeLaPage\(/g) || []).length === 1);

console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
