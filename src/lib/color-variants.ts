import { StoreProduct } from '@/types/store';

const SPANISH_COLOR_HEX: Array<[RegExp, string]> = [
  [/negro|black/i, '#18181b'],
  [/blanco|white/i, '#f8fafc'],
  [/rojo|red/i, '#ef4444'],
  [/azul\s*marino|navy/i, '#1e3a8a'],
  [/celeste|sky/i, '#38bdf8'],
  [/azul|blue/i, '#2563eb'],
  [/turquesa|aqua|cian/i, '#06b6d4'],
  [/verde|green/i, '#16a34a'],
  [/amarillo|yellow/i, '#eab308'],
  [/dorado|oro|gold/i, '#d4a017'],
  [/naranja|orange/i, '#f97316'],
  [/fucsia|magenta/i, '#d946ef'],
  [/rosa|rosado|pink/i, '#ec4899'],
  [/violeta|morado|lila|purpura|purple/i, '#9333ea'],
  [/bordo|vino|burgundy/i, '#881337'],
  [/coral|salmon/i, '#fb7185'],
  [/marron|cafe|chocolate|brown/i, '#78350f'],
  [/beige|crema|arena|natural/i, '#e7d8c3'],
  [/plateado|plata|silver/i, '#cbd5e1'],
  [/gris|gray|grey/i, '#6b7280'],
  [/transparente|cristal|clear/i, '#e2e8f0']
];

export function resolveColorHex(colorName: string): string {
  for (const [pattern, hex] of SPANISH_COLOR_HEX) {
    if (pattern.test(colorName)) {
      return hex;
    }
  }
  return '#a855f7';
}

export interface ProductColorSummary {
  hasMultipleColors: boolean;
  count: number;
  colors: string[];
  swatches: string[];
}

export function getProductColorSummary(product: StoreProduct): ProductColorSummary {
  const variants = Array.isArray(product.product_variants) ? product.product_variants : [];
  const uniqueColors: string[] = [];
  const seen = new Set<string>();

  for (const v of variants) {
    const raw = (v.attribute_color || '').trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      uniqueColors.push(raw);
    }
  }

  if (uniqueColors.length >= 2) {
    return {
      hasMultipleColors: true,
      count: uniqueColors.length,
      colors: uniqueColors,
      swatches: uniqueColors.slice(0, 4).map(resolveColorHex)
    };
  }

  if (variants.length >= 2 || product.has_variants) {
    return {
      hasMultipleColors: true,
      count: Math.max(variants.length, 2),
      colors: uniqueColors,
      swatches: ['#ef4444', '#eab308', '#3b82f6', '#ec4899']
    };
  }

  return {
    hasMultipleColors: false,
    count: uniqueColors.length,
    colors: uniqueColors,
    swatches: []
  };
}
