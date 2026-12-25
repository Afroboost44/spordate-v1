"use client";

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Card, CardContent } from "@/components/ui/card";
import { Loader2, ChevronLeft, ChevronRight, Play, Video, Volume2, VolumeX, Info, Maximize2, X } from "lucide-react";
import AdaptiveFullscreenVideo from '@/components/media/AdaptiveFullscreenVideo';
import Link from "next/link";
import { useRouter } from "next/navigation";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { collection, query, where, getDocs, orderBy, limit, Timestamp } from "firebase/firestore";
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import BackButton from '@/components/BackButton';
import { CheckCircle } from 'lucide-react';
import { getMediaItems } from '@/lib/activities/media';
import { PHOTOS_DEFAUT_335, CREDIT_DEFAUT_335 } from '@/lib/duo259/media335';
import { getVideoThumbnailChain, getVideoEmbedUrl } from '@/lib/activities/mediaParser';
import type { MediaItem, Session } from '@/types/firestore';
import { getBookingPriceCHF } from '@/lib/booking/price';
import { ReserveButtonListing } from '@/components/activities/ReserveButtonListing';
// BUG #49 v4 — embla carousel remplacé par CSS scroll-snap natif (cf. plus bas).
import { ShareButton } from '@/components/activities/ShareButton';
import { formatScheduledLabel } from '@/lib/activities/scheduled';
import { formatImageCounter } from '@/lib/activities/imageCounter';
import { isStorageVideoUrl } from '@/lib/media/driveMigration';
import { MenuPoints } from '@/components/design218/MenuPoints';
import { Icone218 } from '@/components/design218/Icone218';
import { ACTIONS_POINTS } from '@/lib/design218/navigation';
import { entreeParEspace } from '@/lib/duo259/entree326';
import ActivitesCoach326 from '@/components/duo259/ActivitesCoach326';

interface ActivityCard {
  activityId: string;
  title: string;
  name?: string;
  description: string;
  sport: string;
  price: number;
  duration: number;
  schedule: string;
  imageUrl?: string;
  images?: string[];
  /** Phase 9.5 c5 — rich media items pour rendu unifié image+video card listing. */
  mediaUrls?: import('@/types/firestore').MediaItem[];
  city: string;
  partnerName: string;
  partnerId: string;
  /** Phase 9.5 c11 — Prochaine séance planifiée (countdown auto si défini). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  scheduledAt?: any;
}

// 339 — plus AUCUNE activité inventée (l'ancien « Afroboost — Cours collectif », 25 CHF, Genève, image picsum) :
// sans Firestore, vide ou en erreur, la liste est VIDE et un message court le dit. Jamais une donnée fictive à un membre.
const AUCUNE_ACTIVITE: ActivityCard[] = [];

/** 339 — photo locale (Lucas Vuitel, servie par SporDate) d'une activité sans média, stable pour une activité donnée.
 *  Remplace les images aléatoires d'Internet (picsum). */
function photoLocale339(cle: string): string {
  let h = 0;
  for (const ch of String(cle || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `${process.env.NEXT_PUBLIC_BASE_PATH || ''}${PHOTOS_DEFAUT_335[h % PHOTOS_DEFAUT_335.length]}`;
}

/**
 * Phase 9.5 c6 — Video iframe autoplay+loop+mute toggle + IntersectionObserver perf.
 *
 * Behavior :
 *  - Mount iframe seulement quand visible viewport (threshold 0.5)
 *  - Pause via postMessage quand sort viewport (économie ressource)
 *  - Volume toggle button top-right corner (Volume2/VolumeX) avec stopPropagation
 *  - Card click → /activities/[id] reste functional (iframe pointer-events: none)
 */
/**
 * Phase 9.5 c10.A — fallback thumbnail chain pour vidéos non-embeddable
 * (Drive ou YouTube avec embed restreint). Chain hq→mq→default + placeholder
 * Video icon si toute la chain 404 (vidéos supprimées/privées).
 *
 * Pas de raw href text affiché (cosmetic regression c4 corrigée).
 */
function CardVideoFallbackThumb({ item }: { item: MediaItem }) {
  const chain = getVideoThumbnailChain(item);
  const [idx, setIdx] = useState(0);
  const exhausted = idx >= chain.length;

  return (
    <div className="absolute inset-0 w-full h-full bg-zinc-900 flex items-center justify-center">
      {!exhausted ? (
        <img
          src={chain[idx]}
          alt=""
          className="w-full h-full object-cover"
          onError={() => setIdx((i) => i + 1)}
        />
      ) : (
        <Video className="h-12 w-12 text-white/30" aria-hidden="true" />
      )}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="bg-black/50 rounded-full p-3 backdrop-blur-sm">
          <Play className="h-7 w-7 text-white fill-white" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}

function CardVideoEmbed({ item }: { item: MediaItem }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [muted, setMuted] = useState(true);

  // IntersectionObserver : mount iframe only when visible
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setIsVisible(true);
          } else {
            // Pause via postMessage YouTube/Vimeo API quand sort viewport
            const iframe = iframeRef.current;
            if (iframe?.contentWindow) {
              if (item.provider === 'youtube') {
                iframe.contentWindow.postMessage(
                  '{"event":"command","func":"pauseVideo","args":""}',
                  '*',
                );
              } else if (item.provider === 'vimeo') {
                iframe.contentWindow.postMessage(
                  JSON.stringify({ method: 'pause' }),
                  '*',
                );
              }
            }
          }
        });
      },
      { threshold: 0.5 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [item.provider]);

  const embedUrl = getVideoEmbedUrl(item, { autoplay: true, muted: true, loop: true });
  // BUG #26 bis + #28 — Drive force fallback thumbnail : l'embed iframe
  // /preview est CSP-blocked (frame-ancestors) → iframe en chrome-error://
  // chromewebdata/ qui intercepte touch events embla → swipe mobile bloqué.
  // CardVideoFallbackThumb rend la thumbnail (drive.google.com/thumbnail).
  // L'autre non-embeddable (provider unknown) garde le même fallback.
  if (!embedUrl || item.provider === 'drive') {
    return <CardVideoFallbackThumb item={item} />;
  }

  const handleToggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const iframe = iframeRef.current;
    if (!iframe?.contentWindow) {
      setMuted((m) => !m);
      return;
    }
    const newMuted = !muted;
    if (item.provider === 'youtube') {
      const cmd = newMuted ? 'mute' : 'unMute';
      iframe.contentWindow.postMessage(
        `{"event":"command","func":"${cmd}","args":""}`,
        '*',
      );
    } else if (item.provider === 'vimeo') {
      iframe.contentWindow.postMessage(
        JSON.stringify({ method: 'setMuted', value: newMuted }),
        '*',
      );
    }
    setMuted(newMuted);
  };

  return (
    <div ref={containerRef} className="absolute inset-0 w-full h-full bg-zinc-900">
      {isVisible && (
        <iframe
          ref={iframeRef}
          src={embedUrl}
          title=""
          frameBorder={0}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          className="w-full h-full pointer-events-none"
          loading="lazy"
        />
      )}
      {/* Volume toggle — z-10 + stopPropagation pour ne pas naviguer card click */}
      <button
        type="button"
        onClick={handleToggleMute}
        className="absolute top-2 right-2 z-10 p-1.5 rounded-full bg-black/60 backdrop-blur-sm text-white hover:bg-black/80 transition-colors"
        aria-label={muted ? 'Activer le son' : 'Couper le son'}
      >
        {muted ? (
          <VolumeX className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Volume2 className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

/**
 * BUG #220 — composant <video> fullscreen ratio-aware (9:16 portrait remplit
 * l'écran, 16:9 landscape avec orientation lock) extrait vers
 * `@/components/media/AdaptiveFullscreenVideo` pour partage avec la page
 * Activité détail (où la même UX est requise).
 */

/**
 * BUG #52 v3 — Lightbox plein écran SWIPABLE (Browser Fullscreen API + scroll-snap).
 *
 * Affiche TOUS les items du carousel en horizontal scroll-snap → l'user peut
 * swiper droite/gauche en plein écran sans devoir fermer + ré-ouvrir.
 *
 * - mount : requestFullscreen() + scroll instant vers initialIndex.
 * - landscape lock si vidéo (UX YouTube/TikTok).
 * - Escape OU tap croix → ferme.
 */
function FullscreenLightbox({
  items,
  initialIndex,
  onClose,
}: {
  items: MediaItem[];
  initialIndex: number;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);

  useEffect(() => {
    const el = containerRef.current;
    // Bug fix Bassi 27/05 — Sur MOBILE, on NE FAIT PAS requestFullscreen()
    // car Chrome Android entre dans son "fullscreen vidéo" qui FORCE la
    // rotation en landscape, même pour une vidéo 9:16 (TikTok-style).
    // Résultat : la vidéo 9:16 verticale est rendue dans un viewport
    // landscape → toute petite au centre avec énormes bandes noires.
    // Le containerRef fixed inset-0 z-100 suffit pour overlay plein écran
    // sans demander l'API fullscreen natif au browser. Sur desktop, on
    // garde requestFullscreen() pour UX YouTube-like.
    const isMobileViewport = typeof window !== 'undefined'
      && window.matchMedia('(max-width: 768px)').matches;
    if (!isMobileViewport && el && el.requestFullscreen) {
      el.requestFullscreen().catch(() => undefined);
    }
    // Scroll instant vers l'item initial (sans animation) APRÈS mount.
    requestAnimationFrame(() => {
      const sc = scrollRef.current;
      if (sc) {
        sc.scrollTo({ left: initialIndex * sc.clientWidth, behavior: 'instant' as ScrollBehavior });
      }
    });
    // Landscape lock si l'item courant est vidéo. Reset à chaque scroll.
    // UX mobile Instagram/TikTok : sur ≤768px on NE force PAS landscape ici
    // car le ratio réel de la vidéo n'est pas encore connu — c'est le
    // composant <FullscreenVideo> qui lock/unlock après detection du ratio
    // (9:16 → fullscreen natif, 16:9 → landscape lock + fallback hint iOS).
    // Sur desktop, on garde le lock historique (UX YouTube fullscreen).
    // (isMobileViewport déjà calculé plus haut pour le skip requestFullscreen.)
    const lockOrientationForCurrent = (idx: number) => {
      if (isMobileViewport) return;
      const it = items[idx];
      if (!it) return;
      if (it.type === 'video' && screen.orientation && 'lock' in screen.orientation) {
        // @ts-expect-error — lock() existe Android Chrome
        screen.orientation.lock('landscape').catch(() => undefined);
      } else if (screen.orientation && 'unlock' in screen.orientation) {
        try { screen.orientation.unlock(); } catch { /* silent */ }
      }
    };
    lockOrientationForCurrent(initialIndex);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const onFsChange = () => {
      if (!document.fullscreenElement) onClose();
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFsChange);
      if (screen.orientation && 'unlock' in screen.orientation) {
        try { screen.orientation.unlock(); } catch { /* silent */ }
      }
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => undefined);
      }
    };
  }, [onClose, items, initialIndex]);

  // Sync currentIndex depuis scrollLeft uniquement (PAS de relock orientation
  // par slide — sinon swipe video→image fait tourner l'écran de force et
  // l'expérience est désagréable). L'orientation est fixée UNE seule fois
  // au mount selon l'item initial, l'user peut tourner le tel manuellement.
  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el || el.clientWidth === 0) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    if (idx === currentIndex) return;
    setCurrentIndex(idx);
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-[100] bg-black overflow-hidden"
      role="dialog"
      aria-label={t('activities_fullscreen_preview_aria')}
    >
      {/* X fermer déplacé top-LEFT pour ne pas cacher le bouton volume du
          CardVideoEmbed (qui est top-right). */}
      <button
        type="button"
        onClick={onClose}
        className="absolute top-4 left-4 z-20 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors backdrop-blur-sm"
        aria-label="Fermer"
      >
        <X className="h-6 w-6" />
      </button>
      {/* Counter X/N en haut */}
      {items.length > 1 && (
        <div className="absolute top-6 left-1/2 -translate-x-1/2 z-20 bg-white/10 backdrop-blur-sm text-white text-sm px-3 py-1 rounded-full pointer-events-none">
          {currentIndex + 1} / {items.length}
        </div>
      )}
      {/* Scroll-snap horizontal — un slide = un viewport */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="w-full h-full flex overflow-x-auto overflow-y-hidden snap-x snap-mandatory"
        style={{
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        {items.map((item, i) => (
          <div
            key={i}
            className="w-full h-full flex-shrink-0 snap-center flex items-center justify-center"
            style={{ scrollSnapStop: 'always' }}
          >
            {item.type === 'video' ? (
              // BUG #60 — Idem CardMediaSlide : upload partner sans extension
              // dans le path → fallback iframe inutile. <video> direct si upload.
              // BUG #220 — FullscreenVideo détecte le ratio (16:9 vs 9:16 vs
              // 1:1) via onLoadedMetadata et applique object-contain (jamais
              // cover) + son activé par défaut (pas de muted hardcodé).
              item.source === 'upload' || isStorageVideoUrl(item.url) ? (
                <AdaptiveFullscreenVideo src={item.url} autoPlay={i === currentIndex} onClose={onClose} />
              ) : (
                <div className="w-full h-full relative">
                  <CardVideoEmbed item={item} />
                </div>
              )
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.url}
                alt=""
                draggable={false}
                className="w-full h-full object-cover pointer-events-none select-none"
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Phase 9.5 c5 + c6 — render media item card preview (image OR video autoplay loop muted toggle) */
function CardMediaSlide({ item, fallbackSeed }: { item: MediaItem; fallbackSeed: string }) {
  if (item.type === 'video') {
    // Fix #207 — Cover custom (frame choisie via VideoThumbnailPicker). Si le
    // partner a défini une miniature pour cette vidéo, on l'affiche en IMAGE
    // statique (persistante) au lieu de l'autoplay. Honore le choix explicite
    // partout (listing, /partner/offers, chat). Les vidéos SANS cover gardent
    // le comportement actuel (autoplay preview) → zéro régression.
    if (item.thumbnailUrl) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={item.thumbnailUrl}
          alt=""
          draggable={false}
          className="absolute inset-0 w-full h-full object-cover bg-zinc-950 pointer-events-none select-none"
        />
      );
    }
    // BUG #30 étape 3 — Vidéo migrée Drive→Storage : HTML5 <video> natif sans
    // controls (preview muted loop comme YouTube/Vimeo CardVideoEmbed) pour
    // garder le pattern "hover preview" sur les cards LISTE.
    //
    // BUG #60 — Régression "play icon sans preview" sur card listing après
    // upload partner. Avant : on s'appuyait uniquement sur isStorageVideoUrl
    // (extension `.mp4`/.webm/.mov dans le path). Si le fichier original n'a
    // pas d'extension (ou qu'elle disparaît au slugify), `<video>` n'était
    // jamais rendu et on fallback sur CardVideoFallbackThumb (icône play seule).
    // Fix : tout MediaItem `source==='upload'` ou URL Storage → <video> HTML5
    // direct. Le navigateur sniffe le content-type retourné par Storage.
    if (item.source === 'upload' || isStorageVideoUrl(item.url)) {
      return (
        <video
          src={item.url}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          className="absolute inset-0 w-full h-full object-cover bg-zinc-950 pointer-events-none"
        />
      );
    }
    return <CardVideoEmbed item={item} />;
  }
  // type='image' OR fallback
  // BUG #49 fix — pointer-events-none + draggable=false : sans ça, l'<img>
  // capture le touch sur mobile (browser image-drag/save gesture) et BLOQUE
  // la détection swipe embla. Cohérent avec <video pointer-events-none>.
  return (
    <img
      src={item.url || photoLocale339(fallbackSeed)}
      alt=""
      draggable={false}
      className="absolute inset-0 w-full h-full object-cover transition-opacity duration-300 pointer-events-none select-none"
    />
  );
}

function ActivityCardComponent({
  activity,
  existingBookingId,
  nextSessionId,
  nextSession,
}: {
  activity: ActivityCard;
  /** Phase 9.5 c16 BUG F — bookingId du user pour cette activity (si réservée < 24h). */
  existingBookingId?: string;
  /** Phase 9.5 c30 BUG GG — sessionId de la prochaine séance future, forward au
   *  ReserveButtonListing pour route vers /sessions/{id} au lieu de /activities/{id}. */
  nextSessionId?: string;
  /** Fix B post-B2 — Session de référence (next future). Permet d'afficher
   *  le prix EFFECTIVEMENT chargé (computePricingTier sur pricingTiers de la
   *  session, donc respecte les overrides per-session du partner via B2)
   *  au lieu d'Activity.price (vitrine) qui peut diverger. */
  nextSession?: Session;
}) {
  const router = useRouter();
  // BUG #23 — mini-carousel via shadcn Carousel (embla). setApi pour sync dots +
  // arrows custom. Embla gère le swipe touch natif sans handler manuel + il
  // distingue tap (=click bubble → Link nav) vs drag (=scroll, pas de click).
  // BUG #49 v4 — abandon de embla pour CSS scroll-snap natif. Embla refusait
  // de capturer les touch events sur Samsung Chrome mobile (PC OK). CSS scroll-snap
  // est universel mobile, zéro JS pour le swipe (navigateur natif).
  const { t } = useLanguage();
  const carouselScrollRef = useRef<HTMLDivElement>(null);
  const [currentSlide, setCurrentSlide] = useState(0);
  // BUG #52 — fullscreen lightbox état : null = fermé, sinon le MediaItem affiché.
  // BUG #52 v3 — fullscreen ouvre maintenant un carousel swipable. État = index
  // de l'item à afficher au départ (ou null = fermé). Le user peut swiper entre
  // les items DANS le plein écran (cohérent UX Facebook/Instagram).
  const [fullscreenStartIndex, setFullscreenStartIndex] = useState<number | null>(null);
  const detailHref = `/activities/${activity.activityId}`;

  // Sync currentSlide depuis scrollLeft natif (debounce via rAF pour perf).
  const handleCarouselScroll = () => {
    const el = carouselScrollRef.current;
    if (!el) return;
    const slideWidth = el.clientWidth;
    if (slideWidth === 0) return;
    const idx = Math.round(el.scrollLeft / slideWidth);
    setCurrentSlide(idx);
  };

  // Programmatic scroll vers slide N (utilisé par arrows + dots).
  const scrollToSlide = (i: number) => {
    const el = carouselScrollRef.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };
  // Phase 9.5 c5 — unified media items via getMediaItems (rich type — image+video).
  // 339 — zéro média : photo locale Lucas Vuitel (avec son crédit), jamais une image d'Internet.
  const mediaItems = getMediaItems({
    mediaUrls: activity.mediaUrls,
    images: activity.images,
  });
  const items: MediaItem[] = mediaItems.length > 0
    ? mediaItems
    : [{
        url: activity.imageUrl || photoLocale339(activity.activityId),
        type: 'image',
        source: 'url',
      }];
  const hasMultiple = items.length > 1;
  const photoDefaut339 = mediaItems.length === 0 && !activity.imageUrl;

  // CSS scroll-snap : currentSlide synchronisé via onScroll (cf. handleCarouselScroll).

  return (
    <Card
      // BUG #20 — id pour hash scroll auto depuis /activities#activity-{id}
      // (modal "Où pratiquer ?" redirige ici, browser scroll-into-view natif).
      id={`activity-${activity.activityId}`}
      // 218 — carte du nouveau design (maquette re-2) : filet, coins 20 px, aucune ombre rose.
      // Une activité déjà réservée garde un filet plus marqué.
      className={`d218-carte overflow-hidden scroll-mt-24 ${
        existingBookingId ? '!border-[color:var(--sv-filet-fort)]' : ''
      }`}
    >
      {/* BUG #49 v3 — l'image n'est PLUS le déclencheur de navigation : conflit
          insoluble onClick vs embla swipe sur mobile. La navigation se fait via :
          (1) le titre cliquable plus bas (Link), (2) le badge "Voir détail"
          overlay bottom-left de l'image (Link aussi, stopPropagation). Le wrapper
          du carousel est juste un div neutre → embla capture sans entrave. */}
      <div className="block">
        <div
          className="relative h-56 w-full group"
          style={{ touchAction: 'pan-y pinch-zoom', background: 'var(--sv-encre)' }}
        >
          <BackButton fallbackUrl="/" />
          {/* BUG #23 — shadcn Carousel (embla) : swipe touch natif mobile + drag
              desktop. Embla distingue tap (click bubble vers Link parent → nav
              vers /activities/[id], fix #21) vs drag (scroll horizontal, no
              click) → préserve les deux comportements naturellement.
              BUG #49 fix mobile swipe — touchAction: 'pan-y pinch-zoom' +
              dragThreshold abaissé à 5 (default 10). pan-y solo bloquait
              embla de capturer un swipe pas parfaitement horizontal au début,
              forçant l'user à essayer plusieurs fois. Avec pinch-zoom permis
              ET threshold bas, embla intercepte plus vite et plus permissif. */}
          {/* BUG #49 v4 — CSS scroll-snap natif au lieu d'embla. Marche sur
              100% des mobiles (Samsung Chrome, iOS Safari, etc.) sans JS pour
              le swipe. overflow-x-auto + snap-x mandatory = scroll horizontal
              snappable. Hide scrollbar via inline styles cross-browser. */}
          <div
            ref={carouselScrollRef}
            onScroll={handleCarouselScroll}
            className="absolute inset-0 flex overflow-x-auto overflow-y-hidden snap-x snap-mandatory"
            style={{
              scrollbarWidth: 'none',
              msOverflowStyle: 'none',
              WebkitOverflowScrolling: 'touch',
            }}
          >
            <style>{`.spordateur-carousel-scroll::-webkit-scrollbar { display: none; }`}</style>
            {items.map((item, i) => (
              <div
                key={i}
                className="relative h-full flex-shrink-0 basis-full snap-center spordateur-carousel-scroll"
                style={{ scrollSnapStop: 'always' }}
              >
                <CardMediaSlide item={item} fallbackSeed={activity.sport} />
              </div>
            ))}
          </div>
          <div className="absolute inset-0 bg-black/40 pointer-events-none" />
          {photoDefaut339 && <span className="d335-credit pointer-events-none" data-testid="r339-credit">{CREDIT_DEFAUT_335}</span>}
          <div className="absolute top-3 left-3 bg-black/60 backdrop-blur-sm text-white text-xs px-3 py-1 rounded-full">
            {activity.duration || 60} min
          </div>
          {/* BUG #49 v3 — "Voir détail" en bas-gauche (Link → navigation). */}
          <Link
            href={detailHref}
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-2 left-2 z-10 flex items-center gap-1 bg-black/60 backdrop-blur-sm text-white text-[11px] font-medium px-2 py-0.5 rounded-full select-none hover:bg-black/80 transition-colors"
          >
            <Info className="h-3 w-3 opacity-80" />
            <span>{t('activities_see_detail')}</span>
          </Link>
          {/* BUG #52 v2 / Fix Bassi — bouton "Plein écran" déplacé en bas-droite
              de l'image (au-dessus du counter "X/Y" et des dots qui sont en
              bottom-2). Plus aucun chevauchement possible avec le badge
              "Déjà réservée" qui reste seul en top-right. bottom-12 = 3rem du
              bas pour rester au-dessus du bandeau "Voir détail" (bottom-2)
              et du counter (bottom-2 right-2). */}
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); e.preventDefault(); setFullscreenStartIndex(currentSlide); }}
            className="absolute bottom-12 right-3 z-10 inline-flex items-center justify-center h-7 w-7 p-0 bg-black/60 backdrop-blur-sm text-white rounded-full hover:bg-black/80 transition-colors"
            aria-label={t('activities_display_fullscreen_aria')}
            title={t('activities_fullscreen')}
          >
            <Maximize2 className="h-4 w-4" />
          </button>
          {/* Phase 9.5 c16 BUG F — badge "Déjà réservée" si user a un booking actif */}
          {existingBookingId && (
            <div className="absolute top-3 right-3 inline-flex items-center gap-1.5 bg-[color:var(--sv-papier)] text-[color:var(--sv-encre)] text-xs px-3 py-1 rounded-full font-medium">
              <CheckCircle className="h-3.5 w-3.5" />
              Déjà réservée
            </div>
          )}
          {hasMultiple && (
            <>
              {/* BUG #29 — Counter "X/Y" bottom-right pour rendre explicite
                  qu'il y a plusieurs images à swiper (avant : seul indice =
                  petits dots discrets, l'user pensait devoir double-cliquer).
                  Position bottom-right pour éviter conflit avec badge
                  "Déjà réservée" (top-right) + dots (bottom-center).
                  Pointer-events-none (info pure, pas clickable). */}
              <div className="absolute bottom-2 right-2 bg-black/60 backdrop-blur-sm text-white text-[11px] font-medium px-2 py-0.5 rounded-full z-10 pointer-events-none select-none flex items-center gap-1">
                <ChevronLeft className="h-3 w-3 opacity-60" />
                <span>{formatImageCounter(currentSlide, items.length)}</span>
                <ChevronRight className="h-3 w-3 opacity-60" />
              </div>
              {/* Arrows custom (vs CarouselPrevious/Next) pour préserver style
                  opacity-0 group-hover existant + position. stopPropagation
                  empêche le click du Link parent (fix #21). */}
              <button
                onClick={(e) => { e.stopPropagation(); e.preventDefault(); scrollToSlide(Math.max(0, currentSlide - 1)); }}
                className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/70 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity z-10"
                aria-label={t('activities_previous_image_aria')}
                type="button"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); e.preventDefault(); scrollToSlide(Math.min(items.length - 1, currentSlide + 1)); }}
                className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/70 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity z-10"
                aria-label="Image suivante"
                type="button"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              {/* BUG #29 — dots un peu plus visibles : w-2 (était w-1.5),
                  inactif opacity 70 (était 50). Touch target restant fin. */}
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1.5 z-10">
                {items.map((_, i) => (
                  <button
                    key={i}
                    onClick={(e) => { e.stopPropagation(); e.preventDefault(); scrollToSlide(i); }}
                    aria-label={`Aller à l'image ${i + 1}`}
                    type="button"
                    className={`w-2 h-2 rounded-full transition-all shadow-sm ${i === currentSlide ? 'bg-white w-5' : 'bg-white/70 hover:bg-white/90'}`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      <CardContent className="p-5">
        {/* Titre cliquable aussi vers /activities/[id] (BUG #21, séparé du Link
            wrapping media pour éviter nested-link avec Reserve bouton ci-dessous). */}
        <Link
          href={`/activities/${activity.activityId}`}
          className="inline-block hover:opacity-90 transition"
        >
          <h3 className="text-[17px] font-semibold mb-1">{activity.title}</h3>
        </Link>
        {activity.description && (
          <p className="d218-petit mb-2 line-clamp-2">{activity.description}</p>
        )}
        {/* Phase 9.5 c33 BUG#1 — affichage simplifié : uniquement scheduledAt (le champ
            schedule texte libre est obsolète, retiré du formulaire partner). Backward-
            compat : si Activity legacy a schedule mais pas scheduledAt, on affiche
            "Date à venir" plutôt que le texte schedule non structuré. */}
        <p className="d218-petit mb-4">
          {activity.scheduledAt
            ? `Prochaine séance : ${formatScheduledLabel(activity)}`
            : 'Date à venir'}
        </p>
        <div className="flex justify-between items-center mb-4">
          {/* Fix B post-B2 — Prix effectif via getBookingPriceCHF (Fix A) :
              priorité session.pricingTiers (respecte les overrides per-session
              du partner), fallback Activity.price si pas de session future. */}
          {(() => {
            const effectivePriceCHF = getBookingPriceCHF({
              session: nextSession ?? null,
              activity: { price: activity.price },
              now: new Date(),
              isDuo: false,
            });
            return (
              <p className="text-[17px] font-semibold">
                {effectivePriceCHF === 0 ? 'Gratuit' : `${effectivePriceCHF} CHF`}
              </p>
            );
          })()}
          <div className="flex items-center gap-2">
            {/* Phase 9.5 c10.B — Share standalone (Like + Comment viendront 10.C/10.D via SocialBar) */}
            <ShareButton
              activity={{
                activityId: activity.activityId,
                title: activity.title,
                name: activity.name,
              }}
              className="!w-11 !h-11 !p-0 !bg-transparent !border-[color:var(--sv-filet-fort)] !text-[color:var(--sv-papier)] hover:!bg-white/5"
            />
          </div>
        </div>
        {/* 218 — l'action principale de la carte, pleine largeur (maquette re-2) */}
        <div>
            {existingBookingId ? (
              /* Phase 9.5 c16 BUG F — lien direct vers réservation existante.
                 Bug fix Bassi 28/05 — Bouton un poil plus compact : text-sm
                 → text-xs + font-semibold → font-medium + px-4 → px-3.
                 Aligné visuellement avec "Réserver — 15 CHF" voisin. */
              <Link
                className="d218-pilule w-full"
                href={`/sessions/${existingBookingId}?status=success`}
              >
                  {t('activities_view_booking')}
              </Link>
            ) : (
              <ReserveButtonListing
                activity={{
                  activityId: activity.activityId,
                  title: activity.title,
                  // Fix B post-B2 — passe le prix effectif (session OU fallback
                  // activity) pour cohérence avec le label CHF affiché.
                  price: getBookingPriceCHF({
                    session: nextSession ?? null,
                    activity: { price: activity.price },
                    now: new Date(),
                    isDuo: false,
                  }),
                  // Phase 9.5 c42 — passe scheduledAt pour aligner le gate du
                  // bouton avec le texte "Prochaine séance" affiché. Si défini
                  // et futur, le bouton est activé même sans nextSessionId.
                  scheduledAt: activity.scheduledAt,
                }}
                nextSessionId={nextSessionId}
                className="d218-pilule-2 w-full"
              />
            )}
        </div>
      </CardContent>
      {/* BUG #52 v2 — VRAI plein écran via Browser Fullscreen API.
          Quand fullscreenItem est set : on appelle requestFullscreen() sur le
          modal au mount → ça hide la URL bar Chrome, le bottom nav Spordateur,
          et même la system status bar Android. Sortie via Escape ou tap croix
          → exitFullscreen() puis state cleanup.

          Fix Bassi 27/05 — sur MOBILE (≤ 768px), si l'item courant est une
          vidéo, on shortcut le FullscreenLightbox (wrapper scroll-snap qui
          interfère avec AdaptiveFullscreenVideo : 9:16 trop petite, 16:9 sans
          rotation auto épousant l'écran). On monte AdaptiveFullscreenVideo
          directement dans un overlay simple — pattern identique à la page À
          propos (MediaCarousel) qui marche parfaitement. Sur desktop ou pour
          un item image, on garde FullscreenLightbox (UX swipe horizontal
          inter-médias, fonctionne très bien). */}
      {fullscreenStartIndex !== null && typeof document !== 'undefined' && (() => {
        const startItem = items[fullscreenStartIndex];
        const isMobileViewport = typeof window !== 'undefined'
          && window.matchMedia('(max-width: 1024px)').matches;
        const isHtml5Video = !!startItem
          && startItem.type === 'video'
          && startItem.provider !== 'youtube'
          && startItem.provider !== 'vimeo'
          && startItem.provider !== 'drive';
        // Bug fix Bassi 27/05 — `createPortal` vers document.body : le rendu
        // était imbriqué dans <Card> qui peut être contraint par un ancêtre
        // CSS scroll-snap / transform / contain → `fixed inset-0` devenait
        // relatif à cet ancêtre au lieu du viewport, donc la vidéo restait
        // dans son cadre au lieu de remplir l'écran (header + bottom nav
        // visibles). Le portal échappe à TOUT containing block parent et
        // attache le rendu direct dans <body>.
        const overlay = (isMobileViewport && isHtml5Video) ? (
          <div
            className="fixed inset-0 z-[100] bg-black flex items-center justify-center"
            role="dialog"
            aria-label={t('activities_fullscreen_preview_aria')}
          >
            <button
              type="button"
              onClick={() => setFullscreenStartIndex(null)}
              className="absolute top-4 left-4 z-30 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors backdrop-blur-sm"
              aria-label={t('fullscreen_close')}
              title={t('fullscreen_close')}
            >
              <X className="h-6 w-6" />
            </button>
            <AdaptiveFullscreenVideo
              src={startItem.url}
              autoPlay
              onClose={() => setFullscreenStartIndex(null)}
            />
          </div>
        ) : (
          <FullscreenLightbox
            items={items}
            initialIndex={fullscreenStartIndex}
            onClose={() => setFullscreenStartIndex(null)}
          />
        );
        return createPortal(overlay, document.body);
      })()}
    </Card>
  );
}

export default function ActivitiesPage() {
  const [activities, setActivities] = useState<ActivityCard[]>([]);
  // Phase 9.5 c30 BUG GG — Map activityId → Session (la prochaine future).
  // Fix B post-B2 : stocke maintenant la Session complète (au lieu du sessionId
  // seul) pour que la card calcule le prix effectif via getBookingPriceCHF
  // (respecte les overrides per-session du partner).
  const [nextSessionByActivity, setNextSessionByActivity] = useState<Record<string, Session>>({});
  const [loading, setLoading] = useState(true);
  // BUG #83 — Recherche par ville/pays sur la page activités.
  // Pour le MVP : un input texte qui filtre sur city+address de chaque activity.
  const [citySearch, setCitySearch] = useState('');
  // Phase 9.5 c16 BUG F — map activityId → bookingId pour les bookings actifs (< 24h) du user.
  // Single-query batch au mount (limit 50, ordered DESC) pour éviter N×M queries.
  const { user } = useAuth();
  const { t } = useLanguage();
  const [activeBookings, setActiveBookings] = useState<Record<string, string>>({});
  // 326 (GO du coach) — entrée par l'espace membre (repère + session d'espace vivante) : UNIQUEMENT les cours
  // Afroboost du coach du membre (le serveur décide du coach). Entrée directe : les activités partenaires, comme avant.
  // Lu APRÈS le montage (sessionStorage / localStorage), jamais pendant le rendu serveur.
  const [mode326, setMode326] = useState<'attente' | 'coach' | 'partenaires'>('attente');
  useEffect(() => { setMode326(entreeParEspace() ? 'coach' : 'partenaires'); }, []);

  useEffect(() => {
    if (!user || !db || !isFirebaseConfigured) {
      setActiveBookings({});
      return;
    }
    const fbDb = db;
    const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;
    (async () => {
      try {
        const q = query(
          collection(fbDb, 'bookings'),
          where('userId', '==', user.uid),
          where('createdAt', '>=', Timestamp.fromMillis(cutoffMs)),
          orderBy('createdAt', 'desc'),
          limit(50),
        );
        const snap = await getDocs(q);
        const map: Record<string, string> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as { activityId?: string };
          if (data.activityId && !map[data.activityId]) {
            map[data.activityId] = d.id;
          }
        });
        setActiveBookings(map);
      } catch (err) {
        // Fallback gracieux : si index pas prêt OU permission denied, ignore (pas de marquage UI)
        console.warn('[Activities] active bookings fetch failed (silent):', err);
        setActiveBookings({});
      }
    })();
  }, [user]);

  useEffect(() => {
    if (mode326 !== 'partenaires') return; // 326 : depuis l'espace, aucune lecture des activités partenaires
    const load = async () => {
      if (!db || !isFirebaseConfigured) {
        setActivities(AUCUNE_ACTIVITE);
        setLoading(false);
        return;
      }
      try {
        // Try with orderBy first, fallback without if index not ready
        let snap;
        try {
          const q = query(
            collection(db, 'activities'),
            where('isActive', '==', true),
            orderBy('createdAt', 'desc')
          );
          snap = await getDocs(q);
        } catch {
          // Index might not be ready, retry without orderBy
          console.warn('[Activities] Index not ready, fetching without orderBy');
          const q = query(
            collection(db, 'activities'),
            where('isActive', '==', true)
          );
          snap = await getDocs(q);
        }
        const data = snap.docs.map(d => {
          const raw = d.data();
          return {
            activityId: d.id,
            title: raw.title || raw.name || '',
            description: raw.description || '',
            sport: raw.sport || '',
            price: raw.price || 0,
            duration: raw.duration || 60,
            schedule: raw.schedule
              ? (Array.isArray(raw.schedule)
                  ? raw.schedule.map((s: any) => `${s.day} ${s.start}`).join(' · ')
                  : raw.schedule)
              : '',
            imageUrl: raw.images?.[0] || raw.imageUrl || '',
            images: raw.images || (raw.imageUrl ? [raw.imageUrl] : []),
            // Phase 9.5 c5 — preserve rich mediaUrls (image+video) pour rendu card unifié
            mediaUrls: raw.mediaUrls,
            city: raw.city || '',
            partnerName: raw.partnerName || '',
            partnerId: raw.partnerId || '',
            // Phase 9.5 c11 — date prochaine séance (countdown auto sur free booking)
            scheduledAt: raw.scheduledAt ?? null,
          } as ActivityCard;
        });
        setActivities(data.length > 0 ? data : AUCUNE_ACTIVITE);

        // Phase 9.5 c30 BUG GG — charge les sessions futures pour mapper
        // activityId → nextSessionId. Une seule query ordonnée par startAt asc :
        // la première occurrence de chaque activityId est la séance la plus proche.
        try {
          const sessionsQ = query(
            collection(db, 'sessions'),
            where('startAt', '>', Timestamp.now()),
            orderBy('startAt', 'asc'),
            limit(200),
          );
          const sessionsSnap = await getDocs(sessionsQ);
          const map: Record<string, Session> = {};
          sessionsSnap.docs.forEach((sd) => {
            const sdata = sd.data() as Session;
            const aid = sdata?.activityId as string | undefined;
            if (aid && !map[aid]) {
              map[aid] = { ...sdata, sessionId: sd.id };
            }
          });
          setNextSessionByActivity(map);
        } catch (sessErr) {
          console.warn('[Activities] nextSession load failed:', sessErr);
          // Non-bloquant : sans la map, le bouton sera désactivé "Pas de session
          // planifiée" pour les activités payantes — comportement correct.
        }
      } catch (err) {
        console.error('[Activities] Error loading:', err);
        setActivities(AUCUNE_ACTIVITE);
      }
      setLoading(false);
    };
    load();
  }, [mode326]);

  // Group activities by partner
  // BUG #83 — Filtre par ville pour la barre de recherche en haut de page.
  // L'utilisateur tape une ville → on filtre les activités sur city
  // (case+trim insensible). Si vide → toutes les activités.
  const filteredActivities = activities.filter((act) => {
    if (!citySearch.trim()) return true;
    const q = citySearch.trim().toLowerCase();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const address = (act as any).address as string | undefined;
    return (
      (act.city || '').toLowerCase().includes(q) ||
      (address || '').toLowerCase().includes(q)
    );
  });
  const partnerGroups = filteredActivities.reduce((acc, act) => {
    const key = act.partnerName || 'Autre';
    if (!acc[key]) acc[key] = [];
    acc[key].push(act);
    return acc;
  }, {} as Record<string, ActivityCard[]>);

  const partnerNames = Object.keys(partnerGroups);

  // 326 — depuis l'espace : la liste du coach, sans recherche ni lien partenaire (décision Q3).
  if (mode326 === 'coach') return <ActivitesCoach326 />;

  return (
    <div className="d218 container mx-auto px-5 pt-7 pb-8 max-w-6xl">
      {/* 218 — en-tête de page (maquette re-2) : titre serif ; préférences, inviter et aide dans « ⋯ » */}
      <MenuPoints actions={ACTIONS_POINTS.activites} />
      <div className="mb-6">
        <h1 className="d218-titre">Activités</h1>
        <p className="d218-sous mt-2">
          {t('d218_activites_sous_titre')}
        </p>
      </div>

      {/* BUG #83 — Recherche par ville/pays. Input texte qui filtre les
          activités sur city+address en live. Si une seule ville présente
          dans la base, l'utilisateur voit déjà toutes les activités de
          cette ville par défaut (filtre vide). */}
      <div className="max-w-md mb-8">
        <label htmlFor="recherche-activites" className="d218-petit block mb-1.5">{t('d218_activites_rechercher')}</label>
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[color:var(--sv-gris)]"><Icone218 nom="lieu" taille={18} /></span>
          <input
            id="recherche-activites"
            type="search"
            value={citySearch}
            onChange={(e) => setCitySearch(e.target.value)}
            placeholder="Rechercher par ville ou pays…"
            className="d218-champ !pl-11 !pr-11"
            aria-label={t('activities_filter_aria')}
          />
          {citySearch && (
            <button
              type="button"
              onClick={() => setCitySearch('')}
              aria-label="Effacer la recherche"
              className="absolute right-2 top-1/2 -translate-y-1/2 d218-rond !w-10 !h-10 text-[color:var(--sv-gris)]"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          )}
        </div>
      </div>

      {loading || mode326 === 'attente' ? (
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 text-[color:var(--sv-gris)] animate-spin" />
        </div>
      ) : (
        <div className="space-y-12">
          {/* 339 — aucune activité : un message court, jamais une activité inventée. */}
          {partnerNames.length === 0 && (
            <p className="d218-petit text-center py-10" data-testid="r339-aucune-activite">{t('r339_aucune_activite')}</p>
          )}
          {partnerNames.map((partnerName) => {
            const partnerActivities = partnerGroups[partnerName];
            const city = partnerActivities[0]?.city;

            return (
              <section key={partnerName}>
                {/* Partner header */}
                <div className="flex items-end gap-4 mb-5">
                  <div className="flex-1 min-w-0">
                    <h2 className="d218-titre-2 truncate">{partnerName}</h2>
                    {city && (
                      <p className="d218-petit flex items-center gap-1 mt-1">
                        <Icone218 nom="lieu" taille={14} /> {city}
                      </p>
                    )}
                  </div>
                  <span className="d218-petit shrink-0">
                    {partnerActivities.length} activité{partnerActivities.length > 1 ? 's' : ''}
                  </span>
                </div>

                {/* Activities grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {partnerActivities.map((activity) => (
                    <ActivityCardComponent
                      key={activity.activityId}
                      activity={activity}
                      existingBookingId={activeBookings[activity.activityId]}
                      nextSessionId={nextSessionByActivity[activity.activityId]?.sessionId}
                      nextSession={nextSessionByActivity[activity.activityId]}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <div className="mt-14 text-center border-t border-[color:var(--sv-filet)] pt-10">
        <p className="d218-petit max-w-lg mx-auto">
          Les réservations incluent l&apos;accès au studio et l&apos;encadrement par un coach professionnel.
          Vous êtes partenaire ? <Link href="/partner/register" className="d218-lien">{t('activities_join_network')}</Link>.
        </p>
      </div>
    </div>
  );
}
