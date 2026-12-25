'use client';
import { useEffect } from 'react';
import { demarrerCadre330 } from '@/lib/cadre330/cadre330';

/** 330 — dans le cadre de l'espace Afroboost seulement : signal « prête » et navigations au niveau de l'onglet. */
export default function Cadre330() {
  useEffect(() => demarrerCadre330(), []);
  return null;
}
