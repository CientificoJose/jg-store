import { StoreProduct } from '@/types/store';

/**
 * Calcula el número de semana ISO (1-53) y el año correspondiente para una fecha UTC.
 */
function getISOWeekSeed(date: Date = new Date()): number {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return d.getUTCFullYear() * 100 + weekNo;
}

/**
 * Generador pseudoaleatorio determinístico (Mulberry32) basado en semilla semanal.
 */
function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  const rng = createSeededRng(seed);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface WeeklyHomeShowcase {
  topProducts: StoreProduct[];
  featuredProduct: StoreProduct | null;
  bottomProducts: StoreProduct[];
  hasMoreBottom: boolean;
  remainingCount: number;
}

/**
 * Selecciona de forma determinística por semana:
 * - 5 productos para el bloque superior
 * - 1 producto destacado semanal al azar para el bloque central
 * - `bottomLimit` productos variados (priorizando distintas categorías al inicio) para el bloque inferior
 * Sin repetir productos entre secciones.
 */
export function pickWeeklyHomeShowcase(
  products: StoreProduct[],
  bottomLimit: number = 5,
  seedOverride?: number
): WeeklyHomeShowcase {
  if (!products || products.length === 0) {
    return {
      topProducts: [],
      featuredProduct: null,
      bottomProducts: [],
      hasMoreBottom: false,
      remainingCount: 0
    };
  }

  const seed = seedOverride && seedOverride > 0 ? seedOverride : getISOWeekSeed();

  // Filtrar productos válidos (con stock e imagen real)
  const validPool = products.filter(
    (p) => p.stock > 0 && p.image_url && !p.image_url.includes('sinfoto.png')
  );
  const sourcePool = validPool.length >= 11 ? validPool : products;

  const shuffled = seededShuffle(sourcePool, seed);
  const usedIds = new Set<string>();

  // 1. Bloque superior: 5 productos
  const topProducts = shuffled.slice(0, 5);
  topProducts.forEach((p) => usedIds.add(p.id));

  // 2. Producto destacado central: priorizar uno con variantes o buena info que no esté arriba
  const remainingForFeatured = shuffled.filter((p) => !usedIds.has(p.id));
  const withVariants = remainingForFeatured.filter(
    (p) => Array.isArray(p.product_variants) && p.product_variants.length > 1
  );
  const featuredProduct =
    withVariants[0] || remainingForFeatured[0] || shuffled[0] || null;

  if (featuredProduct) {
    usedIds.add(featuredProduct.id);
  }

  // 3. Bloque inferior: productos variados de distintas categorías
  const remainingForBottom = seededShuffle(
    shuffled.filter((p) => !usedIds.has(p.id)),
    seed + 7
  );

  const bottomProducts: StoreProduct[] = [];
  const usedCategories = new Set<string>();

  // Primera pasada: intentar 1 producto por categoría distinta para los primeros 5
  for (const p of remainingForBottom) {
    if (bottomProducts.length >= bottomLimit || bottomProducts.length >= 5) break;
    const catKey = p.category_slug || p.category_name || 'general';
    if (!usedCategories.has(catKey)) {
      bottomProducts.push(p);
      usedCategories.add(catKey);
      usedIds.add(p.id);
    }
  }

  // Segunda pasada: completar hasta bottomLimit
  if (bottomProducts.length < bottomLimit) {
    for (const p of remainingForBottom) {
      if (bottomProducts.length >= bottomLimit) break;
      if (!usedIds.has(p.id)) {
        bottomProducts.push(p);
        usedIds.add(p.id);
      }
    }
  }

  const remainingCount = Math.max(0, remainingForBottom.length - bottomProducts.length);

  return {
    topProducts,
    featuredProduct,
    bottomProducts,
    hasMoreBottom: remainingCount > 0,
    remainingCount
  };
}
