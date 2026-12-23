"use client";

import React, { useState, useEffect, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Camera, MapPin, Save, Loader2, Plus, X, CheckCircle, Gift, Copy, CreditCard, TrendingUp, ArrowRight, LogOut, Shield, MessageSquareQuote, Sparkles, UserCircle, AudioLines, Video
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/context/AuthContext";
import { updateUser, updateUserAiOptIn, getUser } from "@/services/firestore";
import { PushOptInSwitch } from "@/components/profile/PushOptInSwitch";
import { ProfileExtrasEditor } from "@/components/profile/ProfileExtrasEditor";
import PaysRegionProfil273 from "@/components/geo/PaysRegionProfil273";
import { ecritureMapSansReligion273 } from "@/lib/profile/ecritureSansReligion273";
import { deleteField } from "firebase/firestore";
import { ProfilePreviewModal } from "@/components/profile/ProfilePreviewModal";
import { ProfileSafetySection } from "@/components/profile/ProfileSafetySection";
import { ProfilePremiumCard } from "@/components/profile/ProfilePremiumCard";
import { UnverifiedBanner } from "@/components/profile/UnverifiedBanner";
import { ProfileImageCropper } from "@/components/profile/ProfileImageCropper";
import { VoicePromptRecorder } from "@/components/profile/VoicePromptRecorder";
import { VoicePromptPlayer } from "@/components/profile/VoicePromptPlayer";
import { VideoPromptRecorder } from "@/components/profile/VideoPromptRecorder";
import { VideoPromptPlayer } from "@/components/profile/VideoPromptPlayer";
import { ProfileMediaArranger } from "@/components/profile/ProfileMediaArranger";
import { VOICE_PROMPT_MAX_SECONDS } from "@/lib/profile/voicePrompt";

// Alias label : "20 secondes" pour le sous-titre profile, avec fallback
const VOICE_PROMPT_MAX_SECONDS_LABEL = String(VOICE_PROMPT_MAX_SECONDS);
import { QRCodeButton } from "@/components/share/QRCodeButton";
import { uploadProfilePhoto, StorageUploadError, PROFILE_PHOTO_MAX_BYTES } from "@/lib/storage/uploadProfilePhoto";
import { readProfilePhotos, normalizePhotosForSave } from "@/lib/profile/photos";
import type { UserProfile, SportEntry } from "@/types/firestore";
import { Switch } from "@/components/ui/switch";
import { DANCE_ACTIVITIES, DANCE_LEVELS } from "@/types/firestore";
import type { DanceCategory, DanceLevel } from "@/types/firestore";
import { useRedirectionProfilEspace, DepartVersEspace } from '@/components/profile/RedirectionProfilEspace';
import { adresseMonProfil, lireAdresseRetour } from '@/lib/bridge/retourOrigine';
import BackButton from '@/components/BackButton';
import { useLanguage } from '@/context/LanguageContext';
import { MenuPoints } from '@/components/design218/MenuPoints';
import { Icone218 } from '@/components/design218/Icone218';
import { ACTIONS_POINTS, type ActionPoints } from '@/lib/design218/navigation';
import { RELATIONSHIP_GOALS_LABELS } from '@/lib/profile/extras';

// Sports disponibles
const AVAILABLE_SPORTS = [
  "Tennis", "Fitness", "Running", "Yoga", "Crossfit",
  "Football", "Natation", "Padel", "Escalade"
];

// Styles de danse (from DANCE_ACTIVITIES)
const DANCE_STYLES: { id: DanceCategory; label: string }[] = [
  { id: 'afroboost', label: 'Afroboost' },
  { id: 'zumba', label: 'Zumba' },
  { id: 'afro_dance', label: 'Afro Dance' },
  { id: 'dance_fitness', label: 'Dance Fitness' },
  { id: 'salsa', label: 'Salsa' },
  { id: 'bachata', label: 'Bachata' },
  { id: 'hiphop', label: 'Hip-Hop' },
  { id: 'dance_workout', label: 'Dance Workout' },
];

const SWISS_CITIES = [
  "Zurich", "Genève", "Bâle", "Lausanne", "Berne",
  "Lucerne", "St-Gall", "Lugano", "Bienne", "Thoune",
  "Fribourg", "Neuchâtel", "Sion", "Yverdon", "Montreux",
];

const DANCE_LEVEL_OPTIONS: { id: DanceLevel; label: string }[] = [
  { id: 'debutant', label: 'Débutant' },
  { id: 'intermediaire', label: 'Intermédiaire' },
  { id: 'avance', label: 'Avancé' },
];

export default function ProfilePage() {
  const { toast } = useToast();
  const { user, userProfile, refreshProfile } = useAuth();
  const { t } = useLanguage();
  // 252 — décision du coach (22/12) : photos et accroches dans « Mon profil » de l'espace membre ;
  // le reste (infos sensibles, identité, danses, accroche vocale, parrainage, confidentialité) se
  // modifie SEULEMENT ici, dans « Infos Rencontre » (/profile/infos) — même écran, sans les parties
  // déjà dans l'espace : aucune page en double, aucune fonction perdue.
  const infosRencontre = /\/profile\/infos\/?$/.test(usePathname() || '');
  // « Mon profil » (/profile) part vers l'espace ; « Infos Rencontre » reste ici.
  const departVersEspace = useRedirectionProfilEspace(!infosRencontre);
  const [adresseEspace, setAdresseEspace] = useState<string | null>(null);
  useEffect(() => { if (infosRencontre) setAdresseEspace(adresseMonProfil(lireAdresseRetour())); }, [infosRencontre]);
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Fix #163 — flag de navigation pour montrer un loader pendant le save
  // pré-navigation vers /onboard/prompts (évite double-clic + perte de modifs).
  const [navigatingToPrompts, setNavigatingToPrompts] = useState(false);

  // Form state
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [city, setCity] = useState('');
  const [selectedSports, setSelectedSports] = useState<string[]>([]);
  const [selectedDances, setSelectedDances] = useState<DanceCategory[]>([]);
  const [danceLevel, setDanceLevel] = useState<DanceLevel | ''>('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [gender, setGender] = useState<'male' | 'female' | 'other'>('other');
  // BUG #71 — Champs étendus profil (lifestyle + infos perso style Hinge).
  // Stocké dans users/{uid}.profileExtras. Tous optionnels.
  const [profileExtras, setProfileExtras] = useState<NonNullable<UserProfile['profileExtras']>>({});
  // BUG #78 — Modal aperçu profil public (live preview depuis les states courants).
  const [previewOpen, setPreviewOpen] = useState(false);
  const [edition, setEdition] = useState(false); // 218 — édition repliée par défaut (maquette re-3)
  const editionOuverte = edition || infosRencontre; // 252 — « Infos Rencontre » : tout est déjà ouvert
  // BUG #86 — Autosave : indique l'état de sauvegarde auto en bas de page.
  const [autoSaveState, setAutoSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // Phase 8 sub-chantier 0 — toggle suggestions IA chat (default-on doctrine §D.Q1).
  // undefined === true (opt-in implicite). false === opt-out explicite.
  const [aiSuggestionsOptIn, setAiSuggestionsOptIn] = useState<boolean>(true);
  const [isAiOptInSaving, setIsAiOptInSaving] = useState(false);

  const [isLoaded, setIsLoaded] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  // BUG #86 (révisé) — Snapshot de l'état déjà sauvegardé (JSON.stringify).
  // Compare à chaque trigger du useEffect : si égal → skip (évite la boucle
  // infinie qui se produisait car handleSave appelait refreshProfile qui
  // re-hydratait les states → re-trigger autosave → save → re-hydrate ...).
  const lastSavedSnapshotRef = useRef<string>('');
  const [profileComplete, setProfileComplete] = useState(false);

  // Load profile from Firestore
  useEffect(() => {
    const loadProfile = async () => {
      if (!user) return;

      try {
        // Try Firestore first
        if (userProfile) {
          setDisplayName(userProfile.displayName || user.displayName || '');
          setBio(userProfile.bio || '');
          setCity(userProfile.city || '');
          setGender(userProfile.gender || 'other');
          // BUG #71 — load profileExtras (lifestyle + infos perso)
          setProfileExtras(userProfile.profileExtras ?? {});

          // Parse sports: separate regular sports from dance categories
          const sports: string[] = [];
          const dances: DanceCategory[] = [];
          (userProfile.sports || []).forEach((s: SportEntry) => {
            const danceIds = DANCE_STYLES.map(d => d.id as string);
            if (danceIds.includes(s.name)) {
              dances.push(s.name as DanceCategory);
            } else {
              sports.push(s.name);
            }
          });
          setSelectedSports(sports);
          setSelectedDances(dances);

          // Dance level from first dance entry
          const firstDance = (userProfile.sports || []).find((s: SportEntry) =>
            DANCE_STYLES.some(d => d.id === s.name)
          );
          if (firstDance) {
            // Map firestore levels to dance levels
            const levelMap: Record<string, DanceLevel> = {
              'beginner': 'debutant',
              'intermediate': 'intermediaire',
              'advanced': 'avance',
            };
            setDanceLevel(levelMap[firstDance.level] || '');
          }

          // BUG #35 — read priorité photos[] > photoURL legacy
          setPhotos(readProfilePhotos(userProfile));
          setProfileComplete(userProfile.onboardingComplete || false);

          // Phase 8 — undefined === true (opt-in implicite doctrine §D.Q1).
          setAiSuggestionsOptIn(userProfile.aiSuggestionsOptIn !== false);
        } else {
          // Fallback to localStorage
          const stored = localStorage.getItem('spordate_user_profile');
          if (stored) {
            const parsed = JSON.parse(stored);
            setDisplayName(parsed.name || user.displayName || '');
            setBio(parsed.bio || '');
            setCity(parsed.city || '');
            setSelectedSports(parsed.sports?.filter((s: string) =>
              AVAILABLE_SPORTS.includes(s)
            ) || []);
            setSelectedDances(parsed.sports?.filter((s: string) =>
              DANCE_STYLES.some(d => d.label === s)
            ).map((s: string) => {
              const found = DANCE_STYLES.find(d => d.label === s);
              return found?.id || '';
            }).filter(Boolean) || []);
            setPhotos(parsed.photos || []);
          } else {
            setDisplayName(user.displayName || '');
          }
        }
      } catch (err) {
        console.error('Erreur chargement profil:', err);
        setDisplayName(user.displayName || '');
      } finally {
        setIsLoaded(true);
      }
    };

    loadProfile();
  }, [user, userProfile]);

  // Toggle sport selection
  const toggleSport = (sport: string) => {
    setSelectedSports(prev =>
      prev.includes(sport) ? prev.filter(s => s !== sport) : [...prev, sport]
    );
  };

  // Toggle dance selection
  const toggleDance = (danceId: DanceCategory) => {
    setSelectedDances(prev =>
      prev.includes(danceId) ? prev.filter(d => d !== danceId) : [...prev, danceId]
    );
  };

  // BUG #13 — Image upload via Firebase Storage.
  // BUG #104 — Ajout d'un step "Cropper" AVANT l'upload : quand l'utilisateur
  // choisit une photo, on stocke le File dans `croppingFile` et on affiche un
  // modal `ProfileImageCropper` qui produit un File JPEG 1024×1024 recadré.
  // Au "Recadrer" du modal → handleCroppedUpload reçoit le File final et
  // lance l'upload Firebase Storage. Au "Annuler" → on remet croppingFile à null.
  const [croppingFile, setCroppingFile] = useState<File | null>(null);
  // BUG #107 — Accroche vocale : modal open + valeurs (synchronisées via callbacks
  // VoicePromptRecorder qui écrit déjà dans Firestore).
  const [voicePromptModalOpen, setVoicePromptModalOpen] = useState(false);
  const [voicePromptData, setVoicePromptData] = useState<{ url?: string; question?: string; duration?: number }>({
    url: userProfile?.voicePromptUrl,
    question: userProfile?.voicePromptQuestion,
    duration: userProfile?.voicePromptDuration,
  });
  // Sync depuis userProfile quand il se charge (premier render)
  useEffect(() => {
    if (userProfile) {
      setVoicePromptData({
        url: userProfile.voicePromptUrl,
        question: userProfile.voicePromptQuestion,
        duration: userProfile.voicePromptDuration,
      });
    }
  }, [userProfile?.voicePromptUrl, userProfile?.voicePromptQuestion, userProfile?.voicePromptDuration]);

  // Accroche vidéo (additif — VideoPromptRecorder écrit déjà dans Firestore).
  const [videoPromptModalOpen, setVideoPromptModalOpen] = useState(false);
  const [videoPromptUrl, setVideoPromptUrl] = useState<string | undefined>(
    userProfile?.videoPromptUrl,
  );
  useEffect(() => {
    if (userProfile) setVideoPromptUrl(userProfile.videoPromptUrl);
  }, [userProfile?.videoPromptUrl]);

  // Ordre des blocs médias (drag-and-drop). Absent → ordre historique.
  const [profileBlocksOrder, setProfileBlocksOrder] = useState<
    Array<{ type: 'photo' | 'audio' | 'video'; id: string }> | undefined
  >(userProfile?.profileBlocksOrder);
  useEffect(() => {
    if (userProfile) setProfileBlocksOrder(userProfile.profileBlocksOrder);
  }, [userProfile?.profileBlocksOrder]);

  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset input pour permettre de re-uploader le même file après remove
    if (event.target) event.target.value = '';
    if (!file) return;
    if (!user) {
      toast({ title: "Non connecté", description: "Connecte-toi pour uploader une photo.", variant: "destructive" });
      return;
    }
    if (photos.length >= 5) {
      toast({ title: "Limite atteinte", description: "Max 5 photos.", variant: "destructive" });
      return;
    }
    // Ouvre le modal cropper. L'upload se fera dans handleCroppedUpload.
    setCroppingFile(file);
  };

  const handleCroppedUpload = async (croppedFile: File) => {
    setCroppingFile(null);
    if (!user) return;
    setUploadingPhoto(true);
    try {
      const { url } = await uploadProfilePhoto(croppedFile, user.uid);
      setPhotos(prev => [...prev, url]);
      toast({ title: "Photo ajoutée", className: "bg-green-600 text-white" });
    } catch (err) {
      console.warn('[Profile] uploadProfilePhoto failed', err);
      let description = t('profile_upload_error');
      if (err instanceof StorageUploadError) {
        if (err.code === 'file-too-large') {
          description = `Fichier trop lourd. Max ${PROFILE_PHOTO_MAX_BYTES / 1024 / 1024}MB par image.`;
        } else if (err.code === 'invalid-content-type') {
          description = t('profile_upload_unsupported');
        }
      }
      toast({ title: "Erreur", description, variant: "destructive" });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const removePhoto = (index: number) => {
    setPhotos(prev => prev.filter((_, i) => i !== index));
  };

  // Phase 8 sub-chantier 0 — toggle handler avec optimistic update + rollback on error.
  // Self-only enforcé par firestore.rules /users/{uid} (commit 1/3 disclosed CGU+Privacy).
  const handleAiOptInToggle = async (checked: boolean) => {
    if (!user) return;
    const previous = aiSuggestionsOptIn;
    setAiSuggestionsOptIn(checked); // optimistic
    setIsAiOptInSaving(true);
    try {
      await updateUserAiOptIn(user.uid, checked);
      await refreshProfile();
      toast({
        title: checked ? 'Suggestions IA activées' : 'Suggestions IA désactivées',
        description: checked
          ? 'Vous recevrez occasionnellement des suggestions d’activités dans le chat.'
          : 'Aucune suggestion ne sera générée pour vos chats.',
        className: 'bg-green-600 text-white',
      });
    } catch (err) {
      console.error('Erreur toggle aiSuggestionsOptIn:', err);
      setAiSuggestionsOptIn(previous); // rollback
      toast({
        title: 'Échec de la sauvegarde',
        description: 'Réessayez dans un instant.',
        variant: 'destructive',
      });
    } finally {
      setIsAiOptInSaving(false);
    }
  };

  // Save profile to Firestore
  const handleSave = async () => {
    if (!user) return;

    // Validation
    if (!displayName.trim()) {
      toast({ title: "Prénom requis", description: "Veuillez entrer votre prénom.", variant: "destructive" });
      return;
    }
    if (!city) {
      toast({ title: "Ville requise", description: "Veuillez sélectionner votre ville.", variant: "destructive" });
      return;
    }
    if (selectedSports.length === 0 && selectedDances.length === 0) {
      toast({ title: "Sport requis", description: "Sélectionnez au moins un sport ou une danse.", variant: "destructive" });
      return;
    }

    setIsSaving(true);

    // Build sports array for Firestore
    const danceLevelMap: Record<string, 'beginner' | 'intermediate' | 'advanced'> = {
      'debutant': 'beginner',
      'intermediaire': 'intermediate',
      'avance': 'advanced',
    };

    const sportsEntries: SportEntry[] = [
      ...selectedSports.map(name => ({ name, level: 'intermediate' as const })),
      ...selectedDances.map(danceId => ({
        name: danceId,
        level: danceLevel ? danceLevelMap[danceLevel] || 'beginner' : 'beginner' as const,
      })),
    ];

    try {
      // BUG #35 — sauve l'array photos[] complet (dedup + truncate via helper)
      // + sync photoURL legacy pour consumers (discovery firestoreProfileToCard
      // line 101 utilise toujours user.photoURL singulier).
      const normalized = normalizePhotosForSave(photos);
      // BUG #71 — clean profileExtras : ne persiste que les champs non-vides
      // (storage lean : pas de clés undefined dans Firestore).
      // 273 lot 4 — écriture champ par champ, sans jamais écrire ni effacer « religion » (revue de sécurité).
      const ecritureExtras = ecritureMapSansReligion273('profileExtras', profileExtras as Record<string, unknown>, userProfile?.profileExtras as Record<string, unknown> | undefined, deleteField);
      // 252 — « Infos Rencontre » n'écrit JAMAIS ce qui se modifie dans l'espace (bio, ville, photos) :
      // une valeur chargée plus tôt ne peut donc pas écraser une modification faite là-bas.
      await updateUser(user.uid, {
        displayName: displayName.trim(),
        ...(infosRencontre ? {} : { bio: bio.trim(), city }),
        gender,
        sports: sportsEntries,
        ...(infosRencontre ? {} : { photoURL: normalized.photoURL, photos: normalized.photos }),
        onboardingComplete: true,
        ...(ecritureExtras as Partial<UserProfile>),
      });

      // Also save to localStorage for backward compatibility
      localStorage.setItem('spordate_user_profile', JSON.stringify({
        name: displayName.trim(),
        bio: bio.trim(),
        city,
        sports: [...selectedSports, ...selectedDances.map(id => {
          const found = DANCE_STYLES.find(d => d.id === id);
          return found?.label || id;
        })],
        danceLevel,
        photos,
        gender,
      }));

      // Refresh the profile in context
      await refreshProfile();

      setProfileComplete(true);
      toast({ title: "Profil sauvegardé", description: "Vos informations sont à jour.", className: "bg-green-600 text-white" });
    } catch (err) {
      console.error('Erreur sauvegarde profil:', err);
      // Fallback: save to localStorage
      localStorage.setItem('spordate_user_profile', JSON.stringify({
        name: displayName.trim(),
        bio: bio.trim(),
        city,
        sports: [...selectedSports, ...selectedDances.map(id => {
          const found = DANCE_STYLES.find(d => d.id === id);
          return found?.label || id;
        })],
        danceLevel,
        photos,
        gender,
      }));
      toast({ title: "Sauvegardé localement", description: "Le profil sera synchronisé quand la connexion sera rétablie." });
    } finally {
      setIsSaving(false);
    }
  };

  // Fix #169 — Save silencieux SANS validation (ne valide pas displayName/city/sports,
  // ne montre PAS de toast, ne fait PAS de refresh — pure persistance Firestore).
  // Utilisé pour :
  //  1. handleEditPrompts (avant nav vers /onboard/prompts)
  //  2. unmount cleanup du composant /profile (au cas où l'user change d'onglet
  //     ou clique sur un lien externe sans cliquer Sauvegarder)
  //
  // Pourquoi pas de validation : le user a peut-être un profil incomplet
  // (pas encore de displayName/city) MAIS il vient de saisir sa bio, ses photos
  // ou ses sports. On veut conserver ce qu'il a tapé même si le profil n'est
  // pas encore complet — Firestore accepte les docs partiels (merge:true).
  //
  // Pourquoi pas de toast : silent = ne dérange pas l'user pendant la nav,
  // évite la boucle de feedback ré-hydrate→re-toast qui avait cassé l'autosave
  // dans #87. Le toast complet vient du bouton "Sauvegarder mon profil" explicite.
  const saveProfileSilent = async () => {
    if (!user) return;
    try {
      const danceLevelMap: Record<string, 'beginner' | 'intermediate' | 'advanced'> = {
        'debutant': 'beginner',
        'intermediaire': 'intermediate',
        'avance': 'advanced',
      };
      const sportsEntries: SportEntry[] = [
        ...selectedSports.map(name => ({ name, level: 'intermediate' as const })),
        ...selectedDances.map(danceId => ({
          name: danceId,
          level: danceLevel ? danceLevelMap[danceLevel] || 'beginner' : 'beginner' as const,
        })),
      ];
      const normalized = normalizePhotosForSave(photos);
      // 273 lot 4 — écriture champ par champ, sans jamais écrire ni effacer « religion » (revue de sécurité).
      const ecritureExtras = ecritureMapSansReligion273('profileExtras', profileExtras as Record<string, unknown>, userProfile?.profileExtras as Record<string, unknown> | undefined, deleteField);
      // updateUser fait setDoc({merge:true}) — accepte un doc partiel sans
      // exiger tous les champs. Seuls les champs réellement modifiables sont
      // envoyés (pas de displayName forcé à '' si l'user ne l'a pas tapé).
      const payload: Record<string, unknown> = {
        bio: bio.trim(),
        gender,
        sports: sportsEntries,
        photoURL: normalized.photoURL,
        photos: normalized.photos,
        ...ecritureExtras,
      };
      // N'envoie displayName + city QUE si non-vides (sinon on garderait
      // les valeurs Firestore existantes via le merge).
      if (displayName.trim()) payload.displayName = displayName.trim();
      if (city) payload.city = city;
      // 252 — « Infos Rencontre » : jamais bio, ville ni photos (ils se modifient dans l'espace).
      if (infosRencontre) { delete payload.bio; delete payload.city; delete payload.photos; delete payload.photoURL; }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await updateUser(user.uid, payload as any);
    } catch (err) {
      // Silent : pas de toast, juste un log. Si le save échoue, on perd les
      // modifs en mémoire mais on ne bloque PAS la nav (priorité UX > data).
      console.warn('[saveProfileSilent] non-blocking error', err);
    }
  };

  // Fix #163 + #169 — Sauve TOUJOURS (pas de garde restrictive) avant de
  // naviguer vers la page d'édition des 3 prompts. Garantit qu'aucune modif
  // (bio, photos, sports, extras…) n'est perdue même si le profil n'est pas
  // complet (displayName/city pas encore remplis).
  const handleEditPrompts = async () => {
    if (navigatingToPrompts) return;
    setNavigatingToPrompts(true);
    await saveProfileSilent();
    router.push('/onboard/prompts');
  };

  // Fix #169 — Save silent automatique au démontage du composant. Couvre
  // TOUTES les nav non-prévues : back button, lien externe, swipe back iOS,
  // changement d'onglet bottom-nav, fermeture de la PWA, etc. C'est la
  // "ceinture de sécurité" : même si l'user ne clique jamais Sauvegarder,
  // ses modifs sont persistées dès qu'il quitte la page.
  //
  // Pattern ref : on garde une référence vers la VERSION ACTUELLE de
  // saveProfileSilent (qui change à chaque render car les closures bio/photos
  // changent). Le cleanup useEffect appellera saveSilentRef.current() qui
  // pointera vers la dernière version au moment du démontage — donc avec
  // les dernières valeurs en mémoire de l'utilisateur.
  //
  // Note : on fire-and-forget (pas d'await dans cleanup) car React ne supporte
  // pas les cleanups async. C'est best-effort.
  const saveSilentRef = useRef(saveProfileSilent);
  saveSilentRef.current = saveProfileSilent;
  // 252 — garde : on ne sauve au démontage QUE ce qui a été chargé. Un démontage avant chargement
  // (départ vers l'espace membre, navigation rapide) écrivait sinon des champs vides : perte.
  const chargeRef = useRef(false);
  chargeRef.current = isLoaded;
  useEffect(() => {
    return () => {
      if (!user) return;
      if (!chargeRef.current) return;
      void saveSilentRef.current();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // BUG #87 — Autosave RETIRÉ : malgré le snapshot ref + save silencieuse,
  // l'autosave continuait à déclencher la notification "Profil sauvegardé"
  // en boucle (probablement à cause d'un onSnapshot quelque part qui ré-
  // hydrate userProfile et re-trigger l'effet). Retour au bouton manuel
  // uniquement, qui est fiable et explicite pour l'utilisateur.
  //
  // Le snapshot ref est conservé pour usage futur si on relance l'autosave
  // avec une architecture plus robuste (ex: ref des states + flush on blur).
  void lastSavedSnapshotRef;
  void autoSaveState;
  void setAutoSaveState;

  if (departVersEspace) return <DepartVersEspace />;

  if (!isLoaded) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center text-white">
        <BackButton fallbackUrl="/activities" />
        <Loader2 className="animate-spin mr-2" /> Chargement du profil...
      </div>
    );
  }

  // 218 — résumé du profil en 4 lignes (maquette re-3), lu dans l'état du formulaire.
  const labelDanse = (id: string) => DANCE_STYLES.find((d) => d.id === id)?.label || id;
  const resume: { cle: string; valeur: string }[] = [
    { cle: t('d218_profil_sports'), valeur: selectedSports.join(', ') },
    { cle: t('d218_profil_danses'), valeur: selectedDances.map(labelDanse).join(', ') },
    { cle: t('d218_profil_niveau'), valeur: DANCE_LEVEL_OPTIONS.find((l) => l.id === danceLevel)?.label || '' },
    { cle: t('d218_profil_je_cherche'), valeur: profileExtras?.relationshipGoals ? (RELATIONSHIP_GOALS_LABELS[profileExtras.relationshipGoals] || '') : '' },
  ];
  // « ⋯ » : les pages secondaires du profil (+ la console admin pour un admin, comme l'ancienne icône).
  const actionsPoints: ActionPoints[] = [
    ...(userProfile?.role === 'admin' ? [{ id: 'admin', cle: 'd218_pt_admin', label: 'Tableau de bord admin', icone: 'bouclier' as const, href: '/admin/manage' }] : []),
    ...ACTIONS_POINTS.profil,
  ];

  return (
    <div className="d218 min-h-screen px-5 pt-7 pb-24 md:p-8">
      <div className="max-w-3xl mx-auto space-y-8">
        <MenuPoints actions={actionsPoints} />

        {/* 218 — en-tête du profil (maquette re-3) : photo, nom serif, selfie vérifié · ville. */}
        <div className="flex items-center gap-5">
          <div className="relative shrink-0">
            <Avatar className="h-24 w-24 border border-[color:var(--sv-filet-fort)]">
              <AvatarImage src={photos[0] || ''} className="object-cover" />
              <AvatarFallback className="bg-[color:var(--sv-carte)] text-[color:var(--sv-gris)]">
                <Icone218 nom="camera" taille={24} />
              </AvatarFallback>
            </Avatar>
          </div>
          <div className="min-w-0">
            <h1 className="d218-titre !text-[34px] md:!text-[44px] truncate" data-testid={infosRencontre ? 'infos-rencontre-titre' : undefined}>
              {infosRencontre ? t('d218_infos_titre') : (displayName || 'Mon Profil')}
            </h1>
            <p className="d218-petit flex items-center gap-1.5 mt-1">
              <Icone218 nom="bouclier" taille={18} />
              <span>
                {userProfile?.selfieVerificationStatus === 'verified' ? t('profile_verified_aria') : t('d218_profil_selfie_non_verifie')}
                {city ? ` · ${city}` : ''}
              </span>
            </p>
          </div>
        </div>

        {infosRencontre && (
          <p className="d218-petit" data-testid="infos-rencontre-explication">{t('d218_infos_sous_titre')}</p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {infosRencontre ? (
            adresseEspace && (
              <a href={adresseEspace} className="d218-pilule-2" data-testid="infos-vers-espace">{t('d218_infos_vers_espace')}</a>
            )
          ) : (
          <button type="button" onClick={() => setEdition((e) => !e)} className="d218-pilule-2" aria-expanded={edition} data-testid="modifier-profil">
            {edition ? t('d218_profil_fermer_edition') : t('d218_profil_modifier')}
          </button>
          )}
          <button type="button" onClick={() => setPreviewOpen(true)} className="d218-pilule-2">
            {t('profile_preview_button')}
          </button>
        </div>
        {!profileComplete && (
          <p className="d218-petit">{t('d218_profil_completer')}</p>
        )}

        <Tabs defaultValue="profile" className="w-full">
          <TabsList className="grid w-full grid-cols-3 h-12 rounded-full bg-transparent border border-[color:var(--sv-filet-fort)] p-1 mb-6">
            <TabsTrigger value="profile" className="rounded-full text-xs sm:text-sm text-[color:var(--sv-gris)] data-[state=active]:bg-[color:var(--sv-papier)] data-[state=active]:text-[color:var(--sv-encre)]">
              {t('profile_tab_profile')}
            </TabsTrigger>
            <TabsTrigger value="referral" className="rounded-full text-xs sm:text-sm text-[color:var(--sv-gris)] data-[state=active]:bg-[color:var(--sv-papier)] data-[state=active]:text-[color:var(--sv-encre)]">
              {t('profile_tab_referral')}
            </TabsTrigger>
            <TabsTrigger value="privacy" className="rounded-full text-xs sm:text-sm text-[color:var(--sv-gris)] data-[state=active]:bg-[color:var(--sv-papier)] data-[state=active]:text-[color:var(--sv-encre)]">
              {t('profile_tab_privacy')}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="profile" className="space-y-6 mt-0">

        {/* 218 — résumé en 4 lignes (maquette re-3) */}
        <div className="d218-carte px-5 py-1">
          {resume.map((l) => (
            <div key={l.cle} className="d218-ligne">
              <span className="d218-petit">{l.cle}</span>
              <span className="text-right text-[15px] truncate">{l.valeur || '—'}</span>
            </div>
          ))}
        </div>

        {/* BUG #71 — SECTION INFOS PERSO + LIFESTYLE (taille, profession, religion,
            type de relation, alcool/tabac/etc.). Tout optionnel.
            BUG #82 — Wrappé dans Accordion : replié par défaut pour réduire la
            charge visuelle. L'utilisateur clique pour déplier et remplir. */}
        <Accordion type="single" collapsible className="d218-carte">
          <AccordionItem value="plus-sur-toi" className="border-0">
            <AccordionTrigger className="px-6 py-4 hover:no-underline hover:bg-white/5 rounded-xl">
              <div className="flex items-center gap-2 flex-1 text-left">
                <UserCircle className="h-5 w-5" />
                <div>
                  <p className="text-sm font-medium">{t('profile_more_about_you')}</p>
                  <p className="text-xs text-white/40 font-light mt-0.5">
                    {t('profile_more_about_you_subtitle')}
                  </p>
                </div>
              </div>
            </AccordionTrigger>
            <AccordionContent className="px-6 pb-6">
              <ProfileExtrasEditor
                value={profileExtras}
                onChange={setProfileExtras}
                disabled={isSaving}
              />
            </AccordionContent>
          </AccordionItem>
        </Accordion>



        {/* BUG #85 — Bannière "Vérifie ton profil" pour nouveaux utilisateurs
            (status not_started). Auto-hide si déjà verified/pending/rejected
            ou dismissé 24h. */}
        <UnverifiedBanner />

        {/* BUG #80 — Card Premium + quick actions Boost / Découvrir en haut */}
        <ProfilePremiumCard isPremium={!!userProfile?.isPremium} />

        {/* 218 — l'édition complète, repliée tant qu'on n'a pas touché « Modifier mon profil » */}
        {editionOuverte && (
          <div className="space-y-6" data-testid="edition-profil">

        {/* Médias du profil — drag-and-drop (photos + accroches audio/vidéo).
            Remplace l'ancienne grille Photos + les Cards Accroche : l'ordre est
            réordonnable et persisté (profileBlocksOrder). Les recorders
            audio/vidéo (montés plus bas) restent inchangés ; ils sont ouverts
            via les mini-cards / CTAs de l'arranger. */}
        <Card className="d218-carte">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Camera className="h-5 w-5" />
              {infosRencontre ? t('d218_infos_ordre_vocale') : t('arranger_title')}
            </CardTitle>
            <p className="text-xs text-gray-500">{infosRencontre ? t('d218_infos_ordre_vocale_sous_titre') : t('arranger_subtitle')}</p>
          </CardHeader>
          <CardContent>
            <input
              type="file"
              ref={fileInputRef}
              className="hidden"
              accept="image/*"
              onChange={handleImageUpload}
            />
            <ProfileMediaArranger
              uid={user?.uid || ''}
              photos={photos}
              onPhotosChange={setPhotos}
              voice={voicePromptData}
              videoUrl={videoPromptUrl}
              order={profileBlocksOrder}
              onOrderChange={setProfileBlocksOrder}
              onAddPhoto={() => fileInputRef.current?.click()}
              onRemovePhoto={(url) => setPhotos((prev) => prev.filter((p) => p !== url))}
              onEditVoice={() => setVoicePromptModalOpen(true)}
              onEditVideo={() => setVideoPromptModalOpen(true)}
              uploadingPhoto={uploadingPhoto}
              ordreEtVocaleSeulement={infosRencontre}
            />
          </CardContent>
        </Card>


        {/* SECTION INFOS */}
        <Card className="d218-carte">
          <CardHeader><CardTitle>{t('profile_about_section_title')}</CardTitle></CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <label className="text-sm text-gray-400">{t('profile_first_name_label')}</label>
              <Input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="bg-black/50 border-gray-700"
                placeholder={t('profile_first_name_placeholder')}
              />
            </div>
            {!infosRencontre && (<>
            <div className="space-y-2">
              <label className="text-sm text-gray-400">{t('profile_bio_label')}</label>
              <Textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="bg-black/50 border-gray-700 min-h-[100px]"
                placeholder={t('profile_bio_placeholder')}
                maxLength={300}
              />
              <p className="text-xs text-gray-600 text-right">{bio.length}/300</p>
            </div>
            <div className="space-y-2">
              <label className="text-sm text-gray-400">{t('profile_city_label')}</label>
              <div className="relative">
                <MapPin className="absolute left-3 top-3 h-4 w-4 text-gray-500" />
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-black/50 border border-gray-700 rounded-md text-white appearance-none"
                >
                  <option value="">{t('profile_city_placeholder')}</option>
                  {SWISS_CITIES.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
            </>)}
            {/* 273 lot 4 (consigne 299) — pays et région : seule entrée, listes ISO fermées. */}
            {user && (
              <PaysRegionProfil273
                t={t}
                uid={user.uid}
                paysProfil={userProfile?.countryCode}
                regionProfil={userProfile?.regionCode}
              />
            )}
            <div className="space-y-2">
              <label className="text-sm text-gray-400">{t('profile_gender_label')}</label>
              <div className="flex gap-2">
                {[
                  { id: 'female' as const, label: t('profile_gender_female') },
                  { id: 'male' as const, label: t('profile_gender_male') },
                  { id: 'other' as const, label: t('profile_gender_other') },
                ].map(g => (
                  <Badge
                    key={g.id}
                    onClick={() => setGender(g.id)}
                    className={`cursor-pointer px-4 py-2 text-sm border ${
                      gender === g.id
                        ? 'bg-[color:var(--sv-papier)] border-[color:var(--sv-papier)] text-[color:var(--sv-encre)]'
                        : 'bg-transparent border-[color:var(--sv-filet-fort)] text-[color:var(--sv-gris)] hover:border-[color:var(--sv-papier)]'
                    }`}
                  >
                    {g.label}
                  </Badge>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* SECTION SPORTS */}
        <Card className="d218-carte">
          <CardHeader>
            <CardTitle>{t('profile_sports_section_title')}</CardTitle>
            <p className="text-xs text-gray-500">{t('profile_sports_subtitle')}</p>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {AVAILABLE_SPORTS.map(sport => (
                <Badge
                  key={sport}
                  onClick={() => toggleSport(sport)}
                  className={`cursor-pointer px-4 py-2 text-sm border transition-all ${
                    selectedSports.includes(sport)
                      ? 'bg-[color:var(--sv-papier)] border-[color:var(--sv-papier)] text-[color:var(--sv-encre)]'
                      : 'bg-transparent border-[color:var(--sv-filet-fort)] text-[color:var(--sv-gris)] hover:border-[color:var(--sv-papier)]'
                  }`}
                >
                  {selectedSports.includes(sport) && <CheckCircle className="h-3 w-3 mr-1" />}
                  {sport}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* SECTION DANSE */}
        <Card className="d218-carte">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-light tracking-wide">{t('profile_dances_section_title')}</CardTitle>
            <p className="text-xs text-gray-500">{t('profile_dances_subtitle')}</p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {DANCE_STYLES.map(dance => (
                <Badge
                  key={dance.id}
                  onClick={() => toggleDance(dance.id)}
                  className={`cursor-pointer px-4 py-2 text-sm border transition-all ${
                    selectedDances.includes(dance.id)
                      ? 'bg-[color:var(--sv-papier)] border-[color:var(--sv-papier)] text-[color:var(--sv-encre)]'
                      : 'bg-transparent border-[color:var(--sv-filet-fort)] text-[color:var(--sv-gris)] hover:border-[color:var(--sv-papier)]'
                  }`}
                >
                  {dance.label}
                </Badge>
              ))}
            </div>

            {/* Niveau de danse (visible si au moins une danse sélectionnée)
                BUG #22 — flex gap-2 → grid grid-cols-3 pour distribution équitable
                sur mobile (chips text-sm + emoji débordaient 375px viewport). */}
            {selectedDances.length > 0 && (
              <div className="space-y-2 pt-2">
                <p className="text-sm text-gray-400">{t('profile_dance_level_label')}</p>
                <div className="grid grid-cols-3 gap-2">
                  {DANCE_LEVEL_OPTIONS.map(lvl => (
                    <Badge
                      key={lvl.id}
                      onClick={() => setDanceLevel(danceLevel === lvl.id ? '' : lvl.id)}
                      className={`cursor-pointer px-2 py-2 text-xs border transition-all flex items-center justify-center gap-1 min-w-0 ${
                        danceLevel === lvl.id
                          ? 'bg-[color:var(--sv-papier)] border-[color:var(--sv-papier)] text-[color:var(--sv-encre)]'
                          : 'bg-transparent border-[color:var(--sv-filet-fort)] text-[color:var(--sv-gris)] hover:border-[color:var(--sv-papier)]'
                      }`}
                    >
                      <span className="truncate">{lvl.label}</span>
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>


        {/* BUG #70 — SECTION 3 RÉPONSES PROFIL (style Hinge prompts).
            Affiche les 3 prompts répondus (lecture seule ici) + CTA vers
            /onboard/prompts qui réutilise le picker complet pour modifier.
            252 — en « Infos Rencontre », les phrases se modifient dans l'espace : section absente. */}
        {!infosRencontre && <Card className="d218-carte">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MessageSquareQuote className="h-5 w-5" />
              {t('profile_3_prompts_title')}
            </CardTitle>
            <p className="text-xs text-white/40 font-light mt-1">
              {t('profile_3_prompts_subtitle')}
            </p>
          </CardHeader>
          <CardContent>
            {userProfile?.profilePrompts && userProfile.profilePrompts.length > 0 ? (
              <div className="flex flex-col gap-3">
                {userProfile.profilePrompts.map((p, i) => (
                  <div
                    key={`${p.questionId}-${i}`}
                    className="rounded-lg border border-white/10 bg-zinc-950/60 p-3"
                  >
                    <p className="text-[11px] text-white/40 uppercase tracking-wider mb-1">
                      {p.question}
                    </p>
                    <p className="text-sm text-white font-medium leading-snug">
                      {p.answer}
                    </p>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={handleEditPrompts}
                  disabled={navigatingToPrompts || isSaving}
                  className="self-start d218-pilule-2 mt-2 disabled:opacity-50"
                >
                  {navigatingToPrompts ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  {t('profile_edit_prompts_button')}
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 py-6 text-center">
                <div className="w-12 h-12 rounded-full border border-[color:var(--sv-filet-fort)] flex items-center justify-center">
                  <Sparkles className="h-5 w-5" />
                </div>
                <p className="text-sm text-white/70 font-light">
                  Tu n&apos;as pas encore choisi tes 3 questions profil.
                </p>
                <button
                  type="button"
                  onClick={handleEditPrompts}
                  disabled={navigatingToPrompts || isSaving}
                  className="d218-pilule disabled:opacity-50"
                >
                  {navigatingToPrompts ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  {t('profile_complete_button')}
                </button>
              </div>
            )}
          </CardContent>
        </Card>}

          </div>
        )}
          </TabsContent>

          {/* ===== TAB 2 : PARRAINAGE (referral + créateur) ===== */}
          <TabsContent value="referral" className="space-y-6 mt-0">

        {/* SECTION PARRAINAGE & CRÉDITS */}
        <Card className="d218-carte">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Gift className="h-5 w-5" />
              Parrainage & Crédits
            </CardTitle>
            <p className="text-xs text-gray-500">{t('profile_invite_credits_title')}</p>
          </CardHeader>
          <CardContent className="space-y-5">
            {/* Crédits */}
            <div className="flex items-center justify-between p-4 bg-black/40 rounded-xl border border-white/5">
              <div className="flex items-center gap-3">
                <CreditCard className="h-5 w-5" />
                <span className="text-sm text-white/70">{t('profile_my_credits')}</span>
              </div>
              <span className="text-2xl font-light text-white">{userProfile?.credits ?? 0}</span>
            </div>

            {/* Code de parrainage */}
            <div className="space-y-2">
              <p className="text-sm text-white/50">Ton code de parrainage</p>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-12 bg-black/40 border border-white/10 rounded-xl flex items-center px-4">
                  <span className="text-white font-mono tracking-widest text-sm">
                    {userProfile?.referralCode || '—'}
                  </span>
                </div>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-12 w-12 rounded-full bg-transparent border-[color:var(--sv-filet-fort)] text-[color:var(--sv-papier)] hover:bg-white/5"
                  onClick={() => {
                    if (userProfile?.referralCode) {
                      navigator.clipboard.writeText(userProfile.referralCode);
                      toast({ title: 'Code copié !' });
                    }
                  }}
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* Lien de parrainage */}
            <div className="space-y-2">
              <p className="text-sm text-white/50">Ton lien d'invitation</p>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-12 bg-black/40 border border-white/10 rounded-xl flex items-center px-4 overflow-hidden">
                  <span className="text-white/60 text-xs truncate">
                    {userProfile?.referralCode
                      ? `spordateur.com/signup?ref=${userProfile.referralCode}`
                      : '—'}
                  </span>
                </div>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-12 w-12 rounded-full bg-transparent border-[color:var(--sv-filet-fort)] text-[color:var(--sv-papier)] hover:bg-white/5"
                  onClick={() => {
                    if (userProfile?.referralCode) {
                      navigator.clipboard.writeText(`https://spordateur.com/signup?ref=${userProfile.referralCode}`);
                      toast({ title: 'Lien copié !', description: 'Partage-le avec tes amis' });
                    }
                  }}
                >
                  <Copy className="h-4 w-4" />
                </Button>
                {userProfile?.referralCode && (
                  <QRCodeButton
                    url={`https://spordateur.com/signup?ref=${userProfile.referralCode}`}
                    label="Lien d'invitation"
                    code={userProfile.referralCode}
                    className="h-12 w-12 inline-flex items-center justify-center rounded-full border border-[color:var(--sv-filet-fort)] text-[color:var(--sv-papier)] hover:bg-white/5 transition active:scale-95"
                  />
                )}
              </div>
            </div>

            {/* Explication */}
            <div className="p-4 border border-[color:var(--sv-filet)] rounded-xl">
              <p className="text-xs text-white/50 leading-relaxed">
                Quand un ami s'inscrit avec ton lien et achète des crédits, tu reçois automatiquement <span className="font-medium text-[color:var(--sv-papier)]">{t('profile_one_free_credit')}</span> par achat.
              </p>
            </div>
          </CardContent>
        </Card>

        {/* SECTION DEVENIR CRÉATEUR */}
        <Card className="d218-carte">
          <CardContent className="p-6 flex flex-col md:flex-row items-center gap-4">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                <TrendingUp className="h-5 w-5" />
                <h3 className="text-base font-medium text-white">{t('profile_become_creator')}</h3>
              </div>
              <p className="text-xs text-white/40 leading-relaxed">
                Partage ton lien sur TikTok, Instagram ou avec tes amis. Gagne <span className="text-[color:var(--sv-papier)]">10% de commission</span> sur chaque achat généré.
              </p>
            </div>
            <Link
              href="/creator/dashboard"
              className="d218-pilule-2 w-full md:w-auto"
            >
              Mon dashboard
              <ArrowRight className="h-4 w-4" />
            </Link>
          </CardContent>
        </Card>

          </TabsContent>

          {/* ===== TAB 3 : CONFIDENTIALITÉ (IA opt-in, push notif, supprimer compte) ===== */}
          <TabsContent value="privacy" className="space-y-6 mt-0">

        {/* BUG #80 — Section Sécurité enrichie (selfie + liste rouge + filtre) */}
        <ProfileSafetySection profile={userProfile} />

        {/* SECTION CONFIDENTIALITÉ — Phase 8 sub-chantier 0 (commit 2/3) */}
        <Card className="bg-white/5 border-white/10">
          <CardHeader>
            <CardTitle className="text-base font-medium text-white flex items-center gap-2">
              <Shield className="h-4 w-4" />
              Confidentialité
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-start justify-between gap-4 py-2">
              <div className="flex-1 min-w-0">
                <label htmlFor="ai-opt-in-toggle" className="text-sm font-medium text-white cursor-pointer">
                  Suggestions IA dans le chat
                </label>
                <p className="text-xs text-white/40 mt-1 leading-relaxed">
                  Activées par défaut. Recevoir au maximum 1 suggestion d&apos;activité toutes les 72 h
                  dans les chats post-session, générée par Google Gemini Flash. Désactivable à tout moment.{' '}
                  <Link href="/privacy" className="d218-lien">
                    En savoir plus
                  </Link>
                  .
                </p>
              </div>
              <Switch
                id="ai-opt-in-toggle"
                checked={aiSuggestionsOptIn}
                onCheckedChange={handleAiOptInToggle}
                disabled={isAiOptInSaving}
                className="mt-1 data-[state=checked]:bg-[color:var(--sv-papier)] flex-shrink-0"
              />
            </div>

            {/* Phase 9 SC3 c3/5 — Push notifications opt-in (default-on) */}
            {user?.uid && (
              <div className="pt-2 border-t border-white/5">
                <PushOptInSwitch
                  uid={user.uid}
                  initialEnabled={userProfile?.pushNotificationsEnabled !== false}
                />
              </div>
            )}

            <div className="pt-2 border-t border-white/5">
              <p className="text-[11px] text-white/30 leading-relaxed">
                La modération automatisée des messages (filtres + IA) constitue une mesure de sécurité
                essentielle et n&apos;est pas désactivable individuellement.{' '}
                <Link href="/terms" className="text-white/50 hover:text-white/70 underline">
                  Voir CGU section 7.quater
                </Link>
                .
              </p>
            </div>

            {/* Phase 9 SC6 c3/4 — RGPD/nLPD Art. 17 droit à l'effacement */}
            <div className="pt-2 border-t border-white/5">
              <Link
                href="/profile/delete"
                className="inline-flex items-center gap-2 text-sm text-red-400 hover:text-red-300 underline"
              >
                Supprimer mon compte
              </Link>
              <p className="text-[11px] text-white/30 mt-1 leading-relaxed">
                Conformité RGPD Art. 17 / nLPD Art. 19 — délai de grâce 30 jours avant
                anonymisation définitive.
              </p>
            </div>
          </CardContent>
        </Card>

          </TabsContent>
        </Tabs>

        {/* ACTIONS */}
        <div className="flex justify-center md:justify-end mt-4">
          <Button
            onClick={handleSave}
            disabled={isSaving}
            className="d218-pilule"
          >
            {isSaving ? <Loader2 className="animate-spin mr-2 h-4 w-4" /> : <Save className="mr-2 h-4 w-4" />}
            {t('profile_save_button')}
          </Button>
        </div>

        {/* BUG #78 — Modal Aperçu du profil public. Construit un userProfile mock
            depuis les states courants du form (live preview), réutilise les composants
            publics (ProfilePromptsDisplay / ProfileStatsRow / ProfileInfoList). */}
        <ProfilePreviewModal
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          profile={{
            displayName,
            bio,
            city,
            gender,
            photoURL: photos[0] || '',
            photos,
            birthDate: userProfile?.birthDate,
            birthYear: (userProfile as { birthYear?: number } | null)?.birthYear,   // 287
            profileExtras,
            profilePrompts: userProfile?.profilePrompts,
            // BUG #109 — Aperçu live : passer aussi les champs voicePrompt depuis
            // le state local voicePromptData (mis à jour temps réel après save
            // via VoicePromptRecorder callbacks). Avant : ces 3 champs étaient
            // omis → l'aperçu n'affichait pas l'accroche même quand enregistrée.
            voicePromptUrl: voicePromptData.url,
            voicePromptQuestion: voicePromptData.question,
            voicePromptDuration: voicePromptData.duration,
            // Accroche vidéo (live preview) — additif.
            videoPromptUrl: videoPromptUrl,
            // Ordre des blocs médias (live preview).
            profileBlocksOrder: profileBlocksOrder,
            // Badge ✓ Vérifié dans l'aperçu (cohérent /profile/[uid])
            selfieVerificationStatus: userProfile?.selfieVerificationStatus,
          }}
          photos={photos}
          sports={[
            ...selectedSports.map((name) => ({ name, level: 'intermediate' as const })),
            ...selectedDances.map((danceId) => {
              const danceLevelMap: Record<string, 'beginner' | 'intermediate' | 'advanced'> = {
                debutant: 'beginner',
                intermediaire: 'intermediate',
                avance: 'advanced',
              };
              return {
                name: danceId,
                level: (danceLevel ? danceLevelMap[danceLevel] : 'beginner') as 'beginner' | 'intermediate' | 'advanced',
              };
            }),
          ]}
        />

        {/* DÉCONNEXION */}
        <button
          onClick={async () => {
            const { getAuth, signOut } = await import('firebase/auth');
            const auth = getAuth();
            await signOut(auth);
            window.location.href = '/';
          }}
          className="w-full flex items-center justify-center gap-2 h-12 rounded-xl border border-white/10 text-white/40 hover:text-red-400 hover:border-red-400/30 transition-all text-sm font-light tracking-wide"
        >
          <LogOut className="h-4 w-4" />
          Se déconnecter
        </button>

      </div>

      {/* BUG #104 — Modal cropper : ouvert quand croppingFile != null. */}
      <ProfileImageCropper
        file={croppingFile}
        onCropped={(croppedFile) => { void handleCroppedUpload(croppedFile); }}
        onCancel={() => setCroppingFile(null)}
      />

      {/* BUG #107 — Modal recorder accroche vocale. Écrit lui-même dans Firestore
          via les callbacks ; on synchronise juste le state local pour réactivité. */}
      {user && (
        <VoicePromptRecorder
          open={voicePromptModalOpen}
          onOpenChange={setVoicePromptModalOpen}
          uid={user.uid}
          current={voicePromptData}
          onSaved={(data) => setVoicePromptData(data)}
          onDeleted={() => setVoicePromptData({})}
        />
      )}

      {/* Modal recorder accroche vidéo (additif). Écrit lui-même dans Firestore
          via les callbacks ; on synchronise le state local pour réactivité. */}
      {user && (
        <VideoPromptRecorder
          open={videoPromptModalOpen}
          onOpenChange={setVideoPromptModalOpen}
          uid={user.uid}
          currentUrl={videoPromptUrl}
          onSaved={(url) => setVideoPromptUrl(url)}
          onDeleted={() => setVideoPromptUrl(undefined)}
        />
      )}
    </div>
  );
}
