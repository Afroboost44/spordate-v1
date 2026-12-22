"use client";

import { useFlechePageActive } from '@/lib/design218/flechePage';
import Link from 'next/link';
import { useEffect, useState, type MouseEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Menu, Bell, Languages, LogOut, Crown, Building } from 'lucide-react';
import { NotificationBadge, useNotificationsNonLues } from '@/components/notifications/NotificationBadge';
import { useLanguage } from '@/context/LanguageContext';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useAuth } from '@/context/AuthContext';
import { usePartenaireActif } from '@/lib/partner/usePartenaireActif';
import { tiroirsVisibles } from '@/lib/plus/tiroirs';
import { useFeatureFlags } from '@/lib/site/useFeatureFlags';
import { CreditsBadge } from '@/components/layout/CreditsBadge';
import { AdminMenuLink } from '@/components/layout/AdminMenuLink';


// ─── S LOGO COMPONENT (Phase 9.5 c12 — branding refresh) ─────────
// Accent feature : remplace l'ancien <img PNG> statique par le SVG inline
// SpordateurLogo qui suit text-accent (dynamique via /admin "Couleur principale").
import { SpordateurLogo } from '@/components/SpordateurLogo';
import { EN_MODE_INTEGRE } from '@/lib/bridge/destination';
import { Icone218 } from '@/components/design218/Icone218';
import { memoriserOrigine, lireAdresseRetour, noterPassage, lirePile, cibleRetour } from '@/lib/bridge/retourOrigine';
import { usePathname, useRouter } from 'next/navigation';

// 218 — nouveau design : le nom visible est « Rencontre » dans les deux modes (jamais
// « Spordateur »). L'en-tête porte, comme sur les maquettes : logo, chat, « ⋯ » de la page, menu.
const NOM_VISIBLE = 'Rencontre';

/** 218 — point de non-lues sur l'icône du menu (téléphone : la cloche est rangée dans le menu). */
function PointNonLues() {
  return (
    <>
      <span
        aria-hidden="true"
        data-testid="point-non-lues"
        className="pointer-events-none absolute top-2 right-2 h-2.5 w-2.5 rounded-full bg-[color:var(--sv-lumiere)] ring-2 ring-[color:var(--sv-encre)]"
      />
      <span className="sr-only">Notifications non lues</span>
    </>
  );
}

function SLogo({ className = "h-7 w-7" }: { className?: string }) {
  // 218 — le logo de Rencontre dans un carré au filet, couleur papier (maquettes re-1 à re-5).
  return (
    <span className="inline-grid place-items-center w-[34px] h-[34px] rounded-[10px] border border-[color:var(--sv-filet)] shrink-0">
      <SpordateurLogo className={className} ariaLabel={NOM_VISIBLE} />
    </span>
  );
}

// ─── RETOUR VERS AFROBOOST (mode intégré) ────────────────────────────────
// Spordateur est servi sous `afroboost.com/rencontre`. Un membre venu de là
// n'avait AUCUN chemin de retour : ni bouton, ni logo cliquable, ni route.
// Le seul moyen était la flèche « précédent » du navigateur — absente en PWA
// installée, où l'on se retrouvait donc enfermé.
//
// Le lien n'apparaît QUE dans le mode intégré, décidé par le `basePath` : en
// accès direct sur le domaine propre de Spordateur, il n'aurait aucun sens et
// reste donc invisible. Aucune condition codée en dur sur un domaine.
//
// `<a>` et non `<Link>` : on QUITTE l'application Next, on ne navigue pas
// dedans. Un `Link` tenterait une navigation cliente vers une route qui
// n'existe pas de ce côté.
function RetourAfroboost({ compact = false }: { compact?: boolean }) {
  // 252 — une seule flèche : si la page montre la sienne, celle de l'en-tête se retire.
  const flecheDeLaPage = useFlechePageActive(compact ? 'mobile' : 'ordinateur');
  // 241 — retour « là d'où l'on vient » : la page d'Afroboost qui a ouvert Rencontre (espace
  // membre, publications…), retenue à l'entrée ; repli « / » (comportement d'avant). Bouton rond
  // au nouveau design, icône SVG au trait (plus de flèche en caractère).
  // 252 — dans une sous-page de Rencontre, le retour revient à la page de Rencontre précédente
  // (historique) ; sur la première page de Rencontre, à Afroboost.
  const chemin = usePathname() || '';
  const router = useRouter();
  const [adresse, setAdresse] = useState('/');
  useEffect(() => {
    if (!EN_MODE_INTEGRE) return;
    memoriserOrigine(process.env.NEXT_PUBLIC_BASE_PATH || '');
    setAdresse(lireAdresseRetour());
  }, []);
  useEffect(() => {
    if (!EN_MODE_INTEGRE || !chemin) return;
    noterPassage(chemin);
  }, [chemin]);
  if (!EN_MODE_INTEGRE || flecheDeLaPage) return null;
  const surClic = (e: MouseEvent<HTMLAnchorElement>) => {
    if (cibleRetour(lirePile()) === 'historique' && window.history.length > 1) { e.preventDefault(); router.back(); }
  };
  return (
    <a
      href={adresse}
      onClick={surClic}
      aria-label="Retour"
      title="Retour"
      className={`d218-rond shrink-0 ${compact ? '' : 'mr-2'}`}
      data-testid="retour-afroboost"
      data-retour={adresse}
    >
      <Icone218 nom="retour" />
    </a>
  );
}

export default function Header() {
  const { t, setLanguage, language } = useLanguage();
  const { isLoggedIn, loading, logout, user, userProfile } = useAuth();
  // Phase 9.5 c21 — utilise discoveryMode 3-state (vs ancien boolean discoveryEnabled).
  // L'item nav 'Rencontres' apparaît si mode !== 'disabled' (préserve comportement c8).
  const { discoveryMode, tiroirsPlus } = useFeatureFlags();
  const discoveryEnabled = discoveryMode !== 'disabled';
  const isPartner = usePartenaireActif(isLoggedIn ? user?.email : null);
  // 184 — tiroirs allumés pour ce compte : l'icône du menu ouvre la page « Plus » (sur téléphone, c'est la barre du bas).
  // 218 — un seul compteur de non-lues pour tout l'en-tête (cloches + point du menu).
  const nonLues = useNotificationsNonLues(isLoggedIn);
  const avecPlus = tiroirsVisibles(tiroirsPlus, { connecte: isLoggedIn, role: userProfile?.role });

  const navLinks = [
    { href: "/activities", label: t('nav_activities') || "Activités" },
    ...(discoveryEnabled
      ? [{ href: "/discovery", label: t('nav_discovery') || "Rencontres" }]
      : []),
    { href: "/profile", label: t('nav_profile') || "Mon Profil" },
    { href: "/premium", label: "Premium", isPremium: true },
  ];

  const authenticatedLinks = [
      { href: "/notifications", label: t('nav_notifications') || "Notifications" },
  ];

  // ── LE MENU DU MODE INTÉGRÉ ────────────────────────────────────────────
  // Simplifier la navigation ne doit JAMAIS revenir à supprimer un accès. Le
  // lot précédent avait retiré Activités, Profil, Premium et Notifications de
  // la barre : ils n'étaient plus atteignables qu'en tapant l'URL. Ils
  // reviennent ici, derrière une seule icône, au lieu de six liens alignés.
  //
  // CE SONT LES MÊMES ROUTES, pas des copies : `/activities`, `/discovery`,
  // `/chat`, `/profile`, `/premium`, `/notifications` existent déjà et ne sont
  // ni dupliquées ni réécrites. On ne fait que rouvrir la porte.
  //
  // « Messages » y figure alors qu'il n'est pas dans `navLinks` : il vivait
  // seulement dans la barre du bas, donc invisible sur desktop. Ajouter le lien
  // ICI plutôt que dans `navLinks` laisse le mode autonome strictement inchangé.
  // 252 — ZÉRO DOUBLON (règle du coach) : une fonction n'apparaît qu'une fois à l'écran.
  //   « Messages » (/chat) = l'onglet « Chat » de la barre du bas ;
  //   « Notifications » = la cloche, déjà dans ce même menu. Les routes existent toujours.
  const DEJA_A_L_ECRAN = new Set(['/chat', '/notifications']);
  const liensMenuIntegre = [
    ...navLinks.filter((l) => l.href !== '/profile' && !DEJA_A_L_ECRAN.has(l.href)),
    { href: "/profile", label: t('nav_profile') || "Mon Profil" },
    ...authenticatedLinks.filter((l) => !DEJA_A_L_ECRAN.has(l.href)),
  ];

  const handleLogout = async () => {
    await logout();
  };

  /** Le menu compact du mode intégré : une icône, toutes les fonctions. */
  const MenuIntegre = () => (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Menu" data-testid="menu-integre" className="d218-rond hover:bg-transparent relative">
          <Icone218 nom="menu" />
          {nonLues > 0 && <PointNonLues />}
          <span className="sr-only">Menu</span>
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="d218 pt-12 w-[min(20rem,85vw)]">
        <SheetHeader>
          <SheetTitle className="sr-only">Menu</SheetTitle>
        </SheetHeader>
        {isLoggedIn && (
          <div className="px-4 pb-4 mb-2 border-b border-[color:var(--sv-filet)] flex items-center justify-between gap-3">
            {user?.displayName ? (
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{user.displayName}</p>
                <p className="text-xs text-[color:var(--sv-gris)] truncate">{user.email}</p>
              </div>
            ) : <span />}
            {/* 241 — en-tête réduit : les crédits passent dans le menu (téléphone et ordinateur). */}
            <span data-testid="menu-credits" className="shrink-0"><CreditsBadge /></span>
          </div>
        )}
        <nav className="flex flex-col text-base">
          {isLoggedIn && liensMenuIntegre.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="px-4 py-3 rounded-md hover:bg-accent/10 flex items-center gap-2"
              data-testid={`menu-integre-${link.href.replace('/', '')}`}
            >
              {(link as { isPremium?: boolean }).isPremium && <Crown className="h-4 w-4 text-accent" />}
              <span className="truncate">{link.label}</span>
            </Link>
          ))}
          {/* L'espace partenaire et la console admin restent proposés à qui y a
              droit : les masquer serait retirer un accès, pas simplifier. */}
          {isLoggedIn && isPartner && (
            <Link href="/partner/offers" className="px-4 py-3 rounded-md hover:bg-accent/10 text-accent flex items-center gap-2">
              <Building className="h-4 w-4 shrink-0" />
              <span className="truncate">{t('header_partner_space')}</span>
            </Link>
          )}
          {isLoggedIn && <AdminMenuLink variant="mobile" />}
          {/* 218 — sur téléphone, la cloche et la langue vivent ici (l'en-tête débordait à 360 px).
              241 — en-tête réduit : c'est vrai aussi sur ordinateur, à toutes les largeurs. */}
          <div className="px-4 py-3 flex items-center justify-between gap-2 border-t border-[color:var(--sv-filet)] mt-1">
            {isLoggedIn ? <NotificationBadge nonLues={nonLues} /> : <span />}
            <div className="flex items-center gap-1" role="group" aria-label="Langue">
              <Languages className="h-4 w-4 text-[color:var(--sv-gris)]" aria-hidden="true" />
              {(['fr', 'en', 'de'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLanguage(code)}
                  aria-pressed={language === code}
                  data-testid={`menu-langue-${code}`}
                  className={`px-2.5 py-1 rounded-full text-xs uppercase border ${language === code ? 'border-[color:var(--sv-papier)] text-[color:var(--sv-papier)]' : 'border-transparent text-[color:var(--sv-gris)]'}`}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>
          {isLoggedIn && (
            <button
              type="button"
              onClick={handleLogout}
              className="px-4 py-3 rounded-md hover:bg-accent/10 flex items-center gap-2 text-left text-muted-foreground"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              <span>{t('nav_logout') || 'Déconnexion'}</span>
            </button>
          )}
        </nav>
      </SheetContent>
    </Sheet>
  );

  return (
    <>
      {/* BUG #115 — Mini-header mobile (md:hidden) car le header desktop est
          hidden md:block → totalement invisible sur mobile. Bassi ne voyait
          donc PAS la cloche notifications sur PWA mobile. Ce mini-header
          affiche les 3 essentials : crédits, cloche, langue + petit logo. */}
      {!loading && isLoggedIn && (
        <header
          className="md:hidden sticky top-0 z-40 w-full d218-entete"
          style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
        >
          <div className="flex items-center justify-between h-14 px-3">
            <div className="flex items-center gap-2 min-w-0">
              <RetourAfroboost compact />
              <Link
                href={EN_MODE_INTEGRE ? '/discovery' : '/'}
                className="flex items-center gap-1.5 min-w-0"
              >
                <SLogo className="h-5 w-5" />
                {/* 218 — sous 400 px, le carré du logo suffit (mesure à 360 px : l'en-tête débordait). */}
                <span className="hidden min-[400px]:inline text-base font-semibold truncate">{NOM_VISIBLE}</span>
              </Link>
            </div>
            <div className="flex items-center gap-0.5">
              {/* 241 — en-tête réduit : 2 actions visibles (messages + menu) ; crédits, cloche et
                  langue sont rangés dans le menu (218 : mesure à 360 px). */}
              {/* 252 — une seule icône Chat : c'est l'onglet « Chat » de la barre du bas. */}
              <span data-entete-points="mobile" className="contents" />
              {/* 218 — la barre du bas est devenue la barre commune : le menu (ou « Plus » si
                  les tiroirs sont allumés) passe ici, dans les DEUX modes, sur téléphone. */}
              {!avecPlus && <MenuIntegre />}
              {avecPlus && (
                <Link href="/plus" className="d218-rond relative" aria-label="Plus" data-testid="ouvrir-plus-mobile">
                  <Icone218 nom="menu" />
                  {nonLues > 0 && <PointNonLues />}
                </Link>
              )}
            </div>
          </div>
        </header>
      )}

    <header className="hidden md:block sticky top-0 z-50 w-full d218-entete">
      <div className="container flex h-14 items-center">
        <div className="flex items-center md:flex-1">
          <RetourAfroboost />
          {/* En mode intégré le logo ne ramène pas à la landing — il n'y a
              plus de landing dans ce parcours. Il mène aux Rencontres, seule
              destination de ce mode. */}
          <Link
            href={EN_MODE_INTEGRE ? '/discovery' : '/'}
            className="mr-6 flex items-center space-x-2"
          >
            <SLogo className="h-5 w-5" />
            <span className="text-lg font-semibold">{NOM_VISIBLE}</span>
          </Link>
          {/* MODE INTÉGRÉ : la navigation historique de Spordateur disparaît.
              Sous `afroboost.com/rencontre`, une barre « Activités · Rencontres ·
              Mon Profil · Premium · Notifications » donne l'impression d'être
              entré dans un SECOND SITE — c'est précisément ce que le pont
              cherche à effacer.
              RIEN N'EST SUPPRIMÉ : ces routes existent toujours et restent
              atteignables depuis les actions qui en ont besoin (une carte mène
              au profil, un match ouvre le chat, une offre mène à la
              réservation). Seule la barre de navigation est retirée, et
              seulement ici. En mode autonome, elle est intacte. */}
          {/* 241 — en-tête réduit : connecté, ces liens vivent dans le menu et la barre du bas.
              La nav ne porte donc plus rien (elle n'affichait déjà rien hors connexion). */}
          <nav className={`${EN_MODE_INTEGRE || isLoggedIn ? 'hidden' : 'hidden md:flex'} items-center space-x-6 text-sm font-medium`}>
            {!EN_MODE_INTEGRE && isLoggedIn && navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={
                  (link as { isPremium?: boolean }).isPremium
                    ? "transition-colors hover:text-accent text-accent/70 flex items-center gap-1"
                    : "transition-colors hover:text-foreground/80 text-foreground/60"
                }
              >
                {(link as { isPremium?: boolean }).isPremium && <Crown className="h-3.5 w-3.5" />}
                {link.label}
              </Link>
            ))}
             {!EN_MODE_INTEGRE && isLoggedIn && authenticatedLinks.map((link) => (
              <Link key={link.href} href={link.href} className="transition-colors hover:text-foreground/80 text-foreground/60">
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
        {/* BUG #76 — Badges crédits + notifications visibles TOUS breakpoints
            (mobile + desktop). Avant : enfermés dans la div hidden md:flex donc
            absents sur smartphone, le client ne voyait pas les notifications. */}
        {!loading && isLoggedIn && (
          <div className="flex items-center gap-2 md:hidden">
            <CreditsBadge />
            <NotificationBadge nonLues={nonLues} />
          </div>
        )}

        <div className="hidden items-center space-x-2 md:flex">
            {/* 252 — plus d'icône Chat ici : l'onglet « Chat » de la barre du bas ouvre les conversations. */}
            <span data-entete-points="ordi" className="contents" />
            {/* 241 — EN-TÊTE RÉDUIT : retour + titre + 2 actions (messages + menu). Tout le reste
                (crédits, cloche, langue, Espace Partenaire, Console admin, Déconnexion) est rangé
                dans le MÊME menu, dans les deux modes — rien n'est retiré (règle F1). Avec les
                tiroirs (184), « Plus » joue ce rôle : /plus porte crédits, alertes, réglages
                (langue), espace partenaire, admin et déconnexion. */}
            {isLoggedIn && !avecPlus && <MenuIntegre />}
            {isLoggedIn && avecPlus && (
              <Link href="/plus" className="d218-rond relative" aria-label="Plus" data-testid="ouvrir-plus">
                <Icone218 nom="menu" />
                {nonLues > 0 && <PointNonLues />}
              </Link>
            )}

            {/* --- Hors connexion : langue + connexion + inscription (inchangé) --- */}
            {!loading && !isLoggedIn ? (
                <>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon">
                          <Languages className="h-5 w-5" />
                          <span className="sr-only">Changer de langue</span>
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setLanguage('fr')}>
                          Français
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setLanguage('en')}>
                          English
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setLanguage('de')}>
                          Deutsch
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <Button variant="ghost" asChild>
                        <Link href="/login">{t('nav_login') || "Connexion"}</Link>
                    </Button>
                    <Button asChild className="bg-accent text-white font-semibold">
                        <Link href="/signup">{t('nav_signup') || "Inscription"}</Link>
                    </Button>
                </>
            ) : null}
        </div>
        {/* F1 — CE SHEET EXISTAIT DEJA ET NE S'AFFICHAIT JAMAIS : `md:hidden`
            dans un header `hidden md:block`, il etait code mort. Il porte
            pourtant tout ce que les trois boutons libelles portent (liens,
            Espace Partenaire, Console admin, langue, Deconnexion). Il devient
            donc le menu tablette — EN MODE AUTONOME UNIQUEMENT : en mode
            integre `MenuIntegre` occupe deja ce role, et en afficher deux
            ferait exactement la seconde navigation qu'on veut eviter. */}
        <div className={`${EN_MODE_INTEGRE || isLoggedIn ? 'hidden' : 'flex xl:hidden'} items-center`}>
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon">
                <Menu className="h-5 w-5" />
                <span className="sr-only">Toggle Menu</span>
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="pr-0 pt-12 bg-background">
               <SheetHeader>
                  <SheetTitle className="sr-only">Mobile Menu</SheetTitle>
              </SheetHeader>
              {isLoggedIn && user?.displayName && (
                <div className="px-4 pb-4 mb-4 border-b border-border/20">
                  <p className="text-sm font-medium">{user.displayName}</p>
                  <p className="text-xs text-muted-foreground">{user.email}</p>
                </div>
              )}
              <nav className="flex flex-col space-y-4 text-lg">
                {isLoggedIn && [...navLinks, ...authenticatedLinks].map((link) => (
                  <Link key={link.href} href={link.href} className="px-4 py-2 rounded-md hover:bg-accent/10">
                    {link.label}
                  </Link>
                ))}
                {isLoggedIn && isPartner && (
                  <Link href="/partner/offers" className="px-4 py-2 rounded-md hover:bg-accent/10 text-accent flex items-center gap-2">
                    <Building className="h-5 w-5" />
                    {t('header_partner_space')}
                  </Link>
                )}
                {isLoggedIn && (
                  <AdminMenuLink variant="mobile" />
                )}
              </nav>

              {/* BUG #76 — Sélecteur de langue (FR/EN/DE) dans le menu mobile.
                  Avant : présent uniquement dans la nav desktop (hidden md:flex)
                  donc inaccessible sur smartphone. Pattern radio pills à plat,
                  cohérent avec l'UX globale du Sheet. */}
              <div className="mt-6 px-4">
                <div className="flex items-center gap-2 mb-2">
                  <Languages className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span className="text-xs uppercase tracking-wider text-muted-foreground font-light">
                    {t('settings_section_language')}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { code: 'fr', label: 'Français' },
                      { code: 'en', label: 'English' },
                      { code: 'de', label: 'Deutsch' },
                    ] as const
                  ).map((opt) => (
                    <Button
                      key={opt.code}
                      type="button"
                      variant={language === opt.code ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => setLanguage(opt.code)}
                      className={
                        language === opt.code
                          ? 'bg-accent text-white hover:bg-accent/90'
                          : 'border-border/30'
                      }
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="absolute bottom-8 left-4 right-4 flex flex-col space-y-2">
                 {!loading && isLoggedIn ? (
                     <Button variant="outline" onClick={handleLogout} className="w-full flex items-center gap-2">
                        <LogOut className="h-4 w-4" />
                        {t('nav_logout') || "Déconnexion"}
                     </Button>
                 ) : !loading ? (
                    <>
                        <Button variant="outline" asChild className="w-full">
                           <Link href="/login">{t('nav_login') || "Connexion"}</Link>
                        </Button>
                        <Button asChild className="w-full bg-accent text-white font-semibold">
                          <Link href="/signup">{t('nav_signup') || "Inscription"}</Link>
                        </Button>
                    </>
                 ) : null}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
    </>
  );
}
