/**
 * 262 (point 4) — Rencontre ouverte depuis l'espace : Accueil, Chat et Live restent dans l'espace du membre.
 * Exécution : npx tsx tests/design218/r262-barre-espace.test.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ongletsBarre, codeEspaceDepuis } from '../../src/lib/design218/navigation';
let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, d ?? ''); } };
const href = (o: { id: string; href: string }[], id: string) => o.find((x) => x.id === id)?.href;

const session = JSON.stringify({ token: 'jwt', code: 'AFR-AWA259', expires_at: '2099-01-01T00:00:00Z' });
v('A1 session du site lisible : code de l’espace', codeEspaceDepuis(session) === 'AFR-AWA259');
v('A2 session expirée, sans jeton, illisible ou code bizarre : null',
  codeEspaceDepuis(JSON.stringify({ token: 'x', code: 'AFR-1', expires_at: '2000-01-01T00:00:00Z' })) === null
  && codeEspaceDepuis(JSON.stringify({ code: 'AFR-1' })) === null && codeEspaceDepuis('{oups') === null
  && codeEspaceDepuis(JSON.stringify({ token: 'x', code: '../x?y' })) === null && codeEspaceDepuis(null) === null);

const esp = ongletsBarre({ integre: true, origine: null, connecte: true, codeEspace: 'AFR-AWA259' });
v('B1 depuis l’espace : Accueil = /espace/<code> (jamais l’accueil public)', href(esp, 'accueil') === '/espace/AFR-AWA259');
v('B2 Chat = le chat de l’espace (/espace/<code>?chat=1)', href(esp, 'chat') === '/espace/AFR-AWA259?chat=1');
v('B3 Live = la page Live (comme depuis l’espace)', href(esp, 'live') === '/live');
v('B4 Rencontre inchangé', href(esp, 'rencontre') === '/activities');
v('B5 toujours 4 onglets, dans le même ordre', esp.map((o) => o.id).join() === 'accueil,chat,live,rencontre');

const sans = ongletsBarre({ integre: true, origine: null, connecte: true, codeEspace: null });
v('C1 sans session d’espace : barre d’avant (Accueil = /)', href(sans, 'accueil') === '/' && href(sans, 'chat') === '/chat');
const auto = ongletsBarre({ integre: false, origine: 'https://afroboost.com', connecte: true, codeEspace: 'AFR-AWA259' });
v('C2 domaine autonome : le code est ignoré', href(auto, 'accueil') === 'https://afroboost.com/');

const barre = readFileSync(join(__dirname, '..', '..', 'src', 'components', 'layout', 'bottom-nav.tsx'), 'utf8');
v('D1 la barre lit la session dans un useEffect sans dépendance (aucune boucle)', /useEffect\(\(\) => \{[\s\S]*?codeEspaceDepuis[\s\S]*?\}, \[\]\)/.test(barre));
console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
