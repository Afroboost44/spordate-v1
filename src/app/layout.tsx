import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { LanguageProvider } from "@/context/LanguageContext";
import { AuthProvider } from "@/context/AuthContext";
import ApiBasePathPatch from "@/components/ApiBasePathPatch";
import BridgeAutoLogin from "@/components/BridgeAutoLogin"; // V387
import PiloteAutoLogin from '@/components/PiloteAutoLogin';
import PWARegister from "@/components/PWARegister";
import { EcranSporDate } from "@/components/EcranSporDate"; // 318
import { SanctionBanner } from "@/components/SanctionBanner";
import AdminBroadcastModal from "@/components/AdminBroadcastModal";
import { ThemeProvider } from "@/components/ThemeProvider";
import { BrandProvider } from "@/components/BrandProvider";
import { getServerTheme, buildThemeStyleString } from "@/lib/theme/server";
import { getServerBrand } from "@/lib/brand/server";
import { NOM_ONGLET } from '@/lib/bridge/marque';
import Cadre330 from '@/components/Cadre330';

// Phase 9.5 c18 BUG K — police globale Plus Jakarta Sans (alternative libre proche
// de Canva Sans, souhait Bassi). Chargée via next/font/google : self-hosted, pas de
// FOUT, performance optimale (preloaded CSS).
const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

// 218 — polices du nouveau design (titres serif fins + texte), servies par le site lui-même :
// aucun appel extérieur. Elles ne s'appliquent qu'aux écrans rhabillés (classe `d218`).
const serif218 = localFont({
  src: [
    { path: "./polices218/newsreader-latin-opsz-normal.woff2", style: "normal", weight: "200 800" },
    { path: "./polices218/newsreader-latin-opsz-italic.woff2", style: "italic", weight: "200 800" },
  ],
  variable: "--font-serif218",
  display: "swap",
});
const sans218 = localFont({
  src: [{ path: "./polices218/instrument-sans-latin-wght-normal.woff2", style: "normal", weight: "400 700" }],
  variable: "--font-sans218",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    // 260 — l'onglet dit « Rencontre · Afroboost » sur Rencontre intégrée.
    default: NOM_ONGLET,
    template: `%s · ${NOM_ONGLET}`,
  },
  description: "La plateforme suisse de rencontres par le sport et la danse.",
  // Fix #128 — manifest dynamique via src/app/manifest.ts (Next.js sert à
  // /manifest.webmanifest). Lit settings/site.brand pour servir les logos
  // uploadés par l'admin. public/manifest.json reste comme legacy fallback.
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: NOM_ONGLET,
  },
  // Fix #205 — On NE déclare PLUS les icons statiques dans metadata.icons.
  // Raison : Next.js Metadata API injecte ces <link> AVANT ceux qu'on injecte
  // manuellement dans <head>, ce qui fait que sur certains navigateurs (Chrome
  // mobile install dialog, iOS PWA dialog) le logo "S" statique fallback était
  // détecté même lorsque brand.icon192Url custom existait dans Firestore.
  //
  // La nouvelle logique est strictement gérée dans le RootLayout ci-dessous :
  //   - Si brand custom configuré → on injecte UNIQUEMENT les <link> custom
  //   - Sinon → on injecte UNIQUEMENT les <link> statiques fallback /icons/*
  //
  // Plus jamais les deux côte-à-côte = plus jamais de réapparition du "S".
  // Fix #206 — OG/Twitter images statiques retirées (l'ancien /og-image.png
  // contenait l'ancien logo "S" et a été supprimé physiquement du repo). Si
  // l'admin a uploadé un brand custom avec ogImageUrl, on l'utilisera ici dès
  // que le slot sera ajouté au schéma. En attendant, pas de preview social
  // statique plutôt qu'un faux preview avec l'ancien logo.
  openGraph: {
    title: NOM_ONGLET,
    description: "Sport pour de vraies rencontres en Suisse romande.",
    type: "website",
    locale: "fr_CH",
  },
  twitter: {
    card: "summary_large_image",
    title: NOM_ONGLET,
    description: "Sport pour de vraies rencontres en Suisse romande.",
  },
};

export const viewport: Viewport = {
  // BUG #86 — themeColor était "var(--accent-color)" (rose Spordateur), ce qui
  // teintait la barre système iOS/Android (horaire/batterie/réseau) en rose.
  // Bassi veut la barre noire cohérente avec le fond du site. Fix : "#000000".
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

// Fix FOUC — sans force-dynamic, Next.js peut figer le layout au build avec
// les anciennes valeurs admin (theme couleur, brand logos) dans le HTML
// statique. Avec force-dynamic, `getServerTheme()` + `getServerBrand()` sont
// évalués à chaque request — leur cache 60s interne (unstable_cache, purgé
// par /api/admin/site/revalidate après save admin) limite les reads
// Firestore. Sans ça, le <style id="server-theme"> contiendrait la couleur
// figée au build → FOUC garanti après save admin.
export const dynamic = 'force-dynamic';

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Fix FOUC — fetch settings/site.primaryColor en SSR via Admin SDK et
  // injecte les CSS variables (--accent-color, --primary, etc.) dans un
  // <style> inline en <head>. Le premier paint utilise la bonne couleur,
  // plus de flash 1s entre la couleur du :root et la couleur sauvegardée.
  // Le ThemeProvider client reste actif pour les updates realtime admin.
  const theme = await getServerTheme();
  const themeStyle = buildThemeStyleString(theme);
  // Fix #128 + #205 — Lecture brand logos uploadés par admin. Logique STRICTE :
  // si admin a uploadé un set complet → ON N'INJECTE JAMAIS le fallback "S"
  // statique. Sinon → on retombe sur les PNG statiques /icons/* (fallback légal
  // si l'admin n'a pas encore configuré son logo).
  const brand = await getServerBrand();
  const v = brand?.version ? `?v=${brand.version}` : '';
  // Fix #205 — "hasBrand" = au moins UN slot custom dispo. Dès qu'il y en a un,
  // on rentre en mode "tout custom", on n'injecte plus de fallback statique.
  const hasBrand = !!(
    brand?.icon16Url ||
    brand?.icon32Url ||
    brand?.icon192Url ||
    brand?.icon512Url ||
    brand?.appleTouch180Url
  );

  return (
    <html lang="fr" className={`dark ${jakarta.variable} ${serif218.variable} ${sans218.variable}`} style={{ backgroundColor: '#000000' }}>
      <head>
        {/* Bug fix Bassi 28/05 (flash blanc splash PWA) — On force le fond
            noir dès la PREMIÈRE balise <head> via un <style> inline. Sans
            ça, le user-agent (Chrome Android, Safari iOS PWA) affiche un
            écran blanc default tant que la CSS app n'est pas chargée, ce
            qui provoque un flash BLANC visible avant que le splash noir du
            manifest prenne le relais. Ce <style> est appliqué AVANT toute
            autre règle (avant `globals.css`, avant Tailwind base) car le
            navigateur lit le HTML dans l'ordre. Le `!important` couvre les
            règles user-agent (Chrome a parfois un `background-color: white`
            default sur html/body en mode mobile). */}
        <style
          dangerouslySetInnerHTML={{
            __html:
              'html,body{background-color:#000000 !important;}html{color-scheme:dark;}',
          }}
        />
        <style id="server-theme" dangerouslySetInnerHTML={{ __html: themeStyle }} />
        {/* Fix #128 + #205 — STRICT : si admin a uploadé un logo, on injecte
            UNIQUEMENT les <link> custom. Sinon UNIQUEMENT les <link> statiques.
            Plus jamais les deux ensemble → plus de réapparition du "S" cache. */}
        {hasBrand ? (
          <>
            {brand?.icon32Url && (
              <link rel="icon" type="image/png" sizes="32x32" href={`${brand.icon32Url}${v}`} />
            )}
            {brand?.icon16Url && (
              <link rel="icon" type="image/png" sizes="16x16" href={`${brand.icon16Url}${v}`} />
            )}
            {brand?.icon192Url && (
              <link rel="icon" type="image/png" sizes="192x192" href={`${brand.icon192Url}${v}`} />
            )}
            {brand?.icon512Url && (
              <link rel="icon" type="image/png" sizes="512x512" href={`${brand.icon512Url}${v}`} />
            )}
            {brand?.appleTouch180Url && (
              <link rel="apple-touch-icon" sizes="180x180" href={`${brand.appleTouch180Url}${v}`} />
            )}
          </>
        ) : (
          <>
            {/* Fix #206 — Tous les anciens logos "S" statiques ont été supprimés
                physiquement du repo. On utilise un seul placeholder neutre rose
                accent (#D91CD2, 192×192 uni, aucun motif "S") pour TOUTES les
                tailles, le temps que l'admin uploade son brand custom. */}
            <link rel="icon" type="image/png" sizes="32x32" href="/icons/placeholder.png?v=35" />
            <link rel="icon" type="image/png" sizes="16x16" href="/icons/placeholder.png?v=35" />
            <link rel="icon" type="image/png" sizes="192x192" href="/icons/placeholder.png?v=35" />
            <link rel="icon" type="image/png" sizes="512x512" href="/icons/placeholder.png?v=35" />
            <link rel="apple-touch-icon" sizes="180x180" href="/icons/placeholder.png?v=35" />
          </>
        )}
        <meta name="apple-mobile-web-app-capable" content="yes" />
        {/* BUG #87 — "black-translucent" laisse passer le contenu du site sous
            la status bar iOS, ce qui crée le trait violet/rose vu par Bassi.
            "black" rend la barre OPAQUE noire complète, comme demandé. */}
        <meta name="apple-mobile-web-app-status-bar-style" content="black" />
        {/* BUG #87 — meta theme-color explicite multi-variants pour forcer
            la status bar noire sur tous les navigateurs (Chrome Android,
            Safari iOS, Edge mobile, etc.). Sans cette redondance, certains
            navigateurs ignorent le viewport.themeColor de Next.js. */}
        <meta name="theme-color" content="#000000" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#000000" />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#000000" />
        <meta name="msapplication-navbutton-color" content="#000000" />
        {/* Fix #207 — Splash screen iOS PWA.
            BUG résolu : avant, on déclarait 9 <link rel="apple-touch-startup-image">
            tous pointant vers le MÊME splash1024Url (1024×1024). iOS ne peut
            pas adapter ce splash carré aux résolutions iPhone modernes
            (notamment iPhone 14 Pro = 1179×2556, iPhone 16 = 1206×2622).
            Quand iOS ne trouve PAS de splash matchant la résolution exacte
            du device, il fallback sur du BLANC PUR et centre l'image. C'est
            EXACTEMENT le bug visible chez Bassi : fond blanc + boîte noire
            opaque (le splash 1024×1024 avec son fond noir) centrée dessus.
            Solution : on n'injecte plus AUCUN apple-touch-startup-image.
            iOS, à défaut de splash, utilise alors l'icône apple-touch-icon
            sur le background-color du manifest (#000000 noir). Résultat :
            fond noir uni + icône logo centrée — premium et cohérent dark mode.
            Quand iOS 17+ implementera la spec PWA `display_override: ["browser"]`
            avec splash dynamique inline, on pourra revenir à un splash custom. */}
        {/* ── LE VOILE DU PONT — avant le premier pixel ──────────────────
            Un membre venu d'afroboost arrive sur `/rencontre?t=…`, c'est-à-dire
            sur la RACINE de cette application : la landing. Et cette page est
            `force-dynamic`, donc rendue par le serveur et peinte tout de suite.
            `BridgeAutoLogin` est un composant CLIENT : son effet n'agit qu'après
            l'hydratation, puis attend deux allers-retours réseau — la
            vérification du jeton, puis Firebase. Entre les deux, la landing
            reste à l'écran une à deux secondes, avec son bouton « Rejoindre »
            proposé à quelqu'un qui est déjà en train d'entrer.

            Aucun composant React ne peut couvrir ce moment : ils arrivent tous
            APRÈS l'hydratation, c'est-à-dire après le début du flash. D'où ce
            script inline, exécuté pendant l'analyse du document, avant le
            premier paint. Même motif que l'anti-FOUC du thème sur afroboost.

            IL NE MASQUE QUE SI UN JETON EST PRÉSENT. Une visite normale de la
            landing n'est jamais touchée. Et il ne fait que CACHER : il ne
            redirige pas, ne décide rien, ne lit aucune identité. La sécurité
            reste entièrement du côté de `/api/bridge/verify` — ce lot ne change
            que ce qu'on voit pendant l'attente.

            LE VOILE SE LÈVE TOUJOURS. Si l'échange échoue, `BridgeAutoLogin`
            retire l'attribut et la landing réapparaît : le repli normal. Et par
            sécurité, une animation le lève au bout de 8 s même si le script
            client ne s'exécutait jamais — un écran noir mort serait pire que le
            flash qu'on corrige. */}
        <style dangerouslySetInnerHTML={{ __html: `
html[data-pont-afroboost] body * { visibility: hidden !important; }
/* 318 — plus de squelette gris : l'écran SporDate (EcranSporDate, le même que l'application installée) dès la
   première image, pendant que le pont ouvre la session ET jusqu'à ce que la page d'arrivée soit prête. */
.pont-voile { display: none !important; }
html[data-pont-afroboost] .pont-voile { display: flex !important; z-index: 2147483646 !important; animation: pont-abandon 0s linear 8s forwards; }
/* 330 : dans le cadre de l'espace, l'écran SporDate tient plus longtemps (jamais de gris pendant un passage lent). */
html[data-cadre-330][data-pont-afroboost] .pont-voile { animation-delay: 20s; }
html[data-pont-afroboost] .pont-voile, html[data-pont-afroboost] .pont-voile * { visibility: visible !important; }
@keyframes pont-abandon { to { opacity: 0; visibility: hidden; pointer-events: none; } }
        `.trim() }} />
        <script dangerouslySetInnerHTML={{ __html: `
(function(){try{
  var suite=false;
  try{ suite=sessionStorage.getItem('sd318-pont-suite')==='1'; if(suite) sessionStorage.removeItem('sd318-pont-suite'); }catch(e){}
  try{ if(window.self!==window.top && window.top.location.origin===window.location.origin) document.documentElement.setAttribute('data-cadre-330',''); }catch(e){}
  if(!suite && !/[?&](t|pont327)=/.test(window.location.search)) return;
  document.documentElement.setAttribute('data-pont-afroboost', suite ? 'suite' : '1');
}catch(e){}})();
        `.trim() }} />
      </head>
      <body className="font-body" style={{ backgroundColor: '#000000' }}>
        {/* Tout PREMIER enfant : le module s'exécute avant qu'AuthProvider,
            monté juste après, ne déclenche son premier appel d'API. */}
        <ApiBasePathPatch />
        {/* V387 : APRES ApiBasePathPatch — l'echange passe par /api/bridge/verify,
            qui doit deja etre reecrit vers /rencontre/api/... */}
        <BridgeAutoLogin />
        {/* Pilote Afroboost : n'agit que sur `?pt=` (jeton du pilote) ; le pont historique n'est pas touché. */}
        <PiloteAutoLogin />
        {/* 330 : dans le cadre invisible de l'espace Afroboost seulement (signal « prête », navigations vers l'onglet). */}
        <Cadre330 />
        {/* 318 — le voile du pont : l'écran SporDate, HORS des fournisseurs (qui ne rendent rien côté serveur) pour
            être dans le HTML dès la première image ; caché tant que le script inline ne l'allume pas. */}
        <EcranSporDate className="pont-voile" testid="pont-voile" />
        <AuthProvider>
          <LanguageProvider>
            <ThemeProvider>
              <BrandProvider initialBrand={brand}>
                <SanctionBanner />
                {children}
                <Toaster />
                <PWARegister />
                <AdminBroadcastModal />
              </BrandProvider>
            </ThemeProvider>
          </LanguageProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
