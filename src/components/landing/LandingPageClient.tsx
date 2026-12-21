"use client";

/**
 * Fix FOUC home — Client component de la landing page.
 *
 * Avant : `src/app/page.tsx` était directement client component. Le useState
 * initial contenait des valeurs par défaut (image unsplash, primaryColor =
 * `var(--accent-color)`, textes hero…), le SSR renvoyait ce HTML, puis
 * l'onSnapshot Firestore écrasait après 0.5-1.5s → flash visible du hero
 * et de la couleur sur la home.
 *
 * Maintenant : ce composant accepte `initialSite` en prop (fourni par le
 * Server Component parent qui a déjà fetché settings/site via Admin SDK).
 * Le useState initial = merge { ...DEFAULTS, ...initialSite } → premier
 * paint correct. L'onSnapshot reste pour le realtime admin (couleur/image
 * propagées sans refresh).
 *
 * @module
 */

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import BottomNav from '@/components/layout/bottom-nav';
import { MenuPoints } from '@/components/design218/MenuPoints';
import { Icone218 } from '@/components/design218/Icone218';
import { ACTIONS_POINTS } from '@/lib/design218/navigation';
import { saveReferralCode } from '@/lib/referral/refStorage';
import { PartnerContactDialog } from '@/components/landing/PartnerContactDialog';
import { useLanguage } from '@/context/LanguageContext';

// ─── S LOGO COMPONENT ────────────────────────────────────
// Accent feature : inline SVG suit text-accent (dynamique admin /admin Couleur principale).
import { SpordateurLogo } from '@/components/SpordateurLogo';

function SLogo({ className = "h-8 w-8" }: { className?: string }) {
  // 218 — logo dans un carré au filet, couleur papier (maquette re-1).
  return (
    <span className="inline-grid place-items-center w-[34px] h-[34px] rounded-[10px] border border-[color:var(--sv-filet)] shrink-0">
      <SpordateurLogo className={className} ariaLabel="Rencontre" />
    </span>
  );
}

// ─── DATA ───────────────────────────────────────────────

interface ActivityItem {
  id: string;
  name: string;
  type: 'dance' | 'sport';
  image: string;
}

const FEATURED_ACTIVITIES: ActivityItem[] = [
  { id: 'afroboost',     name: 'Afroboost',      type: 'dance', image: 'https://images.unsplash.com/photo-1524594152303-9fd13543fe6e?w=600&h=400&fit=crop' },
  { id: 'zumba',         name: 'Zumba',           type: 'dance', image: 'https://images.unsplash.com/photo-1518611012118-696072aa579a?w=600&h=400&fit=crop' },
  { id: 'salsa',         name: 'Salsa',           type: 'dance', image: 'https://images.unsplash.com/photo-1545959570-a94084071b5d?w=600&h=400&fit=crop' },
  { id: 'hiphop',        name: 'Hip-Hop',         type: 'dance', image: 'https://images.unsplash.com/photo-1547153760-18fc86324498?w=600&h=400&fit=crop' },
  { id: 'tennis',        name: 'Tennis',          type: 'sport', image: 'https://images.unsplash.com/photo-1554068865-24cecd4e34b8?w=600&h=400&fit=crop' },
  { id: 'yoga',          name: 'Yoga',            type: 'sport', image: 'https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?w=600&h=400&fit=crop' },
  { id: 'fitness',       name: 'Fitness',         type: 'sport', image: 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=600&h=400&fit=crop' },
  { id: 'dance_fitness', name: 'Dance Fitness',   type: 'dance', image: 'https://images.unsplash.com/photo-1504609773096-104ff2c73ba4?w=600&h=400&fit=crop' },
];

const TESTIMONIALS = [
  { name: 'Amina K.', location: 'Genève', image: 'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=200&h=200&fit=crop&crop=face', text: "J'ai trouvé ma partenaire d'Afroboost. On se motive chaque semaine, c'est devenu notre rituel.", activity: 'Afroboost' },
  { name: 'Karim D.', location: 'Zurich', image: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&h=200&fit=crop&crop=face', text: "Fan de salsa depuis 3 ans, j'ai enfin trouvé une partenaire à mon niveau.", activity: 'Salsa' },
  { name: 'Léa M.', location: 'Lausanne', image: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=200&h=200&fit=crop&crop=face', text: "J'ai découvert le Dance Fitness via l'app. Ambiance incroyable, zéro pression.", activity: 'Dance Fitness' },
  { name: 'David N.', location: 'Bern', image: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=200&h=200&fit=crop&crop=face', text: "Bachata en duo, c'est 100x mieux. On danse, on rigole, c'est tout.", activity: 'Bachata' },
];

const SWISS_CITIES = ['Genève', 'Zurich', 'Lausanne', 'Bern', 'Bâle', 'Lucerne', 'Neuchâtel', 'Fribourg'];

// Valeurs par défaut côté client — utilisées uniquement si le Server Component
// n'a pas pu fetcher settings/site (Firestore down au SSR). Sinon, initialSite
// passé en prop remplit déjà ces champs avec les bonnes valeurs admin.
const DEFAULT_SITE_FIELDS: Record<string, string> = {
  heroTitle1: "Rencontre quelqu'un", heroTitle2: "en partageant une", heroTitle3: "activité sportive.",
  heroSubtitle: "Danse, fitness, running... Choisis ton sport, matche, et vis une vraie rencontre.",
  ctaText: "Commencer", primaryColor: "var(--accent-color)",
  heroImage: "https://images.unsplash.com/photo-1524594152303-9fd13543fe6e?w=1920&h=1080&fit=crop",
  step1Title: "Choisis ton style", step1Desc: "Afroboost, Salsa, Tennis, Yoga... Sélectionne tes activités et ton niveau.", step1Image: "https://images.unsplash.com/photo-1571019614242-c5c5dee9f50b?w=800&h=600&fit=crop",
  step2Title: "Matche & discute", step2Desc: "On te propose des partenaires près de toi. Connecte-toi, organise ta session.", step2Image: "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?w=800&h=600&fit=crop",
  step3Title: "Bouge & kiffe", step3Desc: "Retrouve ton match dans un studio partenaire. L'expérience commence ici.", step3Image: "https://images.unsplash.com/photo-1529516548873-9ce57c8f155e?w=800&h=600&fit=crop",
  sectionTitle: "Trouve ton move.", sectionSubtitle: "Sport ou danse, débutant ou avancé. Chaque activité est une opportunité de rencontre.",
  ctaFinalTitle: "Prêt à bouger ?", ctaFinalSubtitle: "Rejoins la communauté. Trouve ton partenaire.", ctaFinalButton: "Créer mon profil",
  testimonialsTitle: "Ils bougent déjà ensemble.",
  swissTitle: "Actif dans toute la Suisse.", swissSubtitle: "Studios partenaires, salles de danse et espaces fitness.", swissImage: "https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?w=800&h=1000&fit=crop",
  partnerTitle: "Studio de danse ou salle de sport ?", partnerSubtitle: "Rejoins le réseau Spordateur. Remplis tes cours, gagne en visibilité.", partnerCta1: "Devenir partenaire", partnerCta2: "Nous contacter",
};

interface LandingPageClientProps {
  /**
   * Site config fetchée côté serveur (Server Component parent). Pré-remplit
   * le useState dès le premier render → zéro FOUC sur hero image / couleur.
   * Si vide (Firestore down au SSR), fallback sur DEFAULT_SITE_FIELDS.
   */
  initialSite: Record<string, string>;
}

// ─── COMPONENT ──────────────────────────────────────────

export default function LandingPageClient({ initialSite }: LandingPageClientProps) {
  // Fix #157 — câblage useLanguage pour traduction FR/EN/DE de toute la landing.
  const { t } = useLanguage();
  const [hoveredActivity, setHoveredActivity] = useState<string | null>(null);
  // Fix #127 — état du dialog "Nous contacter" (formulaire partenaire home)
  const [contactOpen, setContactOpen] = useState(false);
  // Fix FOUC — useState initial = merge defaults + données SSR. Le serveur a
  // déjà fetché settings/site via Admin SDK et nous passe le résultat en prop.
  // Le premier paint contient déjà le bon hero image + la bonne couleur.
  const [site, setSite] = useState<Record<string, string>>({
    ...DEFAULT_SITE_FIELDS,
    ...initialSite,
  });

  // Phase A — Capture `?ref=CODE` au landing : persist en localStorage (TTL 30j),
  // consommé au signup pour user.referredBy + à chaque /api/checkout via
  // resolveActiveReferralCode().
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const ref = new URLSearchParams(window.location.search).get('ref');
    if (ref) saveReferralCode(ref);
  }, []);

  useEffect(() => {
    // Fix #146 — onSnapshot au lieu de getDoc one-shot.
    // Avant : si admin sauvait une nouvelle URL hero, le user de la home
    //         affichait l'ancienne valeur tant qu'il ne rechargeait pas.
    // Maintenant : tout changement dans settings/site se propage automatiquement
    //              en temps réel à tous les onglets ouverts.
    let unsubscribe: (() => void) | null = null;
    let cancelled = false;
    const subscribe = async () => {
      try {
        const { initializeApp, getApps } = await import('firebase/app');
        const { getFirestore, doc, onSnapshot } = await import('firebase/firestore');
        const firebaseConfig = {
          apiKey: (process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '').trim(),
          authDomain: (process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '').trim(),
          projectId: (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '').trim(),
        };
        const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
        const db = getFirestore(app);
        if (cancelled) return;
        unsubscribe = onSnapshot(
          doc(db, 'settings', 'site'),
          (snap) => {
            if (snap.exists()) {
              const raw = snap.data() as Record<string, unknown>;
              // Filtre les sous-objets non-string (ex: brand) pour rester
              // compatible avec le shape Record<string, string> existant.
              const flat: Record<string, string> = {};
              for (const [k, v] of Object.entries(raw)) {
                if (typeof v === 'string') flat[k] = v;
              }
              setSite(prev => ({ ...prev, ...flat }));
            }
          },
          () => { /* silent — keep defaults if rules block */ },
        );
      } catch { /* use defaults */ }
    };
    subscribe();
    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, []);

  return (
    <div className="d218 min-h-screen">

      {/* ── EN-TÊTE (218) : logo « Rencontre » + « ⋯ » (ancres, devenir partenaire). Les liens
          Méthode / Activités / Témoignages / Rejoindre de l'ancien menu en MAJUSCULES vivent
          dans le « ⋯ » et dans la page ; « Rejoindre » = « Commencer » du héros. ── */}
      <nav className="d218-entete sticky top-0 z-50" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <div className="container mx-auto px-4 md:px-6 h-[60px] flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <SLogo className="h-5 w-5" />
            <span className="text-[17px] font-semibold">Rencontre</span>
          </Link>
          <div className="flex items-center gap-1">
            <Link href="/signup" className="d218-pilule-2 hidden md:inline-flex !min-h-[40px]">{t('landing_join')}</Link>
            <MenuPoints actions={ACTIONS_POINTS.accueil} dansLaPage />
          </div>
        </div>
      </nav>

      {/* ── HÉROS (maquette re-1) : textes et images réglés par l'admin, inchangés ── */}
      <section className="container mx-auto px-5 md:px-6 pt-8 md:pt-12 pb-12">
        <div className="grid gap-8 md:grid-cols-2 md:gap-12 md:items-center">
          <div className="space-y-6">
            <p className="d218-sur">Afroboost Rencontre</p>
            <h1 className="d218-titre">
              {site.heroTitle1} {site.heroTitle2} <span className="d218-ital">{site.heroTitle3}</span>
            </h1>
            <p className="d218-sous text-[17px] leading-relaxed max-w-lg">{site.heroSubtitle}</p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link href="/signup" className="d218-pilule" data-testid="accueil-commencer">{site.ctaText}</Link>
              <Link href="/login" className="d218-pilule-2" data-testid="accueil-se-connecter">Se connecter</Link>
            </div>
            <p className="d218-petit flex items-center gap-2">
              <Icone218 nom="bouclier" />
              <span>Selfie vérifié, blocage et signalement en un geste.</span>
            </p>
            <a href="#method" className="d218-lien text-sm inline-flex items-center gap-1">
              {t('landing_how_it_works')} <Icone218 nom="fleche" taille={16} />
            </a>
          </div>
          <div className="grid grid-cols-2 gap-3 md:gap-4">
            {[site.heroImage, site.step1Image, site.step2Image, site.step3Image].map((src, i) => (
              <div key={i} className="d218-carte relative aspect-[4/5] overflow-hidden">
                <img src={src} alt="" className="absolute inset-0 w-full h-full object-cover grayscale opacity-80" />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── MÉTHODE ── */}
      <section id="method" className="py-14 md:py-20 border-t border-[color:var(--sv-filet)]">
        <div className="container mx-auto px-5 md:px-6">
          <div className="max-w-xl mb-10">
            <p className="d218-sur mb-3">{t('landing_method')}</p>
            <h2 className="d218-titre-2">{t('landing_three_steps_title')} {t('landing_three_steps_subtitle')}</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { num: '01', title: site.step1Title, desc: site.step1Desc, image: site.step1Image },
              { num: '02', title: site.step2Title, desc: site.step2Desc, image: site.step2Image },
              { num: '03', title: site.step3Title, desc: site.step3Desc, image: site.step3Image },
            ].map((step) => (
              <div key={step.num} className="d218-carte overflow-hidden">
                <div className="relative h-44 md:h-52">
                  <img src={step.image} alt={step.title} className="absolute inset-0 w-full h-full object-cover grayscale" />
                </div>
                <div className="p-5">
                  <span className="d218-chiffre !text-[28px] block mb-3 opacity-40">{step.num}</span>
                  <h3 className="text-base font-semibold mb-2">{step.title}</h3>
                  <p className="d218-petit leading-relaxed">{step.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── ACTIVITÉS ── */}
      <section id="activities" className="py-14 md:py-20">
        <div className="container mx-auto px-5 md:px-6">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between mb-10 gap-4">
            <div>
              <p className="d218-sur mb-3">{t('nav_activities')}</p>
              <h2 className="d218-titre-2">{site.sectionTitle}</h2>
            </div>
            <p className="d218-petit max-w-sm leading-relaxed">{t('landing_section_subtitle_activities')}</p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
            {FEATURED_ACTIVITIES.map((activity) => (
              <div key={activity.id} className="d218-carte relative overflow-hidden" onMouseEnter={() => setHoveredActivity(activity.id)} onMouseLeave={() => setHoveredActivity(null)}>
                <div className="relative h-40 md:h-56 overflow-hidden">
                  <img src={activity.image} alt={activity.name} className={`absolute inset-0 w-full h-full object-cover grayscale transition-transform duration-700 ${hoveredActivity === activity.id ? 'scale-105' : ''}`} />
                </div>
                <div className="p-4 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold truncate">{activity.name}</h3>
                  <span className="d218-petit !text-[11px] shrink-0">{activity.type === 'dance' ? t('landing_activity_type_dance') : t('landing_activity_type_sport')}</span>
                </div>
              </div>
            ))}
          </div>
          <div className="d218-carte mt-8 p-6 md:p-8 flex flex-col md:flex-row items-center gap-6">
            <div className="flex-1">
              <h3 className="d218-titre-2 !text-[22px] mb-2">{t('landing_level_matching_title')}</h3>
              <p className="d218-petit leading-relaxed max-w-md">{t('landing_level_matching_desc')}</p>
            </div>
            <div className="flex gap-3">
              {[t('landing_level_beginner'), t('landing_level_intermediate'), t('landing_level_advanced')].map((level) => (
                <span key={level} className="d218-pilule-2 !min-h-[40px] !px-4 text-sm">{level}</span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── TÉMOIGNAGES ── */}
      <section id="stories" className="py-14 md:py-20 border-t border-[color:var(--sv-filet)]">
        <div className="container mx-auto px-5 md:px-6">
          <div className="max-w-xl mb-10">
            <p className="d218-sur mb-3">{t('landing_testimonials')}</p>
            <h2 className="d218-titre-2">{site.testimonialsTitle}</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {TESTIMONIALS.map((testimonial, idx) => (
              <div key={idx} className="d218-carte p-6 md:p-8">
                <p className="d218-ital text-[18px] leading-relaxed mb-6">&ldquo;{testimonial.text}&rdquo;</p>
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 rounded-full overflow-hidden grayscale">
                    <img src={testimonial.image} alt={testimonial.name} className="w-full h-full object-cover" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{testimonial.name}</p>
                    <p className="d218-petit !text-xs">{testimonial.location} &middot; {testimonial.activity}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── SUISSE ── */}
      <section className="py-14 md:py-20">
        <div className="container mx-auto px-5 md:px-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-10 items-center">
            <div>
              <p className="d218-sur mb-3">{t('landing_coverage')}</p>
              <h2 className="d218-titre-2 mb-4">{site.swissTitle}</h2>
              <p className="d218-petit leading-relaxed mb-6">{site.swissSubtitle}</p>
              <div className="grid grid-cols-2 gap-x-6">
                {SWISS_CITIES.map((city) => (
                  <div key={city} className="d218-ligne !min-h-[44px]">
                    <span className="flex items-center gap-2 text-sm"><Icone218 nom="lieu" taille={16} />{city}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="d218-carte relative h-72 md:h-[420px] overflow-hidden">
              <img src={site.swissImage} alt="Suisse" className="absolute inset-0 w-full h-full object-cover grayscale" />
            </div>
          </div>
        </div>
      </section>

      {/* ── PARTENAIRES ── */}
      <section className="py-14 md:py-20 border-t border-[color:var(--sv-filet)]">
        <div className="container mx-auto px-5 md:px-6 text-center max-w-3xl">
          <p className="d218-sur mb-3">{t('landing_partners')}</p>
          <h2 className="d218-titre-2 mb-4">{site.partnerTitle}</h2>
          <p className="d218-petit leading-relaxed mb-8 max-w-lg mx-auto">{site.partnerSubtitle}</p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link href="/partners" className="d218-pilule">{site.partnerCta1}</Link>
            <button type="button" onClick={() => setContactOpen(true)} className="d218-pilule-2">
              {site.partnerCta2}
            </button>
          </div>
        </div>
      </section>

      {/* ── APPEL FINAL ── */}
      <section className="py-14 md:py-20 border-t border-[color:var(--sv-filet)]">
        <div className="container mx-auto px-5 md:px-6 text-center">
          <h2 className="d218-titre mb-4">{site.ctaFinalTitle}</h2>
          <p className="d218-sous mb-8 max-w-md mx-auto">{site.ctaFinalSubtitle}</p>
          <Link href="/signup" className="d218-pilule">{site.ctaFinalButton}</Link>
        </div>
      </section>

      {/* ── PIED DE PAGE (mêmes liens qu'avant) ── */}
      <footer className="border-t border-[color:var(--sv-filet)] py-12">
        <div className="container mx-auto px-5 md:px-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 mb-10">
            <div className="col-span-2 md:col-span-1 space-y-3">
              <div className="flex items-center gap-2.5">
                <SLogo className="h-5 w-5" />
                <span className="text-base font-semibold">Rencontre</span>
              </div>
              <p className="d218-petit !text-xs leading-relaxed">{t('footer_baseline')}</p>
            </div>
            <div>
              <h4 className="d218-sur !text-[11px] mb-4">{t('footer_section_dances')}</h4>
              <ul className="space-y-2 d218-petit">
                <li><a href="#" className="hover:text-[color:var(--sv-papier)]">Afroboost</a></li>
                <li><a href="#" className="hover:text-[color:var(--sv-papier)]">Zumba</a></li>
                <li><a href="#" className="hover:text-[color:var(--sv-papier)]">Salsa &amp; Bachata</a></li>
                <li><a href="#" className="hover:text-[color:var(--sv-papier)]">Hip-Hop</a></li>
              </ul>
            </div>
            <div>
              <h4 className="d218-sur !text-[11px] mb-4">{t('footer_section_company')}</h4>
              <ul className="space-y-2 d218-petit">
                <li><a href="#" className="hover:text-[color:var(--sv-papier)]">{t('footer_about_us')}</a></li>
                <li><a href="#" className="hover:text-[color:var(--sv-papier)]">{t('footer_studios')}</a></li>
              </ul>
            </div>
            <div>
              <h4 className="d218-sur !text-[11px] mb-4">{t('footer_section_legal')}</h4>
              <ul className="space-y-2 d218-petit">
                <li><a href="#" className="hover:text-[color:var(--sv-papier)]">{t('footer_privacy')}</a></li>
                <li><a href="#" className="hover:text-[color:var(--sv-papier)]">{t('footer_terms')}</a></li>
                <li><a href="#" className="hover:text-[color:var(--sv-papier)]">{t('footer_cookies')}</a></li>
                <li><a href="#" className="hover:text-[color:var(--sv-papier)]">{t('footer_contact')}</a></li>
              </ul>
            </div>
          </div>
          <div className="border-t border-[color:var(--sv-filet)] pt-8 flex flex-col md:flex-row justify-between items-center gap-3 d218-petit !text-xs">
            <Link href="/login" className="hover:text-[color:var(--sv-papier)]">{t('footer_copyright')}</Link>
            <div className="flex gap-6">
              <a href="#" className="hover:text-[color:var(--sv-papier)]">Instagram</a>
              <a href="#" className="hover:text-[color:var(--sv-papier)]">TikTok</a>
              <a href="#" className="hover:text-[color:var(--sv-papier)]">YouTube</a>
            </div>
          </div>
        </div>
      </footer>

      {/* Fix #127 — fenêtre « Nous contacter » (section partenaires), inchangée */}
      <PartnerContactDialog open={contactOpen} onOpenChange={setContactOpen} />

      {/* 218 — barre du bas commune, collée en bas (marge de contenu comprise) */}
      <BottomNav />
    </div>
  );
}
