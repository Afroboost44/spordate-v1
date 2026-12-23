'use client';

/**
 * 273 lot 2 — Le glissé tactile de la carte SporDate, branché sur les MÊMES
 * fonctions que les boutons ✕ / ♥. Les boutons passent aussi par `partir()` :
 * la carte part avec la même animation, quel que soit le geste.
 *
 * Règles :
 *  - un toucher (< 8 px) reste un toucher : le lien de la photo vers la fiche marche ;
 *  - un geste vertical laisse défiler la page (touch-action: pan-y) ;
 *  - actions fermées (`bloque`) : rien ne bouge, rien n'est écrit ;
 *  - « réduire les animations » du téléphone : pas de rotation, départ immédiat ;
 *  - aucun setState inutile : les valeurs sont des nombres et des chaînes, et on
 *    compare avant d'écrire (pas de boucle de rendu).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import {
  decalageDepart,
  decisionGlisse,
  estGlisseHorizontal,
  DISTANCE_TOUCHER_PX,
  DUREE_DEPART_MS,
  type SensGlisse,
} from './glisser273';

type Phase = 'repos' | 'glisse' | 'depart';

export interface OptionsGlisser {
  /** Actions fermées : la carte ne bouge pas. */
  bloque: boolean;
  /** Clé du profil affiché : quand elle change, la nouvelle carte arrive au centre. */
  cle: string;
  onLike: () => Promise<void> | void;
  onPass: () => Promise<void> | void;
}

function lireReduit(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function useGlisserCarte273({ bloque, cle, onLike, onPass }: OptionsGlisser) {
  const [dx, setDx] = useState(0);
  const [phase, setPhase] = useState<Phase>('repos');
  const [reduit, setReduit] = useState(false);
  const depart = useRef<{ x: number; y: number; t: number; id: number } | null>(null);
  const dernier = useRef<{ x: number; t: number }>({ x: 0, t: 0 });
  const horizontal = useRef(false);
  const aGlisse = useRef(false);
  const enCours = useRef(false);
  const largeur = useRef(390);
  const actions = useRef({ onLike, onPass });
  actions.current = { onLike, onPass };

  useEffect(() => {
    setReduit(lireReduit());
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const suivre = () => setReduit((prev) => (prev === mq.matches ? prev : mq.matches));
    mq.addEventListener?.('change', suivre);
    return () => mq.removeEventListener?.('change', suivre);
  }, []);

  // Nouvelle carte : elle arrive au centre (et le geste précédent est oublié).
  useEffect(() => {
    enCours.current = false;
    depart.current = null;
    setDx((prev) => (prev === 0 ? prev : 0));
    setPhase((prev) => (prev === 'repos' ? prev : 'repos'));
  }, [cle]);

  const partir = useCallback(async (sens: SensGlisse) => {
    if (bloque || enCours.current) return;
    enCours.current = true;
    setPhase('depart');
    setDx(decalageDepart(sens, largeur.current));
    const duree = lireReduit() ? 0 : DUREE_DEPART_MS;
    if (duree > 0) await new Promise((r) => setTimeout(r, duree));
    try {
      if (sens === 'like') await actions.current.onLike();
      else await actions.current.onPass();
    } finally {
      // Si le profil n'a pas changé (action refusée), la carte revient au centre.
      enCours.current = false;
      setPhase('repos');
      setDx(0);
    }
  }, [bloque]);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (bloque || enCours.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    largeur.current = e.currentTarget.getBoundingClientRect().width || largeur.current;
    depart.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId };
    dernier.current = { x: e.clientX, t: e.timeStamp };
    horizontal.current = false;
    aGlisse.current = false;
  }, [bloque]);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const d = depart.current;
    if (!d || d.id !== e.pointerId || enCours.current) return;
    const mx = e.clientX - d.x;
    const my = e.clientY - d.y;
    if (!horizontal.current) {
      if (estGlisseHorizontal(mx, my)) {
        horizontal.current = true;
        aGlisse.current = true;
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* navigateur ancien */ }
        setPhase('glisse');
      } else if (Math.abs(my) > DISTANCE_TOUCHER_PX) {
        depart.current = null; // geste vertical : la page défile
        return;
      } else {
        return;
      }
    }
    dernier.current = { x: e.clientX, t: e.timeStamp };
    setDx(mx);
  }, []);

  const terminer = useCallback((e: React.PointerEvent<HTMLElement>, annule: boolean) => {
    const d = depart.current;
    depart.current = null;
    if (!d || d.id !== e.pointerId || !horizontal.current) return;
    horizontal.current = false;
    const mx = e.clientX - d.x;
    const dt = Math.max(1, e.timeStamp - dernier.current.t);
    const vitesse = (e.clientX - dernier.current.x) / dt || mx / Math.max(1, e.timeStamp - d.t);
    const sens = annule ? null : decisionGlisse({ dx: mx, vitesse, bloque });
    if (sens) { void partir(sens); return; }
    setPhase('repos');
    setDx(0);
  }, [bloque, partir]);

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLElement>) => terminer(e, false), [terminer]);
  const onPointerCancel = useCallback((e: React.PointerEvent<HTMLElement>) => terminer(e, true), [terminer]);

  // Après un glissé, le « clic » qui suit ne doit pas ouvrir la fiche du profil.
  const onClickCapture = useCallback((e: React.MouseEvent<HTMLElement>) => {
    if (aGlisse.current) {
      aGlisse.current = false;
      e.preventDefault();
      e.stopPropagation();
    }
  }, []);

  // Souris : sans ceci, le navigateur lance le glisser-déposer natif de la photo / du lien
  // et annule le geste (pointercancel) dès les premiers pixels.
  const onDragStart = useCallback((e: React.DragEvent<HTMLElement>) => { e.preventDefault(); }, []);

  return {
    dx,
    phase,
    reduit,
    partir,
    gestes: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onClickCapture, onDragStart },
  };
}
