/**
 * 184 — « Plus » en tiroirs, côté Rencontre.
 * Exécution : npx tsx --tsconfig tsconfig.test.json tests/plus/tiroirs.test.tsx
 */
import React from 'react';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { Tiroirs } from '../../src/components/plus/Tiroirs';
import { DEFAULT_FLAGS, normalizeFlags } from '../../src/lib/site/featureFlags';
import { modeTiroirs, ongletDemande, tiroirsPour, tiroirsVisibles, type Compte, type Outil } from '../../src/lib/plus/tiroirs';

let ok = 0, ko = 0;
const v = (nom: string, c: boolean, d: unknown = '') => { if (c) { ok++; console.log(`PASS  ${nom}`); } else { ko++; console.log(`FAIL  ${nom} — ${JSON.stringify(d)}`); } };
const src = (p: string) => readFileSync(join(__dirname, '..', '..', 'src', p), 'utf8');
const compte = (x: Partial<Compte> = {}): Compte => ({ partenaire: false, admin: false, formule: true, decouverte: true, integre: true, ...x });
const participant = (x: Partial<Compte> = {}) => compte({ formule: false, ...x });
const titres = (c: Compte) => tiroirsPour(c).map((t) => t.label[0]);
const outils = (c: Compte): Outil[] => tiroirsPour(c).flatMap((t) => t.outils);

// A — l'interrupteur
v('A1 absent, inconnu ou « true » = éteint', [undefined, null, true, 'oui', 'ADMIN'].every((x) => modeTiroirs(x) === 'eteint') && DEFAULT_FLAGS.tiroirsPlus === 'eteint');
v('A2 les réglages en ligne (sans ce champ) restent lus comme avant, tiroirs éteints', JSON.stringify(normalizeFlags({ discoveryMode: 'open-to-all' })) === JSON.stringify({ discoveryMode: 'open-to-all', discoveryEnabled: true, tiroirsPlus: 'eteint' }));
const vu = (mode: Parameters<typeof tiroirsVisibles>[0], connecte: boolean, role?: string) => tiroirsVisibles(mode, { connecte, role });
v('A3 éteint : personne ; « admin » : l’administrateur seul ; « tous » : toute personne connectée', !vu('eteint', true, 'admin') && vu('admin', true, 'admin') && !vu('admin', true, 'partner') && !vu('admin', true) && vu('tous', true, 'user') && vu('tous', true));
v('A4 un visiteur non connecté ne voit jamais « Plus »', !vu('tous', false) && !vu('admin', false) && !vu('admin', false, 'admin'));

// B — mêmes titres, même ordre qu'afroboost.com
const MEMBRE = ['Mes séances', 'Ma formule', 'Mes accès', 'Inviter', 'Réglages', 'Compte'];
const COACH = ['Mes accès', 'Offres', 'Paiements', 'Réglages', 'Compte'];
v('B1 membre', titres(compte()).join() === MEMBRE.join(), titres(compte()));
v('B5 participant sans formule : quatre tiroirs, comme la maquette', titres(participant()).join() === ['Mes accès', 'Inviter', 'Réglages', 'Compte'].join(), titres(participant()));
v('B6 sans formule : les mêmes outils que le membre, rangés ailleurs ; aucun perdu', outils(participant()).map((x) => x.id).sort().join() === outils(compte()).map((x) => x.id).sort().join());
v('B9 sans formule : Premium et Crédits sont dans « Mes accès »', ['premium', 'credits'].every((id) => tiroirsPour(participant()).find((t) => t.id === 'acces')!.outils.some((x) => x.id === id)));
v('B7 partenaire ou administrateur : la formule ne change rien', [{ partenaire: true }, { admin: true }].every((x) => JSON.stringify(tiroirsPour(compte(x))) === JSON.stringify(tiroirsPour(participant(x)))));
v('B8 la page dit si la personne a Premium', /formule: !!userProfile\?\.isPremium/.test(src('app/plus/page.tsx')));
v('B2 partenaire', titres(compte({ partenaire: true })).join() === COACH.join(), titres(compte({ partenaire: true })));
v('B3 partenaire et administrateur : Administration juste avant Compte', titres(compte({ partenaire: true, admin: true })).join() === [...COACH.slice(0, 4), 'Administration', 'Compte'].join());
v('B4 administrateur sans offre : pas de tiroir vide', !titres(compte({ admin: true })).includes('Offres') && tiroirsPour(compte({ admin: true })).every((t) => t.outils.length > 0));

// C — droits et accès
v('C1 un membre ne voit aucun outil de partenaire ou d’administration', !outils(compte()).some((x) => /^\/(admin|partner\/(?!register))/.test(x.href || '')));
v('C2 un partenaire ne voit aucun outil d’administration', !outils(compte({ partenaire: true })).some((x) => (x.href || '').startsWith('/admin')));
v('C3 découverte fermée : pas de lien « Rencontres »', !outils(compte({ decouverte: false })).some((x) => x.href === '/discovery'));
v('C4 hors d’Afroboost : pas de lien « Afroboost »', outils(compte()).some((x) => x.dehors) && !outils(compte({ integre: false })).some((x) => x.dehors));
const AVANT = ['/activities', '/discovery', '/premium', '/chat', '/profile', '/notifications'];
for (const [nom, c] of [['membre', compte()], ['participant', participant()], ['partenaire', compte({ partenaire: true })], ['administrateur', compte({ admin: true })]] as const) {
  const liens = outils(c).map((x) => x.href);
  v(`C5 ${nom} : tout le menu d’avant est là, et la déconnexion`, AVANT.every((h) => liens.includes(h)) && outils(c).filter((x) => x.action === 'deconnexion').length === 1, AVANT.filter((h) => !liens.includes(h)));
  v(`C6 ${nom} : aucun outil en double`, new Set(outils(c).map((x) => x.id)).size === outils(c).length);
}
const complet = compte({ partenaire: true, admin: true });
v('C7 l’espace partenaire et la console d’avant restent accessibles', ['/partner/offers', '/admin/manage'].every((h) => outils(complet).some((x) => (x.href || '').split('?')[0] === h)));
const absentes = [...outils(compte()), ...outils(complet)].filter((x) => x.href && !x.dehors && !existsSync(join(__dirname, '..', '..', 'src', 'app', x.href.split('?')[0], 'page.tsx')));
v('C8 chaque outil mène à une page qui existe', absentes.length === 0, absentes.map((x) => x.href));
v('C9 tout est écrit dans les trois langues', tiroirsPour(complet).concat(tiroirsPour(compte())).every((t) => t.label.every(Boolean) && t.outils.every((x) => x.label.every(Boolean) && x.aide.every(Boolean))));

// D — les onglets d'administration
for (const [page, fichier] of [['/admin/manage', 'app/admin/manage/page.tsx'], ['/admin/dashboard', 'app/admin/dashboard/page.tsx']]) {
  const texte = src(fichier);
  const voulus = outils(complet).filter((x) => x.href?.startsWith(`${page}?`)).map((x) => x.href!.split('onglet=')[1]);
  v(`D1 ${page} : chaque onglet demandé existe`, voulus.length > 0 && voulus.every((x) => texte.includes(`value="${x}"`) || texte.includes(`id: '${x}'`)), voulus);
}
v('D2 onglet inconnu ou absent : l’onglet habituel', ongletDemande('?onglet=<x>', ['a', 'b'], 'a') === 'a' && ongletDemande('', ['a', 'b'], 'a') === 'a' && ongletDemande('?onglet=b', ['a', 'b'], 'a') === 'b');

// E — l'écran
const rendu = (p: Partial<React.ComponentProps<typeof Tiroirs>> = {}) => renderToStaticMarkup(<Tiroirs tiroirs={tiroirsPour(compte())} langue="fr" onDeconnexion={() => {}} {...p} />);
const ferme = rendu(), ouvert = rendu({ ouvertAuDepart: 'formule' }), explique = rendu({ ouvertAuDepart: 'formule', expliqueAuDepart: true });
v('E1 tout est fermé au départ, aucun outil ni « i »', (ferme.match(/data-poignee/g) || []).length === 6 && !ferme.includes('aria-expanded="true"') && !ferme.includes('outil-') && !ferme.includes('info-'));
v('E2 un seul tiroir ouvert, avec ses seuls outils', (ouvert.match(/data-poignee="[a-z]+" aria-expanded="true"/g) || []).length === 1 && ouvert.includes('outil-premium') && !ouvert.includes('outil-profil'));
v('E3 l’explication n’apparaît que derrière le « i »', !ouvert.includes('Acheter des crédits.') && explique.includes('Acheter des crédits.'));
v('E4 icônes au trait, couleur de la marque par le thème, aucun hexadécimal ni emoji', ouvert.includes('<svg') && ouvert.includes('text-accent') && !/#[0-9a-f]{6}/i.test(src('components/plus/Tiroirs.tsx')) && !/\p{Extended_Pictographic}/u.test(ouvert));

// F — branchement
const barre = src('components/layout/bottom-nav.tsx'), entete = src('components/layout/header.tsx');
// 218 (21/12) : la barre du bas est devenue la barre COMMUNE (Accueil, Publications, Chat, Live, Rencontre).
// « Plus » passe dans l'en-tête, téléphone compris, et seulement si allumé : même règle, autre place.
v('F1 « Plus » seulement si allumé, dans l’en-tête (téléphone et ordinateur), plus dans la barre', /\{avecPlus && \([\s\S]{0,120}href="\/plus"[\s\S]{0,120}ouvrir-plus-mobile/.test(entete) && /isLoggedIn && avecPlus && \(/.test(entete) && !/PLUS_ITEM/.test(barre));
v('F2 en-tête : l’ancien menu reste quand c’est éteint, jamais les deux ensemble', (entete.match(/!avecPlus && <MenuIntegre \/>/g) || []).length === 2 && /isLoggedIn && avecPlus && \(/.test(entete));
v('F4 en-tête et page disent si la personne est connectée', [entete].every((t) => /tiroirsVisibles\(tiroirsPlus, \{ connecte: isLoggedIn, role: userProfile\?\.role \}\)/.test(t)) && /tiroirsVisibles\(tiroirsPlus, \{ connecte: !!user, role: userProfile\?\.role \}\)/.test(src('app/plus/page.tsx')));
v('F3 page « Plus » éteinte : renvoi au profil', /if \(pret && !visible\) router\.replace\('\/profile'\)/.test(src('app/plus/page.tsx')) && /AuthGuard/.test(src('app/plus/layout.tsx')));

console.log(`\n${ok} PASS · ${ko} FAIL`);
process.exit(ko ? 1 : 0);
