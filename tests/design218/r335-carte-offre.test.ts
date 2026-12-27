/**
 * 335 (maquette 336 validée par le coach, 25/12) — « Activités » de l'espace : la carte d'offre d'afroboost.com.
 * Exécution : npx tsx tests/design218/r335-carte-offre.test.ts
 */
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { mediaCours335, adresseSure, estFichierVideo, urlMediaOffre366, origineMediasSure366, CREDIT_DEFAUT_335, PHOTO_DEFAUT_335 } from '../../src/lib/duo259/media335';
let ok = 0, ko = 0;
const v = (l: string, c: boolean, d?: unknown) => { if (c) { ok++; console.log(`PASS  ${l}`); } else { ko++; console.log(`FAIL  ${l}`, d ?? ''); } };
const RACINE = join(__dirname, '..', '..');
const lire = (p: string) => readFileSync(join(RACINE, p), 'utf8');
const comp = lire('src/components/duo259/ActivitesCoach326.tsx');
const css = lire('src/app/globals.css');
const bloc = css.slice(css.indexOf('/* 335 —'));
const CL = 'https://res.cloudinary.com/x/image/upload/v1/a.jpg';
const VID = 'https://res.cloudinary.com/x/video/upload/v1/b.mp4';

// A — règle du média (celle du site : thumbnail > images > videoUrl-image ; vidéo = fichier videoUrl)
v('A1 aucun média (cas d\'aujourd\'hui) -> photo par défaut Lucas Vuitel + crédit', (() => { const m = mediaCours335({}); return m.type === 'defaut' && m.src === PHOTO_DEFAUT_335 && m.credit === 'Photo : Lucas Vuitel - MaVu'; })());
v('A2 photo par défaut préfixée par le basePath', mediaCours335(undefined, '/rencontre').src === '/rencontre/activites335/defaut-offre.jpg');
v('A3 thumbnail d\'abord', (() => { const m = mediaCours335({ thumbnail: CL, images: ['https://a.example/b.jpg'] }); return m.type === 'image' && m.src === CL; })());
v('A4 sinon images[0]', (() => { const m = mediaCours335({ images: [CL] }); return m.type === 'image' && m.src === CL; })());
v('A5 vidéo fichier -> vidéo, image de l\'offre en aperçu', (() => { const m = mediaCours335({ videoUrl: VID, thumbnail: CL }); return m.type === 'video' && m.src === VID && m.poster === CL; })());
v('A6 YouTube / Vimeo restent en image (ou photo par défaut)', !estFichierVideo('https://www.youtube.com/watch?v=x') && mediaCours335({ videoUrl: 'https://vimeo.com/1', images: [CL] }).type === 'image'
  && mediaCours335({ videoUrl: 'https://youtu.be/x' }).type === 'defaut');
v('A7 videoUrl qui est une image -> image', mediaCours335({ videoUrl: CL }).type === 'image');
v('A8 5 images au plus lues', mediaCours335({ images: ['x', 'y', 'z', 'w', 'u', CL] }).type === 'defaut');
v('A9 adresses refusées (http, javascript:, //, guillemets, ..) -> photo par défaut',
  ['http://a.example/a.jpg', 'javascript:alert(1)', '//a.example/a.jpg', 'https://a.example/a.jpg" onerror="x', '/a/../b.jpg', 42, null].every((u) => adresseSure(u) === null)
  && mediaCours335({ thumbnail: 'javascript:alert(1)', videoUrl: 'http://a.example/v.mp4' }).type === 'defaut');
v('A10 la photo par défaut existe dans public/', statSync(join(RACINE, 'public', PHOTO_DEFAUT_335)).size > 10000);
v('A11 crédit exact', CREDIT_DEFAUT_335 === 'Photo : Lucas Vuitel - MaVu');

// B — la carte, à l'identique de la maquette
v('B1 zone média de 220 px, coins 16 px, largeur max(280px, min(340px, 100%))', bloc.includes('.d335-media { position: relative; height: 220px;') && bloc.includes('border-radius: 16px') && bloc.includes('width: max(280px, min(340px, 100%))'));
v('B2 vidéo muette en boucle, en ligne', /<video[^>]*autoPlay=\{!reduit\}[^>]*muted[^>]*loop[^>]*playsInline/.test(comp));
v('B3 « réduire les animations » : la vidéo ne démarre pas seule', comp.includes("matchMedia('(prefers-reduced-motion: reduce)')"));
v('B4 « Réserver » 38 % + « Réserver pour deux »', bloc.includes('.d335-reserver { flex: 0 0 38%;') && comp.includes("t('r326_reserver')") && comp.includes("t('r326_pour_deux')"));
v('B5 jusqu\'à 3 colonnes de 340 px, centrées, sur ordinateur', bloc.includes('grid-template-columns: repeat(auto-fit, 340px)') && bloc.includes('.d326:has(.d335-grille) { max-width: 1120px; }'));
v('B6 crédit affiché sur la photo par défaut', comp.includes('data-testid="r335-credit"'));
v('B7 aucune nouvelle couleur (ni hex ni rgba) dans le CSS 335 ni le composant', !/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(bloc) && !/#[0-9a-fA-F]{3,8}\b/.test(comp));
v('B8 aucun prix affiché ni calculé', !/prix_place|ouvrirPaiement|montant\(/.test(comp));
v('B9 aucun lien vers les activités partenaires', !/\/activities\b|partenaire/i.test(comp.replace(/\/\*[\s\S]*?\*\//g, '')));
v('B11 le lien du lieu ne sort que vers une adresse https (adresseSure(lienGps(…)))', comp.includes('adresseSure(lienGps(c.lieu.gps))') && comp.includes('href={carte}') && comp.includes('rel="noopener noreferrer"'));
v('B10 aucun emoji', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(comp + bloc));

// D — 366 (coach, 27/12) : images cassées dans « Les cours Afroboost de ton coach » (chemins relatifs d'afroboost.com
// préfixés par /rencontre -> 404) et vidéo .mp4 de « PULSE x10 » posée dans un <img>. Données = champs RÉELS de GET /api/offers.
const IMG = '/api/files/ca235e1e60dd42a5/image_ca235e1e60dd42a5.jpg';
const MP4 = '/api/files/d448d25222714116/video_d448d25222714116.mp4';
const PNG = '/api/files/44d0e777a19b41ba/image_44d0e777a19b41ba.png';
v('D1 chemin relatif d\'une offre -> adresse absolue https://afroboost.com (jamais /rencontre/api/files)', (() => { const m = mediaCours335({ thumbnail: IMG, images: [IMG] }, '/rencontre', 0);
  return m.type === 'image' && m.src === 'https://afroboost.com' + IMG; })());
v('D2 « PULSE x10 » : .mp4 dans thumbnail et images[] -> vidéo, jamais un <img>', (() => { const m = mediaCours335({ thumbnail: MP4, images: [MP4] }, '/rencontre', 1);
  return m.type === 'video' && m.src === 'https://afroboost.com' + MP4; })());
v('D3 vidéo sans image d\'aperçu -> la photo par défaut du rang en aperçu (jamais un cadre noir ou gris)', (() => { const m = mediaCours335({ thumbnail: MP4 }, '/rencontre', 1);
  return m.type === 'video' && m.poster === '/rencontre/activites335/offre-deux.jpg'; })());
v('D4 vidéo + image : l\'image de l\'offre (absolue) en aperçu', (() => { const m = mediaCours335({ thumbnail: IMG, videoUrl: MP4 }, '/rencontre');
  return m.type === 'video' && m.poster === 'https://afroboost.com' + IMG; })());
v('D5 videoUrl qui est une image (cas « Mensuel Liberté ») -> image absolue', (() => { const m = mediaCours335({ thumbnail: '', images: [], videoUrl: PNG }, '/rencontre');
  return m.type === 'image' && m.src === 'https://afroboost.com' + PNG; })());
v('D6 chaque média porte son repli (photo par défaut du rang, basePath compris)', mediaCours335({ thumbnail: IMG }, '/rencontre', 2).repli === '/rencontre/activites335/offre-cours.jpg'
  && mediaCours335({}, '/rencontre', 0).repli === '/rencontre/activites335/defaut-offre.jpg');
v('D7 origine réglée : seulement https + hôte de la liste blanche (comparaison exacte), sinon afroboost.com',
  origineMediasSure366('https://www.afroboost.com') === 'https://www.afroboost.com'
  && ['https://staging.example', 'https://afroboost.com@evil.example', 'https://user:pw@afroboost.com', 'https://afroboost.com.evil.example',
    'https://evil-afroboost.com', 'http://afroboost.com', 'javascript:alert(1)', 'https://afroboost.com:8443', 'https://afroboost.com/x', 42, '']
    .every((o) => origineMediasSure366(o) === 'https://afroboost.com')
  && urlMediaOffre366(IMG, 'https://afroboost.com@evil.example') === 'https://afroboost.com' + IMG && urlMediaOffre366(CL) === CL);
v('D7b URL absolues des offres : userinfo, sous-domaine piégé, http, javascript:, hôte inconnu -> refusées -> photo de repli',
  ['https://afroboost.com@evil.example/a.jpg', 'https://u:p@res.cloudinary.com/x/image/upload/a.jpg', 'https://res.cloudinary.com.evil.example/a.jpg',
    'https://afroboost.com.evil.example/a.jpg', 'http://afroboost.com/a.jpg', 'javascript:alert(1)', 'https://a.example/b.jpg', 'https://evil.example/v.mp4']
    .every((u) => { const m = mediaCours335({ thumbnail: u, videoUrl: u }, '/rencontre', 0); return m.type === 'defaut' && m.src === '/rencontre/activites335/defaut-offre.jpg'; })
  && mediaCours335({ thumbnail: CL }).type === 'image' && mediaCours335({ videoUrl: VID }).type === 'video'
  && mediaCours335({ thumbnail: 'https://afroboost.com/api/files/x/image_x.jpg' }).type === 'image');
v('D8 la carte retombe sur la photo par défaut si le média échoue (onError sur <img> et <video>)', /onError=\{\(\) => setEchec\(m\.src\)\}/.test(comp)
  && (comp.match(/onError=/g) || []).length >= 2 && comp.includes("{ type: 'defaut', src: m.repli, credit: CREDIT_DEFAUT_335 }"));
v('D8b aperçu de vidéo préchargé (new Image) : en erreur, l\'aperçu devient la photo par défaut (jamais de cadre sombre)',
  comp.includes('const img = new Image();') && comp.includes('img.onerror') && comp.includes('{ ...m, poster: m.repli }') && comp.includes('poster={vue.poster || m.repli}'));
v('D9 médias lus depuis l\'origine Afroboost (jamais le domaine de SporDate)', comp.includes('mediaCours335(c, base, i, origineMedias)') && comp.includes('NEXT_PUBLIC_AFROBOOST_ORIGIN || ORIGINE_MEDIAS_366'));

console.log(`\n${ok} PASS · ${ko} FAIL`);
if (ko) process.exit(1);
