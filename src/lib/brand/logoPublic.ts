/**
 * 338 — L'ADRESSE DU LOGO IMPORTÉ, ET RIEN D'AUTRE. Lue par l'espace membre d'Afroboost (GET /api/marque, public) pour
 * que le logo SporDate de l'espace suive le réglage « Logos du site » (spordateur.com/admin/manage → Site).
 * Seule une adresse https de Firebase Storage sort ; tout le reste (autres champs, autre hôte, texte libre) -> null.
 */
import type { BrandLogos } from '@/lib/brand/generateLogos';

const HOTE_AUTORISE = 'firebasestorage.googleapis.com';

function adresseSure(u: unknown): string | null {
  if (typeof u !== 'string' || u.length > 1000) return null;
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && url.hostname === HOTE_AUTORISE ? url.toString() : null;
  } catch { return null; }
}

/**
 * La silhouette monochrome générée (blanche, fond TRANSPARENT : sert de masque), sinon le logo source importé.
 * Jamais les variantes à fond noir incrusté (icon512…) : elles donneraient un carré plein. null si rien d'importé.
 */
export function adresseLogoPublique(brand: BrandLogos | null | undefined): string | null {
  if (!brand || typeof brand !== 'object') return null;
  return adresseSure(brand.monochrome512Url) || adresseSure(brand.sourceUrl);
}
