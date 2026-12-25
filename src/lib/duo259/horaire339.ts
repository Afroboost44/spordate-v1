/**
 * 339 (retour Cowork 25/12) — deux cours peuvent porter le même nom (« Cours à l'unité ») : la carte affiche en plus
 * son RYTHME, tiré de ses vraies dates (aucune donnée changée) : « Chaque mercredi · 18:45 », sinon la 1re date.
 */
export interface Occ339 { occ: string; libelle?: string }

/** PURE — jour (0 = dimanche … 6 = samedi) et heure « HH:MM » d'une séance « AAAA-MM-JJTHH:MM:SS », sinon null. */
export function jourHeure339(occ: string): { jour: number; heure: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(occ || ''));
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime())) return null;
  return { jour: d.getUTCDay(), heure: `${m[4]}:${m[5]}` };
}

/** PURE — le rythme d'un cours : hebdomadaire (≥ 2 dates, même jour et même heure) ou la 1re date seule. */
export function rythme339(dates: readonly Occ339[]): { type: 'hebdo'; jour: number; heure: string } | { type: 'date'; libelle: string } | null {
  const l = (dates || []).map((d) => jourHeure339(d.occ));
  if (l.length >= 2 && l.every((x) => x && x.jour === l[0]!.jour && x.heure === l[0]!.heure)) return { type: 'hebdo', jour: l[0]!.jour, heure: l[0]!.heure };
  const lib = (dates || [])[0]?.libelle;
  return lib ? { type: 'date', libelle: lib } : null;
}
