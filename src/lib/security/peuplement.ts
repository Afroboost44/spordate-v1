/**
 * 163 — SÉCURITÉ : les routes de peuplement (/api/seed, /api/seed-partner).
 *
 * Ces deux routes écrivent dans la base (partenaire, activités, compte de test).
 * Elles étaient joignables en production et protégées par un mot de passe écrit
 * en clair dans le code (donc visible par quiconque lit le dépôt). Ce mot de
 * passe est considéré comme COMPROMIS et ne sert plus à rien.
 *
 * Règle désormais :
 *   - hors développement, les deux routes répondent 404, comme si elles
 *     n'existaient pas, AVANT toute lecture de la requête ou de la base ;
 *   - en développement local, elles ne s'ouvrent que si l'on pose
 *     volontairement SEED_ROUTES_ENABLED=1 ET un secret SEED_SECRET
 *     (16 caractères au moins) — jamais de valeur écrite dans le code.
 *
 * Les deux conditions sont exigées ENSEMBLE : poser la variable d'activation sur
 * un serveur de production ne suffit pas à rouvrir les routes, car Next.js y
 * force NODE_ENV=production.
 */

import { timingSafeEqual } from 'node:crypto';

type Env = Record<string, string | undefined>;

/** Vrai seulement en développement local ET avec l'activation explicite. */
export function routesPeuplementActives(env: Env = process.env): boolean {
  return env.NODE_ENV === 'development' && env.SEED_ROUTES_ENABLED === '1';
}

/** Compare le secret fourni à SEED_SECRET, en temps constant. Jamais de secret par défaut. */
export function secretPeuplementValide(fourni: string | null, env: Env = process.env): boolean {
  const attendu = env.SEED_SECRET;
  if (!attendu || attendu.length < 16 || !fourni) return false;
  const a = Buffer.from(fourni);
  const b = Buffer.from(attendu);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
