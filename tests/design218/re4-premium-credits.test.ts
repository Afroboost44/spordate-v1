/**
 * 218 — RE-4 PREMIUM et CRÉDITS au nouveau design (deux pages gardées, mêmes adresses).
 * Exécution : npx tsx tests/design218/re4-premium-credits.test.ts — lecture du code source.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
let ok = 0, ko = 0;
const v = (l: string, c: boolean) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`); } };
const A = join(__dirname, '..', '..', 'src', 'app');
const PR = readFileSync(join(A, 'premium', 'page.tsx'), 'utf8');
const PA = readFileSync(join(A, 'payment', 'page.tsx'), 'utf8');
const rendu = (s: string) => s.slice(s.indexOf('export default function'));
for (const [nom, S] of [['premium', PR], ['crédits', PA]] as const) {
  const R = rendu(S);
  v(`A1 ${nom} : nouveau design (classe d218, titre serif)`, /className="d218 min-h-screen/.test(R) && /<h1 className="d218-titre/.test(R));
  v(`A2 ${nom} : plus de dégradé orange/rose, ni rose, ni vert, ni ombre rose`, !/bg-gradient|from-amber|to-orange|text-accent|bg-accent|green-|emerald|shadow-accent|#E91E63/.test(R));
  v(`A3 ${nom} : action principale en pilule papier`, /d218-pilule/.test(R));
  v(`A4 ${nom} : aucun émoji`, !/\p{Extended_Pictographic}/u.test(S));
}
v('B1 premium : formules lues dans la configuration, abonnement Stripe par /api/checkout', /handleSubscribe\(plan\.id\)/.test(PR) && /fetch\('\/api\/checkout'/.test(PR));
v('B2 premium : non connecté -> connexion puis retour', /router\.push\('\/login\?redirect=\/premium'\)/.test(PR));
v('B3 premium : Mobile Money gardé', /<MobileMoneyButton/.test(PR));
v('B4 premium : comparatif + inscription + déjà actif', /premium_compare_title/.test(PR) && /signup\?redirect=\/premium/.test(PR) && /premium_already_active/.test(PR));
v('B5 crédits : packs, choix, paiement /api/checkout, retour (crédit attribué)', /setSelectedId\(pkg\.id\)/.test(PA) && /handlePayment\(pkg\)/.test(PA) && /fetch\('\/api\/checkout'/.test(PA) && /fetch\('\/api\/credits\/grant'/.test(PA));
v('B6 crédits : confirmation avec Activités, Messages, Partager', /router\.push\('\/activities'\)/.test(PA) && /router\.push\('\/chat'\)/.test(PA) && /\/share\?sport=/.test(PA));
console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
