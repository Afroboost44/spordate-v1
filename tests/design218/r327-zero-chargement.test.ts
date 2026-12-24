/**
 * 327 — Espace Afroboost -> SporDate sans aucune image de chargement : la page est PRÉPARÉE par le navigateur (prerender).
 * Exécution : npx tsx tests/design218/r327-zero-chargement.test.ts — lecture des sources + rangement de l'onglet.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

let ok = 0, ko = 0;
const v = (l: string, c: boolean) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`); } };
const pont = readFileSync(join(__dirname, '..', '..', 'src', 'components', 'BridgeAutoLogin.tsx'), 'utf8');

v('1 le rangement de l\'onglet est gardé pour une page préparée (appelé au montage du pont)', /garderOngletApresPrerendu\(\); \/\/ 327/.test(pont));
v('2 seules l\'adresse de retour (252) et la pile sont concernées', /CLES_ONGLET_327 = \['rencontre-retour-origine', 'rencontre-pile'\]/.test(pont));
const route = readFileSync(join(__dirname, '..', '..', 'src', 'app', 'api', 'bridge', 'verify', 'route.ts'), 'utf8');
v('3 la suite sans échange n\'a lieu QUE pour un rejeu (409 already_used + empreinte du titulaire)',
  /if \(r\.status === 409\) \{/.test(pont) && /corps\.error === 'already_used' && typeof corps\.sujet === 'string'/.test(pont)
  && /if \(verdict === 'meme' && !annule\) \{ if \(dejaLeMembre && ici\(\)\) return; poserSuiteDuVoile\(\); window\.location\.replace\(cible\); return; \}/.test(pont));
v('4 session d\'un autre compte : déconnexion ; toute autre erreur : voile levé, aucune redirection',
  /if \(verdict === 'autre'\) \{ if \(arreterLevee\) arreterLevee\(\); await deconnecter\(\); \}/.test(pont) && /\n\s*leverLeVoile\(\); return;\n\s*\}/.test(pont) && !/dejaConnecte/.test(pont));
v('4b serveur : empreinte du titulaire seulement pour un vrai rejeu (document déjà là), jamais de session',
  /const dejaLa = code === 6 \|\| code === 'already-exists' \|\| code === 'ALREADY_EXISTS';/.test(route)
  && /dejaLa \? \{ error: 'already_used', sujet: cleIndexEmail\(email\) \} : \{ error: 'already_used' \}/.test(route));
v('5 la destination reste validée par cheminNextSur (jamais une adresse externe)', /const cible = cheminNextSur\(passage\.next, process\.env\.NEXT_PUBLIC_BASE_PATH\) \|\| DESTINATION;/.test(pont));
// Revue de sécurité (2e défaut) : jamais d'échange de jeton pendant la préparation
const iAttente = pont.indexOf('await attendreAffichage();'); const iVerif = pont.indexOf("fetch('/api/bridge/verify'"); const iSign = pont.indexOf('await signInWithCustomToken(auth, token);');
v('5b la vérification du jeton et l\'ouverture de session viennent APRÈS l\'affichage de la page (prerenderingchange)', iAttente > 0 && iVerif > iAttente && iSign > iVerif);
v('5c page préparée : le jeton ne vient QUE du stockage de l\'onglet au toucher (jamais de l\'adresse préparée)',
  /const passage = jetonAdresse \? \{ t: jetonAdresse, next: params\.get\('next'\) \} : lirePassage327\(\);/.test(pont) && /stockage\.removeItem\(MARQUE_PASSAGE_327\)/.test(pont));
v('5d pendant la préparation : lecture seule de la session déjà ouverte, comparée à l\'empreinte du membre',
  /sessionStorage\.getItem\(MARQUE_MEMBRE_327\)/.test(pont) && /dejaLeMembre = !!empreinte && \(await sessionDuTitulaire\(utilisateur, empreinte\)\) === 'meme';/.test(pont));
v('5e session d\'un autre compte au moment de l\'échange : déconnexion avant d\'ouvrir celle du membre',
  /if \(actuel && titulaire && actuel !== titulaire\) \{ if \(arreterLevee\) arreterLevee\(\); await signOut\(auth\); \}/.test(pont));

// Comportement : document préparé puis affiché, stockage d'onglet oublié par le navigateur -> remis.
(async () => {
  const mod = await import('../../src/components/BridgeAutoLogin');
  const ecouteurs: Record<string, () => void> = {};
  const doc = { prerendering: true, addEventListener: (n: string, f: () => void) => { ecouteurs[n] = f; } } as unknown as Document;
  const donnees = new Map<string, string>([['rencontre-retour-origine', '/espace/AFR-X'], ['rencontre-pile', '["/discovery"]']]);
  const st = { getItem: (k: string) => (donnees.has(k) ? donnees.get(k)! : null), setItem: (k: string, x: string) => { donnees.set(k, x); } } as unknown as Storage;
  mod.garderOngletApresPrerendu(doc, st);
  donnees.clear();                                   // le navigateur repart du stockage de l'onglet d'origine
  (doc as unknown as { prerendering: boolean }).prerendering = false; ecouteurs.prerenderingchange();
  v('6 à l\'affichage, l\'adresse de retour et la pile sont remises', donnees.get('rencontre-retour-origine') === '/espace/AFR-X' && donnees.get('rencontre-pile') === '["/discovery"]');
  const doc2 = { prerendering: false, addEventListener: () => { throw new Error('ne doit pas écouter'); } } as unknown as Document;
  let calme = true; try { mod.garderOngletApresPrerendu(doc2, st); } catch { calme = false; }
  v('7 page ordinaire (non préparée) : rien ne change', calme);
  donnees.set('rencontre-retour-origine', '/espace/AUTRE');
  const ec3: Record<string, () => void> = {}; const doc3 = { prerendering: true, addEventListener: (n: string, f: () => void) => { ec3[n] = f; } } as unknown as Document;
  mod.garderOngletApresPrerendu(doc3, st); donnees.set('rencontre-retour-origine', '/espace/ONGLET'); ec3.prerenderingchange();
  v('8 une valeur déjà présente dans l\'onglet n\'est jamais écrasée', donnees.get('rencontre-retour-origine') === '/espace/ONGLET');
  // Confusion d'identité : la session déjà ouverte doit être celle du TITULAIRE du jeton.
  const { createHash } = await import('node:crypto');
  const emp = (e: string) => createHash('sha256').update(e.trim().toLowerCase(), 'utf8').digest('hex');
  const dom = '@' + 'exemple.invalid';
  v('9 même compte (casse et espaces ignorés) -> « meme »', (await mod.sessionDuTitulaire({ email: ' Paula' + dom.toUpperCase() }, emp('paula' + dom))) === 'meme');
  v('10 session d\'un AUTRE compte -> « autre » (déconnexion, jamais la destination)', (await mod.sessionDuTitulaire({ email: 'awa' + dom }, emp('paula' + dom))) === 'autre');
  v('11 aucune session -> « aucune » (login habituel)', (await mod.sessionDuTitulaire(null, emp('paula' + dom))) === 'aucune');
  v('12 empreinte absente ou mal formée -> « autre »', (await mod.sessionDuTitulaire({ email: 'paula' + dom }, 'pas-une-empreinte')) === 'autre'
    && (await mod.sessionDuTitulaire({ email: 'paula' + dom }, '')) === 'autre');
  v('13 session sans adresse -> « autre »', (await mod.sessionDuTitulaire({ email: null }, emp('paula' + dom))) === 'autre');
  v('14 l\'empreinte du navigateur = celle du serveur (cleIndexEmail)', (await mod.empreinteAdresse('Paula' + dom)) === emp('paula' + dom));
  // Préparation : la promesse d'affichage ne se résout qu'à prerenderingchange ; le passage est lu une seule fois.
  const ec4: Record<string, () => void> = {}; const doc4 = { prerendering: true, addEventListener: (n: string, f: () => void) => { ec4[n] = f; } } as unknown as Document;
  let affiche = false as boolean; const pr = mod.attendreAffichage(doc4).then(() => { affiche = true; });
  await new Promise((r) => setTimeout(r, 20));
  const avantActivation = affiche; ec4.prerenderingchange(); await pr;
  v('15 page préparée : rien n\'avance avant l\'affichage (donc aucun échange de jeton)', avantActivation === false && affiche === true);
  const st5 = new Map<string, string>([[mod.MARQUE_PASSAGE_327, JSON.stringify({ t: 'JETON', next: '/discovery' })]]);
  const s5 = { getItem: (k: string) => (st5.has(k) ? st5.get(k)! : null), removeItem: (k: string) => { st5.delete(k); } } as unknown as Storage;
  const p1 = mod.lirePassage327(s5); const p2 = mod.lirePassage327(s5);
  v('16 le passage remis au toucher est lu UNE fois puis effacé', !!p1 && p1.t === 'JETON' && p1.next === '/discovery' && p2 === null);
  st5.set(mod.MARQUE_PASSAGE_327, '{"t":""}');
  v('17 passage vide ou mal formé : ignoré', mod.lirePassage327(s5) === null);
  console.log(`\n${ok} PASS · ${ko} FAIL`); process.exit(ko ? 1 : 0);
})();
