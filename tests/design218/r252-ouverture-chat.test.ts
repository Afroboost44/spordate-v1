/**
 * 252 — Rencontre s'ouvre tout de suite (squelette) + une seule icône Chat.
 * Exécution : npx tsx tests/design218/r252-ouverture-chat.test.ts — lecture des sources + fonctions pures.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ongletsBarre } from '../../src/lib/design218/navigation';

let ok = 0, ko = 0;
const v = (l: string, c: boolean) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`); } };
const src = (f: string) => readFileSync(join(__dirname, '..', '..', 'src', f), 'utf8');

// A — ouverture immédiate
const garde = src('components/auth/AuthGuard.tsx');
v('A1 la garde n\'affiche plus « Chargement... » ni de rond qui tourne', !/Chargement/.test(garde) && !/Loader2/.test(garde));
v('A2 la garde affiche le squelette de page pendant le chargement', /if \(loading \|\| !isLoggedIn\) \{\s*return <SquelettePage218 \/>;/.test(garde));
v('A3 la redirection vers /login est inchangée', /if \(!loading && !isLoggedIn\) \{\s*router\.replace\('\/login'\);/.test(garde));
const decouverte = src('app/discovery/page.tsx');
const i = decouverte.indexOf('data-testid="discovery-chargement"');
v('A4 /discovery : squelette de carte au lieu du rond', i > 0 && /<SqueletteCarte218 \/>/.test(decouverte.slice(i, i + 200)));
const racine = src('app/layout.tsx');
v('A5 page du pont : plus de rond qui tourne', !/pont-tourne/.test(racine) && !/html\[data-pont-afroboost\]::after/.test(racine));
v('A6 page du pont : fond au nouveau design (encre) et voile qui se lève toujours à 8 s', /#0A0A0B;\s*animation: pont-abandon 0s linear 8s forwards;/.test(racine));
const sq = src('components/design218/Squelette218.tsx');
v('A7 le squelette n\'appelle rien (aucun fetch, aucun Firebase)', !/fetch\(|firebase|useEffect/.test(sq));
v('A8 le squelette respecte « réduire les animations »', /prefers-reduced-motion: reduce\) \{ \.d218-squelette \{ animation: none/.test(src('app/globals.css')));

// B — une seule icône Chat
const entete = src('components/layout/header.tsx');
v('B1 en-tête : plus d\'icône de chat', !/LienMessages/.test(entete) && !/nom="chat"/.test(entete));
const c = ongletsBarre({ integre: true, connecte: true });
const h = ongletsBarre({ integre: true, connecte: false });
v('B2 dans Rencontre (connecté), l\'onglet Chat ouvre les conversations de Rencontre', c[2].id === 'chat' && c[2].href === '/chat' && !c[2].dehors);
v('B3 non connecté : l\'onglet Chat ouvre le chat d\'Afroboost comme avant', h[2].href === '/?chat=1' && h[2].dehors);
v('B4 toujours cinq onglets, dans le même ordre', c.map((o) => o.id).join() === 'accueil,publications,chat,live,rencontre');
const barre = src('components/layout/bottom-nav.tsx');
v('B5 l\'onglet actif suit la page (Chat sur /chat)', /const courant = o\.id === \(surChat \? 'chat' : 'rencontre'\);/.test(barre));
v('B6 le menu ne répète plus Messages', !/href: "\/chat"/.test(entete) && /DEJA_A_L_ECRAN = new Set\(\['\/chat', '\/notifications'\]\)/.test(entete));

console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
