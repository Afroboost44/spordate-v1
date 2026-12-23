/**
 * 259 — « Réserver pour deux » côté Rencontre (maquettes R1 à R6, validées par le coach le 22/12).
 * Exécution : npx tsx tests/design218/r259-reserver-duo.test.ts — fonctions pures + lecture du code, aucun appel réel.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lireSessionDepuis, lienGps, lienWhatsapp, montant, urlApi, CLE_ESPACE, duoDisponible } from '../../src/lib/duo259/espace';
let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, d ?? ''); } };
const SRC = join(__dirname, '..', '..', 'src');
const lire = (p: string) => readFileSync(join(SRC, p), 'utf8');
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '');

// A — session d'espace (même clé et même règle que le site)
const demain = new Date(Date.now() + 86400e3).toISOString();
v('A1 clé partagée avec le site', CLE_ESPACE === 'afroboost_espace_token');
v('A2 session valide lue', lireSessionDepuis(JSON.stringify({ token: 'jt', code: 'AFR-1', slug: 's', expires_at: demain }))?.token === 'jt');
v('A3 session expirée, vide ou illisible : null', [JSON.stringify({ token: 'jt', expires_at: '2000-01-01T00:00:00Z' }), '', null, '{', JSON.stringify({ token: '' })].every((x) => lireSessionDepuis(x) === null));

// B — GPS, montant, WhatsApp
const gps = { google: 'https://www.google.com/maps/search/?api=1&query=x', apple: 'https://maps.apple.com/?q=x' };
v('B1 iPhone -> Plans, Android -> Google Maps', lienGps(gps, 'Mozilla (iPhone; CPU iPhone OS 17)') === gps.apple && lienGps(gps, 'Mozilla (Linux; Android 14)') === gps.google);
v('B2 sans GPS : aucun bouton', lienGps(null, 'x') === '');
v('B3 montants', montant(50) === '50 CHF' && montant(27.5) === '27.50 CHF');
v('B4 WhatsApp : texte encodé, aucun numéro', lienWhatsapp('a & b') === 'https://wa.me/?text=a%20%26%20b');

v('B5 mode intégré : adresse ABSOLUE (jamais « /api/… », que le correctif de basePath enverrait vers /rencontre/api)',
  urlApi('/cours', true, 'https://afroboost.com') === 'https://afroboost.com/api/duo259/cours' && !urlApi('/cours', true, 'http://127.0.0.1:7259').startsWith('/api/'));

// C — l'assistant R2-R5
const comp = lire('components/duo259/ReserverDuo.tsx');
const lieux = lire('components/duo259/LieuxCoach.tsx');
const lib = lire('lib/duo259/espace.ts');
v('C1 trois étapes Cours / Invité(e) / Paiement', ['r259_etape_cours', 'r259_etape_invite', 'r259_etape_paiement'].every((k) => comp.includes(k)));
v('C2 Seul(e) / Avec <match> / non inscrit + prénom', ['r259-seul', 'r259-match', 'r259-invite', 'r259-prenom'].every((k) => comp.includes(k)));
v('C3 carte, TWINT, Mobile Money — jamais l’abonnement', /'carte', 'twint', 'mobile_money'/.test(comp) && !/abonnement|subscription/i.test(sansCommentaires(comp)));
v('C4 rien n’est réservé avant la confirmation du prestataire (202 = attendre)', /r\.statut === 202 \? null/.test(lib) && /confirmerAchat\(achat\)/.test(comp));
v('C5 le coach n’est jamais envoyé par le navigateur', !/coach_id|coachId/.test(sansCommentaires(lib)));
v('C6 session d’espace en X-Espace-Token', /'X-Espace-Token': s\.token/.test(lib));
v('C7 R5 : WhatsApp, copier le lien, GPS', ['r259-whatsapp', 'r259-copier', '<BoutonGps259'].every((k) => comp.includes(k)));
v('C8 aucune boucle : `t` jamais en dépendance d’un effet', !/\[[^\]]*\bt\]\);/.test(comp) && !/, t\]\)/.test(comp) && !/, t\]\)/.test(lieux));
v('C9 R6 : adresse, horaires, GPS, Réserver par lieu', ['l.adresse', 'l.horaires', '<BoutonGps259', '/reserver?cours='].every((k) => lieux.includes(k)));

// D — couleurs, icônes, nom
const fichiers = [comp, lieux, lib, lire('app/reserver/page.tsx'), lire('app/lieux/page.tsx')];
v('D1 aucun hex codé en dur', fichiers.every((s) => !/#[0-9a-fA-F]{6}\b/.test(sansCommentaires(s))));
v('D2 aucun emoji', fichiers.every((s) => !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(s)));
v('D3 jamais « Spordateur » à l’écran', fichiers.every((s) => !/Spordateur/i.test(sansCommentaires(s))));

// E — traductions et en-tête
const trad = lire('context/LanguageContext.tsx');
const cles = [...new Set([...comp.matchAll(/t\('(r259_[a-z_]+)'/g), ...lieux.matchAll(/t\('(r259_[a-z_]+)'/g)].map((m) => m[1]))];
const manquantes = cles.filter((k) => (trad.match(new RegExp(`\\b${k}:`, 'g')) || []).length !== 3);
v('E1 toutes les clés r259 utilisées existent en fr/en/de', manquantes.length === 0, manquantes);
v('E3 aucune note de maquette copiée (« Un seul Où pratiquer », « Itinéraire GPS ouvre Plans… »)', !/Un seul « Où|ouvre Plans|r259_gps_aide/.test(comp + lieux + trad));
v('F1 accessibilité : zone tactile 44 px autour des pilules de 36 px, focus clavier visible, étapes en groupe',
  /\.d218-r259 \.r259-cible::after \{[^}]*inset: -4px/.test(require('fs').readFileSync('src/app/globals.css', 'utf8'))
  && /r259-cible/.test(comp) && /r259-cible/.test(lieux) && /role="group"/.test(comp) && !/h-10 text-\[13px\]/.test(comp));
v('G1 R5 : « Itinéraire GPS » pleine largeur (maquette), icône « copier » à deux feuilles', /BoutonGps259 gps=\{confirmation\.lieu\.gps\} pleine/.test(comp) && /rect x="9" y="9" width="11" height="11"/.test(comp));
v('G2 R2 : l’action principale reste visible (collée au-dessus de la barre du bas)', /sticky bottom-\[var\(--d218-barre-h\)\]/.test(comp));
v('E2 l’en-tête nomme la page (« Réserver », « Où pratiquer ? »)', /'\/reserver': 'r259_reserver'/.test(lire('components/layout/header.tsx')));

// 271 (consigne 272) : tant que duo_259 n'est pas branché sur le site, aucun bouton de Rencontre ne mène à /reserver ni /lieux.
const disco = lire('app/discovery/page.tsx');
v('H1 la page Découverte ne passe en mode « espace » que si les routes duo259 répondent',
  /duoDisponible\(\)\.then\(\(ok\) => \{ if \(vivant\) setEspaceMembre259\(ok\); \}\)/.test(disco) && !/setEspaceMembre259\(enEspaceMembre\(\)\)/.test(disco));
(async () => {
  const absente = await duoDisponible(() => Promise.reject(new Error('404')));
  const branchee = await duoDisponible(() => Promise.resolve({ cours: [] }));
  v('H2 route absente (404) -> false ; route qui répond -> true', absente === false && branchee === true);
  console.log(`\n${ok} PASS · ${ko} FAIL`);
  process.exit(ko ? 1 : 0);
})();
