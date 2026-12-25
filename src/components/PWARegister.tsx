"use client";

import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { SpordateurLogo } from '@/components/SpordateurLogo';
import { EcranSporDate } from '@/components/EcranSporDate';
import { EN_MODE_INTEGRE } from '@/lib/bridge/destination';
import { adresseSw, swDuSite, rechargerApresChangement } from '@/lib/pwa/controleurDuSite';
import { estDansCadre330 } from '@/lib/cadre330/cadre330';

/** 241 — UNE SEULE fenêtre d'installation : celle d'Afroboost. Sous afroboost.com/rencontre
 *  (mode intégré), Rencontre ne propose plus sa propre installation (« Installer Spordateur »
 *  faisait doublon avec celle de l'espace membre). L'événement natif reste capté (preventDefault)
 *  pour que le navigateur n'affiche pas non plus sa propre mini-barre d'installation.
 *  En accès direct (domaine propre de Rencontre), le bandeau est inchangé. */
const BANDEAU_INSTALLATION_ACTIF = !EN_MODE_INTEGRE;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let deferredPrompt: any = null;

/** Phase 9.5 c46 — localStorage key pour dismiss iOS banner (7-day cooldown). */
const IOS_BANNER_DISMISS_KEY = 'pwa-banner-dismissed-at';
const IOS_BANNER_DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

/** Phase 9.5 c49 — iOS detection robuste. iPadOS 13+ retourne "MacIntel" dans
 *  userAgent → fallback sur ontouchend + Mac platform check. Sans ça, les iPads
 *  modernes ne déclenchaient PAS le banner banner (cause #1 BUG 2 mobile). */
function detectIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  // iPadOS 13+ : "Macintosh" dans UA mais touch dispo
  const isTouch = 'ontouchend' in document;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const platform = (navigator as any).platform || '';
  const isMacUA = /Mac/.test(ua) || /Mac/.test(platform);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const noMsStream = !(window as any).MSStream;
  return isTouch && isMacUA && noMsStream;
}

/** 241 — vrai si le bandeau a été refusé il y a moins de IOS_BANNER_DISMISS_COOLDOWN_MS. */
function bandeauRefuseRecemment(): boolean {
  try {
    const v = window.localStorage.getItem(IOS_BANNER_DISMISS_KEY);
    const ms = v ? parseInt(v, 10) : 0;
    return !!ms && Date.now() - ms <= IOS_BANNER_DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

/** 241 — repli du bandeau, mémorisé pour la session (sessionStorage). */
const BANDEAU_REPLIE_KEY = 'pwa-bandeau-replie';

export default function PWARegister() {
  const { t } = useLanguage();
  const [bandeauReplie, setBandeauReplie] = useState(false);
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(BANDEAU_REPLIE_KEY) === '1') setBandeauReplie(true);
    } catch {
      // ignore
    }
  }, []);
  const replierBandeau = (replie: boolean) => {
    setBandeauReplie(replie);
    try {
      if (replie) window.sessionStorage.setItem(BANDEAU_REPLIE_KEY, '1');
      else window.sessionStorage.removeItem(BANDEAU_REPLIE_KEY);
    } catch {
      // ignore
    }
  };
  const [showInstall, setShowInstall] = useState(false);
  // FIX install natif — bannière texte iOS UNIQUEMENT (Safari ne supporte pas
  // beforeinstallprompt). Sur Android/Chrome, l'install natif passe par
  // `showInstall` (bouton → deferredPrompt.prompt()), plus de bannière ⋮.
  const [showIOSBanner, setShowIOSBanner] = useState(false);
  // FIX fallback Android — bannière "Menu ⋮ → Ajouter à l'écran d'accueil"
  // affichée UNIQUEMENT si beforeinstallprompt n'a pas fired après 5s (Chrome
  // ne le fire pas toujours : engagement score + cooldown). Sinon le bouton
  // natif (showInstall) prend le dessus.
  const [showAndroidFallback, setShowAndroidFallback] = useState(false);
  const [deviceType, setDeviceType] = useState<'ios' | 'android' | null>(null);
  const [hasNativePrompt, setHasNativePrompt] = useState(false);
  const [showSplash, setShowSplash] = useState(false);
  // Fix #204 — toast affiché 2s avant le reload auto quand le SW est mis à jour
  const [showUpdateToast, setShowUpdateToast] = useState(false);

  useEffect(() => {
    // Fix #204 — handles à nettoyer au unmount.
    let updateInterval: number | null = null;
    let controllerChangeHandler: (() => void) | null = null;
    // FIX fallback Android — timer 5s à nettoyer au unmount.
    let androidFallbackTimer: number | null = null;

    // 330 : jamais d'enregistrement ni de rechargement par le service worker depuis le cadre invisible de l'espace.
    if ('serviceWorker' in navigator && !estDansCadre330()) {
      // Fix #204 — cache-bust du body /sw.js à chaque déploiement. Le
      // navigateur ne ré-évalue le SW que si le BODY a changé ; sans query
      // string distincte les déploiements rapides (même hash byte-à-byte
      // possible) peuvent rater l'update. NEXT_PUBLIC_BUILD_ID est injecté
      // par next.config.ts à chaque build.
      const buildId = process.env.NEXT_PUBLIC_BUILD_ID || '';
      // 327 (P1) : en mode intégré, la MÊME adresse qu'Afroboost (sinon chaque passage espace <-> Rencontre
      // réinstallait un SW et rechargeait les deux pages tour à tour).
      const swUrl = adresseSw(EN_MODE_INTEGRE, buildId);
      // 327 (P1) : le contrôleur courant, pour savoir si un changement remplace NOTRE SW (vraie mise à jour).
      let ancienControleur327 = navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : '';

      navigator.serviceWorker
        .register(swUrl, EN_MODE_INTEGRE ? { updateViaCache: 'none' } : undefined)
        .then((reg) => {
          console.log('[PWA] Service Worker registered:', reg.scope, 'buildId=', buildId);

          // Fix #204 — si un SW est déjà en attente au moment du register
          // (page rouverte après update background), on l'active tout de suite.
          if (reg.waiting && navigator.serviceWorker.controller) {
            console.log('[PWA] SW déjà waiting au load → SKIP_WAITING');
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }

          // Fix #204 — détection d'une nouvelle version pendant que la page
          // est ouverte. updatefound fire dès que le navigateur download un
          // nouveau /sw.js différent. On attend que son state passe à
          // 'installed', puis on demande SKIP_WAITING pour activer la v+1
          // immédiatement. controllerchange (plus bas) rechargera la page.
          reg.addEventListener('updatefound', () => {
            const newWorker = reg.installing;
            if (!newWorker) return;
            console.log('[PWA] updatefound — new SW installing');
            newWorker.addEventListener('statechange', () => {
              console.log('[PWA] new SW statechange:', newWorker.state);
              if (
                newWorker.state === 'installed' &&
                navigator.serviceWorker.controller
              ) {
                // navigator.serviceWorker.controller existe → un ancien SW
                // contrôlait déjà la page → c'est bien un UPDATE (pas un
                // premier install). On force l'activation.
                console.log('[PWA] new SW installed → SKIP_WAITING');
                newWorker.postMessage({ type: 'SKIP_WAITING' });
              }
            });
          });

          // Fix #204 — check périodique pour détecter une nouvelle version
          // sans dépendre du navigateur (qui ne check que sur navigation ou
          // toutes les 24h). Toutes les 60s on demande au browser de re-fetch
          // /sw.js → s'il a changé, updatefound fire.
          updateInterval = window.setInterval(() => {
            reg.update().catch((e) => {
              console.log('[PWA] reg.update() failed (silent):', e);
            });
          }, 60_000);
        })
        .catch((err) => {
          console.log('[PWA] Service Worker registration failed:', err);
        });

      // Fix #204 — controllerchange fire quand un NOUVEAU SW prend le contrôle
      // de la page (suite à SKIP_WAITING + clients.claim côté SW). On affiche
      // un toast 2s puis on reload pour repartir sur un bundle JS cohérent
      // avec le nouveau SW (sinon mix vieux JS / nouveau cache = crash).
      // Anti-boucle : flag local hasReloaded pour ne reload qu'UNE fois par
      // chargement de page (sinon en théorie controllerchange pourrait refire
      // si plusieurs updates rapides).
      let hasReloaded = false;
      // Fix #204 v2 — protections combinées contre les boucles de reload :
      //  a) hasReloaded local : 1 seul reload par chargement de page.
      //  b) sessionStorage 'pwa-reloaded' : 1 seul reload par session
      //     navigateur. Si pour une raison X (SW mal activé, race condition)
      //     on relande controllerchange immédiatement après reload, on
      //     bloque définitivement jusqu'à fermeture de l'onglet.
      //  c) Visibility-aware : si l'utilisateur regarde une vidéo en
      //     background (document.hidden), on diffère le reload jusqu'au
      //     prochain focus pour ne pas interrompre la lecture.
      const scheduleReload = () => {
        if (hasReloaded) return;
        if (window.sessionStorage.getItem('pwa-reloaded') === '1') {
          console.log('[PWA] controllerchange ignoré — déjà reloadé cette session');
          return;
        }
        hasReloaded = true;
        window.sessionStorage.setItem('pwa-reloaded', '1');
        console.log('[PWA] controllerchange = SW update → reload in 2s');
        setShowUpdateToast(true);

        const doReload = () => {
          if (document.hidden) {
            // Onglet en arrière-plan : attendre le retour au foreground.
            // Évite de couper une vidéo / musique en lecture background.
            console.log('[PWA] doc hidden → reload différé jusqu\'au focus');
            const onVisible = () => {
              if (!document.hidden) {
                document.removeEventListener('visibilitychange', onVisible);
                window.location.reload();
              }
            };
            document.addEventListener('visibilitychange', onVisible);
            return;
          }
          window.location.reload();
        };

        window.setTimeout(doReload, 2000);
      };

      controllerChangeHandler = () => {
        // Edge case : au tout premier install (jamais eu de controller avant),
        // controllerchange fire aussi. On évite alors le reload — la page
        // tourne déjà avec le bundle JS qui matche le SW fresh. On se base sur
        // sessionStorage 'pwa-sw-seen' marqué au load si controller existait.
        // 327 (P1) : recharger SEULEMENT si l'ancien contrôleur était le SW du site (vraie mise à jour). Aucun
        // contrôleur (1re installation) ou SW d'Afroboost (mode intégré) : pas de rechargement.
        const avant = ancienControleur327;
        ancienControleur327 = navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : '';
        window.sessionStorage.setItem('pwa-sw-seen', '1');
        if (!rechargerApresChangement(avant, swDuSite(EN_MODE_INTEGRE))) {
          console.log('[PWA] controllerchange sans mise à jour du SW du site → no reload');
          return;
        }
        scheduleReload();
      };
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        controllerChangeHandler
      );

      // Marquer la session comme "SW déjà vu" si controller existe au load.
      if (navigator.serviceWorker.controller) {
        window.sessionStorage.setItem('pwa-sw-seen', '1');
      }
    }

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window.navigator as any).standalone === true;

    const isIOS = detectIOS();
    const isAndroid = /Android/.test(navigator.userAgent);
    const isMobile = isIOS || isAndroid;
    setDeviceType(isIOS ? 'ios' : isAndroid ? 'android' : null);

    // Force-show banner via query ?pwa-debug=1 (bypass cooldown + standalone check)
    const url = new URL(window.location.href);
    const forceDebug = url.searchParams.get('pwa-debug') === '1';

    console.log('[PWARegister c51]', {
      ua: navigator.userAgent.substring(0, 80),
      isIOS,
      isAndroid,
      isMobile,
      isStandalone,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      legacyStandalone: (window.navigator as any).standalone,
      displayMode: window.matchMedia('(display-mode: standalone)').matches,
      forceDebug,
    });

    // Phase 9.5 c46 — splash custom React arrondi pour non-iOS standalone.
    if (isStandalone && !isIOS) {
      setShowSplash(true);
      setTimeout(() => setShowSplash(false), 800);
    }

    // FIX install natif — Android/Chrome/Edge/Samsung supportent
    // beforeinstallprompt : on N'AFFICHE PLUS de bannière "instructions ⋮".
    // On attend l'event natif (handleBeforeInstall → showInstall, bouton →
    // prompt()). iOS Safari NE supporte PAS beforeinstallprompt → après 2.5s
    // sans event natif, on affiche la bannière texte iOS (icône partage →
    // « Sur l'écran d'accueil »), seule méthode d'install possible sur iOS.
    if (forceDebug || (isIOS && !isStandalone)) {
      try {
        const dismissedAt = window.localStorage.getItem(IOS_BANNER_DISMISS_KEY);
        const dismissedMs = dismissedAt ? parseInt(dismissedAt, 10) : 0;
        const cooldownExpired = !dismissedMs || Date.now() - dismissedMs > IOS_BANNER_DISMISS_COOLDOWN_MS;
        console.log('[PWARegister] iOS banner check', { dismissedMs, cooldownExpired });
        if (forceDebug || cooldownExpired) {
          setTimeout(() => setShowIOSBanner(true), 2500);
        }
      } catch {
        setTimeout(() => setShowIOSBanner(true), 2500);
      }
    }

    // FIX fallback Android — Chrome ne fire pas toujours beforeinstallprompt
    // (engagement score + cooldown). Si après 5s l'event n'a PAS fired
    // (deferredPrompt reste null) ET Android non-standalone → on affiche la
    // bannière fallback "Menu ⋮ → Ajouter à l'écran d'accueil" (texte seul,
    // aucun prompt natif dispo). Si l'event fire (avant OU après ce délai),
    // handleBeforeInstall masque ce fallback et affiche le bouton natif
    // (showInstall). deferredPrompt est module-level → sa valeur est lue à
    // jour dans le setTimeout (pas de stale closure).
    if (forceDebug || (isAndroid && !isStandalone)) {
      try {
        const dismissedAt = window.localStorage.getItem(IOS_BANNER_DISMISS_KEY);
        const dismissedMs = dismissedAt ? parseInt(dismissedAt, 10) : 0;
        const cooldownExpired = !dismissedMs || Date.now() - dismissedMs > IOS_BANNER_DISMISS_COOLDOWN_MS;
        console.log('[PWARegister] android fallback check', { dismissedMs, cooldownExpired });
        if (forceDebug || cooldownExpired) {
          androidFallbackTimer = window.setTimeout(() => {
            if (!deferredPrompt) setShowAndroidFallback(true);
          }, 5000);
        }
      } catch {
        androidFallbackTimer = window.setTimeout(() => {
          if (!deferredPrompt) setShowAndroidFallback(true);
        }, 5000);
      }
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      deferredPrompt = e;
      setHasNativePrompt(true);
      // FIX install natif — beforeinstallprompt supporté (Chrome Android, Edge,
      // Samsung, Chrome desktop) : on affiche la bannière "showInstall" avec
      // UNIQUEMENT le bouton « Installer » (aucune instruction ⋮). Le clic
      // appelle deferredPrompt.prompt() → modal d'installation native. Vaut
      // pour mobile ET desktop. iOS n'arrive jamais ici (event non supporté).
      // 241 — le refus est mémorisé : l'événement est capté (le bouton reste utilisable
      // depuis le tutoriel), mais le bandeau ne revient pas avant la fin du délai.
      if (bandeauRefuseRecemment()) {
        setShowIOSBanner(false);
        setShowAndroidFallback(false);
        return;
      }
      setShowInstall(true);
      // L'event natif rend la bannière texte iOS superflue (edge: navigateur
      // hybride se déclarant iOS) — on la masque.
      setShowIOSBanner(false);
      // L'event natif a fired (avant ou après le timer 5s) → on retire le
      // fallback ⋮ Android au profit du bouton « Installer » natif.
      setShowAndroidFallback(false);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    window.addEventListener('appinstalled', () => {
      setShowInstall(false);
      setShowIOSBanner(false);
      setShowAndroidFallback(false);
      setHasNativePrompt(false);
      deferredPrompt = null;
    });

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      // Fix #204 v2 — nettoyer le controllerchange listener + l'interval
      // d'update. Sans ça, en cas d'unmount/remount (HMR dev, route switch),
      // on accumule des handlers qui pourraient déclencher plusieurs reloads.
      if (controllerChangeHandler && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener(
          'controllerchange',
          controllerChangeHandler,
        );
      }
      if (updateInterval !== null) {
        window.clearInterval(updateInterval);
      }
      // FIX fallback Android — nettoyer le timer 5s si la page se démonte avant.
      if (androidFallbackTimer !== null) {
        window.clearTimeout(androidFallbackTimer);
      }
    };
  }, []);

  // Fix #208 BUG 2 — handleInstall robuste :
  //   1. Si `deferredPrompt` (beforeinstallprompt fired) → on lance la popup
  //      native via prompt() + on lit userChoice pour gérer accept/dismiss.
  //   2. Sinon (Safari iOS, ou Chrome Android sans event encore fired) → on
  //      bascule sur le tutoriel manuel (showManualTutorial state).
  const [showManualTutorial, setShowManualTutorial] = useState(false);

  const handleInstall = async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const result = await deferredPrompt.userChoice;
        if (result?.outcome === 'accepted') {
          setShowInstall(false);
          setShowIOSBanner(false);
          setHasNativePrompt(false);
          deferredPrompt = null;
          return;
        }
        // Dismissed : on enregistre le cooldown + on ferme la bannière.
        try {
          window.localStorage.setItem(IOS_BANNER_DISMISS_KEY, String(Date.now()));
        } catch {
          // ignore (private browsing)
        }
        setShowInstall(false);
        setShowIOSBanner(false);
        deferredPrompt = null;
        setHasNativePrompt(false);
        return;
      } catch (err) {
        // prompt() peut throw si déjà consommé → fallback tutoriel.
        console.log('[PWARegister] prompt() failed, fallback tutorial:', err);
      }
    }
    // Pas de prompt natif dispo → afficher tutoriel manuel inline.
    setShowManualTutorial(true);
  };

  // 241 — × / « Ne plus proposer » sur la variante native : jusqu'ici la croix ne mémorisait
  // rien et le bandeau revenait à la visite suivante. Même délai que les deux autres variantes.
  const handleNativeDismiss = () => {
    setShowInstall(false);
    try {
      window.localStorage.setItem(IOS_BANNER_DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore (private browsing)
    }
  };

  const handleIOSDismiss = () => {
    setShowIOSBanner(false);
    try {
      window.localStorage.setItem(IOS_BANNER_DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore (private browsing)
    }
  };

  // FIX fallback Android — dismiss du bouton « OK » : ferme + écrit le cooldown
  // (réutilise IOS_BANNER_DISMISS_KEY, axe cooldown commun aux bannières).
  const handleAndroidFallbackDismiss = () => {
    setShowAndroidFallback(false);
    try {
      window.localStorage.setItem(IOS_BANNER_DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore (private browsing)
    }
  };

  // Fix #204 — toast "Nouvelle version" affiché en priorité 2s avant reload.
  // Z-index 10000 > splash 9999 + banners 9998 pour passer par-dessus tout.
  // Coexiste avec le rendu : on le wrappe dans un Fragment avec le contenu
  // existant via showUpdateToast en condition AVANT les autres early-returns.
  // Cas rare où le toast apparaît pendant un banner install : le toast prend
  // visuellement le dessus (top du viewport) sans masquer le banner (bottom).
  const updateToast = showUpdateToast ? (
    <div
      key="pwa-update-toast"
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        top: 20,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 10000,
        background: 'rgba(0, 0, 0, 0.95)',
        backdropFilter: 'blur(12px)',
        color: 'white',
        borderRadius: 12,
        padding: '12px 20px',
        fontSize: 14,
        fontWeight: 500,
        boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
        border: '1px solid rgb(var(--accent-color-rgb) / 0.3)',
        maxWidth: '90vw',
      }}
    >
      {t('pwa_new_version_reloading')}
    </div>
  ) : null;

  // Fix #208 BUG 2 — overlay tutoriel manuel quand le prompt natif n'est
  // pas disponible (Safari iOS, ou Chrome Android sans event fired).
  // Affichage modal centré avec icône + instructions step-by-step + close.
  if (showManualTutorial) {
    return (
      <>
      {updateToast}
      <div
        role="dialog"
        aria-modal="true"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9999,
          background: 'rgba(0, 0, 0, 0.85)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 16,
        }}
        onClick={() => setShowManualTutorial(false)}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            background: '#0a0a0a',
            border: '1px solid rgb(var(--accent-color-rgb) / 0.3)',
            borderRadius: 20,
            padding: '24px 20px',
            maxWidth: 360,
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              backgroundColor: 'rgb(var(--accent-color-rgb) / 0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <SpordateurLogo className="h-9 w-9 text-accent" />
          </div>
          <p style={{ color: 'white', margin: 0, fontWeight: 700, fontSize: 18, textAlign: 'center' }}>
            {t('pwa_install_title')}
          </p>
          {deviceType === 'ios' ? (
            <p style={{ color: '#bbb', margin: 0, fontSize: 14, textAlign: 'center', lineHeight: 1.5 }}>
              {t('pwa_ios_install_step1')}{' '}
              <svg
                width="14"
                height="18"
                viewBox="0 0 14 18"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                style={{ display: 'inline-block', verticalAlign: 'middle' }}
                aria-label="share icon"
              >
                <path d="M7 1L4 4M7 1L10 4M7 1V11" stroke="var(--accent-color)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M2 8H1V16C1 16.5523 1.44772 17 2 17H12C12.5523 17 13 16.5523 13 16V8H12" stroke="var(--accent-color)" strokeWidth="1.5" strokeLinecap="round" />
              </svg>{' '}
              {t('pwa_ios_install_step2')}
            </p>
          ) : (
            <p style={{ color: '#bbb', margin: 0, fontSize: 14, textAlign: 'center', lineHeight: 1.5 }}>
              {t('pwa_android_install_step1')}{' '}
              <svg
                width="4"
                height="16"
                viewBox="0 0 4 16"
                fill="var(--accent-color)"
                xmlns="http://www.w3.org/2000/svg"
                style={{ display: 'inline-block', verticalAlign: 'middle' }}
                aria-label="menu icon"
              >
                <circle cx="2" cy="2" r="2" />
                <circle cx="2" cy="8" r="2" />
                <circle cx="2" cy="14" r="2" />
              </svg>{' '}
              {t('pwa_android_install_step2')}
            </p>
          )}
          <button
            onClick={() => setShowManualTutorial(false)}
            style={{
              background: 'var(--accent-color)',
              color: 'white',
              border: 'none',
              borderRadius: 12,
              padding: '10px 28px',
              fontWeight: 600,
              fontSize: 14,
              cursor: 'pointer',
              marginTop: 4,
            }}
          >
            {t('common_close')}
          </button>
        </div>
      </div>
      </>
    );
  }

  if (showSplash) {
    // 318 : le même écran que le voile du pont (EcranSporDate), avec le fondu de sortie habituel.
    return (
      <>
      {updateToast}
      <EcranSporDate fondu testid="pwa-splash" />
      </>
    );
  }

  // 241 — UN SEUL bandeau d'installation (nouveau design 218), quelle que soit la variante :
  //   natif   : beforeinstallprompt a eu lieu → bouton « Installer » (deferredPrompt.prompt()) ;
  //   ios     : Safari iOS → consigne « Partager → Sur l'écran d'accueil » ;
  //   android : pas d'événement natif après 5 s → consigne « menu ⋮ ».
  // Les trois anciennes variantes avaient chacune leur propre carte : elles ne s'affichent plus
  // jamais ensemble, et partagent la même mise en page, le même repli et le même refus.
  // Repli : le bandeau se réduit à une pastille (mémorisé pour la session).
  // Refus : « Ne plus proposer » / × écrit le délai commun (IOS_BANNER_DISMISS_KEY, 7 jours).
  const variante: 'natif' | 'ios' | 'android' | null = !BANDEAU_INSTALLATION_ACTIF
    ? null
    : showInstall
    ? 'natif'
    : showIOSBanner
      ? 'ios'
      : showAndroidFallback
        ? 'android'
        : null;

  if (variante) {
    const fermer =
      variante === 'natif'
        ? handleNativeDismiss
        : variante === 'ios'
          ? handleIOSDismiss
          : handleAndroidFallbackDismiss;
    const position: CSSProperties = {
      position: 'fixed',
      // au-dessus de la barre du bas commune (--d218-barre-h), jamais dessous
      bottom: 'calc(var(--d218-barre-h, 84px) + 8px)',
      zIndex: 9998,
    };
    if (bandeauReplie) {
      return (
        <>
        {updateToast}
        <button
          type="button"
          onClick={() => replierBandeau(false)}
          aria-label={t('d218_pwa_deplier')}
          title={t('d218_pwa_deplier')}
          data-testid="pwa-bandeau-replie"
          className="d218 d218-pilule-2"
          style={{ ...position, right: 16, background: 'var(--sv-carte)', minHeight: 44, padding: '0 16px', borderRadius: 999 }}
        >
          <SpordateurLogo className="h-5 w-5" />
          <span style={{ fontSize: 14 }}>{t('pwa_install_button')}</span>
        </button>
        </>
      );
    }
    return (
      <>
      {updateToast}
      <div
        role="region"
        aria-label={t('pwa_install_title')}
        data-testid="pwa-bandeau"
        data-variante={variante}
        className="d218"
        style={{
          ...position,
          left: 16,
          right: 16,
          maxWidth: 520,
          marginInline: 'auto',
          background: 'var(--sv-carte)',
          border: '1px solid var(--sv-filet-fort)',
          borderRadius: 20,
          padding: '14px 14px 14px 16px',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: 40,
            height: 40,
            borderRadius: 12,
            border: '1px solid var(--sv-filet)',
            display: 'inline-grid',
            placeItems: 'center',
            flexShrink: 0,
            color: 'var(--sv-papier)',
          }}
        >
          <SpordateurLogo className="h-6 w-6" />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ color: 'var(--sv-papier)', margin: 0, fontWeight: 500, fontSize: 15 }}>
            {t('pwa_install_title')}
          </p>
          <p style={{ color: 'var(--sv-gris)', margin: '4px 0 0', fontSize: 13, display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
            {variante === 'natif' && <span>{t('pwa_install_subtitle')}</span>}
            {variante === 'ios' && (
              <>
                <span>{t('pwa_ios_install_step1')}</span>
                <svg width="14" height="18" viewBox="0 0 14 18" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                  <path d="M7 1L4 4M7 1L10 4M7 1V11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M2 8H1V16C1 16.5523 1.44772 17 2 17H12C12.5523 17 13 16.5523 13 16V8H12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
                <span>{t('pwa_ios_install_step2')}</span>
              </>
            )}
            {variante === 'android' && (
              <>
                <span>{t('pwa_android_install_step1')}</span>
                <svg width="4" height="16" viewBox="0 0 4 16" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                  <circle cx="2" cy="2" r="2" />
                  <circle cx="2" cy="8" r="2" />
                  <circle cx="2" cy="14" r="2" />
                </svg>
                <span>{t('pwa_android_install_step2')}</span>
              </>
            )}
          </p>
          <button
            type="button"
            onClick={fermer}
            data-testid="pwa-bandeau-refuser"
            className="d218-lien"
            style={{ background: 'none', border: 0, padding: 0, marginTop: 6, fontSize: 12, cursor: 'pointer' }}
          >
            {t('d218_pwa_refuser')}
          </button>
        </div>
        {variante === 'natif' && (
          <button type="button" onClick={handleInstall} className="d218-pilule" style={{ minHeight: 40, padding: '0 16px', fontSize: 14 }}>
            {t('pwa_install_button')}
          </button>
        )}
        <button
          type="button"
          onClick={() => replierBandeau(true)}
          aria-label={t('d218_pwa_replier')}
          title={t('d218_pwa_replier')}
          data-testid="pwa-bandeau-replier"
          className="d218-rond"
          style={{ flexShrink: 0, color: 'var(--sv-gris)' }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </div>
      </>
    );
  }

  // Fix #204 — si seul le toast d'update est actif (cas normal), on le rend
  // sans autre bannière.
  if (updateToast) {
    return updateToast;
  }

  return null;
}
