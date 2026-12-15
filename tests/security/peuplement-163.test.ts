/**
 * 163 — SÉCURITÉ Rencontre : routes de peuplement fermées + /dashboard retiré.
 *
 *   A  la règle pure : ouverte SEULEMENT en développement ET avec SEED_ROUTES_ENABLED=1 ;
 *   B  le secret : jamais de valeur par défaut, 16 caractères min., comparaison exacte ;
 *   C  les VRAIES routes GET /api/seed et POST /api/seed-partner : 404 hors développement
 *      (production, test, NODE_ENV absent, même avec la variable d'activation posée) ;
 *      401 en développement si le secret manque ou est faux — aucune base touchée ;
 *   D  le code ne contient plus aucun mot de passe écrit en clair pour ces routes ;
 *   E  plus aucun lien vers /dashboard (paiement d'invitation, deux e-mails de rappel),
 *      et /dashboard renvoie vers la page d'accueil réelle du membre (/activities).
 *
 * Exécution : npm run test:securite:peuplement
 * Aucun réseau, aucun émulateur, aucune base.
 */

export {};

/* eslint-disable @typescript-eslint/no-explicit-any */

import fs from 'node:fs';
import chemin from 'node:path';
import { routesPeuplementActives, secretPeuplementValide } from '../../src/lib/security/peuplement';

let passes = 0; let echecs = 0;
const vrai = (l: string, c: boolean, d = '') => { if (c) { console.log(`  ✓ ${l}`); passes++; } else { console.error(`  ✗ ${l}\n      ${d || 'condition fausse'}`); echecs++; } };
const section = (t: string) => console.log(`\n--- ${t} ---`);
const racine = chemin.join(__dirname, '../..');
const lire = (p: string) => fs.readFileSync(chemin.join(racine, p), 'utf8');
const env = process.env as Record<string, string | undefined>;

function poser(vars: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) delete env[k]; else env[k] = v;
  }
}

async function principal() {
  const sauvegarde = { NODE_ENV: env.NODE_ENV, SEED_ROUTES_ENABLED: env.SEED_ROUTES_ENABLED, SEED_SECRET: env.SEED_SECRET };
  const SECRET_LOCAL = 'secret-local-de-test-0123456789';

  section('A. la règle');
  vrai('A1 production : fermée', !routesPeuplementActives({ NODE_ENV: 'production' }));
  vrai('A2 production + variable d\'activation : TOUJOURS fermée', !routesPeuplementActives({ NODE_ENV: 'production', SEED_ROUTES_ENABLED: '1' }));
  vrai('A3 NODE_ENV absent ou « test » : fermée', !routesPeuplementActives({}) && !routesPeuplementActives({ NODE_ENV: 'test', SEED_ROUTES_ENABLED: '1' }));
  vrai('A4 développement sans activation explicite : fermée', !routesPeuplementActives({ NODE_ENV: 'development' }));
  vrai('A5 activation autre que « 1 » : fermée', !routesPeuplementActives({ NODE_ENV: 'development', SEED_ROUTES_ENABLED: 'true' }));
  vrai('A6 développement + SEED_ROUTES_ENABLED=1 : ouverte', routesPeuplementActives({ NODE_ENV: 'development', SEED_ROUTES_ENABLED: '1' }));

  section('B. le secret');
  vrai('B1 SEED_SECRET absent : tout refusé', !secretPeuplementValide('nimporte', {}) && !secretPeuplementValide('', {}));
  vrai('B2 SEED_SECRET trop court (< 16) : refusé même s\'il est donné exactement', !secretPeuplementValide('court', { SEED_SECRET: 'court' }));
  vrai('B3 secret absent ou faux : refusé', !secretPeuplementValide(null, { SEED_SECRET: SECRET_LOCAL }) && !secretPeuplementValide(SECRET_LOCAL + 'x', { SEED_SECRET: SECRET_LOCAL }));
  vrai('B4 secret exact : accepté', secretPeuplementValide(SECRET_LOCAL, { SEED_SECRET: SECRET_LOCAL }));

  section('C. les vraies routes');
  const seed = await import('../../src/app/api/seed/route');
  const seedPartner = await import('../../src/app/api/seed-partner/route');
  const appelSeed = (q = '') => seed.GET(new Request(`http://localhost/api/seed${q}`));
  const appelPartner = (q = '') => seedPartner.POST({ url: `http://localhost/api/seed-partner${q}`, json: async () => { throw new Error('le corps ne doit JAMAIS être lu'); } } as any);

  for (const [nom, vars] of [
    ['production', { NODE_ENV: 'production', SEED_ROUTES_ENABLED: undefined, SEED_SECRET: undefined }],
    ['production + activation + secret posés', { NODE_ENV: 'production', SEED_ROUTES_ENABLED: '1', SEED_SECRET: SECRET_LOCAL }],
    ['NODE_ENV absent', { NODE_ENV: undefined, SEED_ROUTES_ENABLED: '1', SEED_SECRET: SECRET_LOCAL }],
    ['développement sans activation', { NODE_ENV: 'development', SEED_ROUTES_ENABLED: undefined, SEED_SECRET: SECRET_LOCAL }],
  ] as const) {
    poser(vars as any);
    const r1 = await appelSeed(`?secret=${SECRET_LOCAL}`);
    const r2 = await appelPartner(`?secret=${SECRET_LOCAL}`);
    vrai(`C ${nom} : GET /api/seed → 404`, r1.status === 404, `reçu ${r1.status}`);
    vrai(`C ${nom} : POST /api/seed-partner → 404 (corps jamais lu)`, r2.status === 404, `reçu ${r2.status}`);
  }

  poser({ NODE_ENV: 'development', SEED_ROUTES_ENABLED: '1', SEED_SECRET: SECRET_LOCAL });
  vrai('C développement activé, sans secret : 401', (await appelSeed()).status === 401 && (await appelPartner()).status === 401);
  vrai('C développement activé, mauvais secret : 401', (await appelSeed('?secret=mauvais')).status === 401 && (await appelPartner('?secret=mauvais')).status === 401);
  poser({ NODE_ENV: 'development', SEED_ROUTES_ENABLED: '1', SEED_SECRET: undefined });
  vrai('C développement activé mais SEED_SECRET absent : 401 (aucun secret par défaut)', (await appelSeed('?secret=')).status === 401);
  poser(sauvegarde);

  section('D. plus de mot de passe écrit en clair');
  const sources = ['src/app/api/seed/route.ts', 'src/app/api/seed-partner/route.ts'].map(lire).join('\n');
  vrai('D1 aucune comparaison du secret à une chaîne écrite dans le code',
    !/secret['")\s]*\s*!==\s*['"`]/.test(sources) && !/get\('secret'\)\s*!==\s*['"`]/.test(sources));
  vrai('D2 les deux routes passent par la garde commune AVANT tout le reste',
    ['src/app/api/seed/route.ts', 'src/app/api/seed-partner/route.ts'].every((p) => {
      const s = lire(p);
      const garde = s.indexOf('if (!routesPeuplementActives())');
      return garde > 0 && garde < s.indexOf('new URL(') && garde < s.indexOf('try {');
    }));
  vrai('D3 aucune URL d\'usage « ?secret=<valeur> » dans les en-têtes des routes', !/\?secret=[a-z0-9]{6,}/i.test(sources));

  section('E. /dashboard');
  const appelants = ['src/app/api/checkout/route.ts', 'src/app/api/cron/review-reminder/route.ts', 'src/app/api/cron/session-reminders/route.ts'];
  vrai('E1 plus aucun lien vers /dashboard (paiement d\'invitation + deux rappels)',
    appelants.every((p) => !/\}\/dashboard/.test(lire(p))));
  const checkout = lire('src/app/api/checkout/route.ts');
  vrai('E2 retour après paiement d\'invitation → la page réelle de la session',
    /successUrl = `\$\{baseUrl\}\/sessions\/\$\{invite\.sessionId\}\?status=success&inviteId=\$\{inviteId\}&session_id=\{CHECKOUT_SESSION_ID\}`/.test(checkout));
  vrai('E3 rappels sans activité / sans session → /activities (page d\'accueil du membre)',
    /: `\$\{baseUrl\}\/activities`/.test(lire('src/app/api/cron/review-reminder/route.ts'))
    && /: `\$\{baseUrl\}\/activities`/.test(lire('src/app/api/cron/session-reminders/route.ts')));
  const page = lire('src/app/dashboard/page.tsx');
  vrai('E4 /dashboard redirige vers /activities et ne contient plus de faux profils',
    /redirect\('\/activities'\)/.test(page) && !/Jessica|New York|PlaceHolderImages/.test(page.replace(/\/\*[\s\S]*?\*\//, '')));
  vrai('E6 redirection SERVEUR /dashboard → /activities (307, sans JavaScript) dans next.config',
    /source: '\/dashboard', destination: '\/activities', permanent: false/.test(lire('next.config.ts')));
  vrai('E5 /activities est bien la page où mène la connexion d\'un membre',
    /router\.replace\('\/activities'\)/.test(lire('src/app/login/page.tsx')) && fs.existsSync(chemin.join(racine, 'src/app/activities/page.tsx')));

  console.log(`\n=== ${passes} PASS / ${echecs} FAIL ===`);
  if (echecs) process.exit(1);
}
principal().catch((e) => { console.error(e); process.exit(1); });
