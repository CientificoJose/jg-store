import { NextRequest, NextResponse } from 'next/server';
import { INITIAL_PRODUCTS } from '@/constants/initial-catalog';
import { StoreProduct } from '@/types/store';

const DEFAULT_SUPABASE_URL = 'https://jg-store-bd.press-cloud.com';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpYXQiOjE3ODkwNTU2NzQsImV4cCI6MTg5MzQ1NjAwMCwicm9sZSI6ImFub24iLCJpc3MiOiJzdXBhYmFzZSJ9.MHnaK-G4RLBfaybcOR7IOVsRj6WK5of1v3xooRJAObc';

const SUPABASE_URL = (
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  process.env.SUPABASE_PUBLIC_URL ||
  (process.env.SUPABASE_HOST ? `https://${process.env.SUPABASE_HOST}` : DEFAULT_SUPABASE_URL)
).replace(/^http:\/\//i, 'https://');

const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;

// Minimal columns needed for the wholesale catalog cards & filters (no description)
const WHOLESALE_SELECT =
  'id,sku,name,category_slug,category_name,retail_price,wholesale_price,min_wholesale_qty,stock,image_url,brand,supplier_code,product_variants(id,attribute_color)';

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const DEFAULT_LIMIT = 24;

type SortOptionV2 = 'discount_desc' | 'price_asc' | 'price_desc' | 'name_asc';

interface CachedCatalog {
  items: StoreProduct[];
  ts: number;
}

const globalForWholesale = globalThis as unknown as {
  __wholesaleCatalogCache?: CachedCatalog;
  __wholesaleCatalogInflight?: Promise<StoreProduct[]>;
};

function normalizeImageUrl(url?: string | null): string {
  if (!url) {
    return 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80';
  }
  return url.replace('http://jg-store-bd.press-cloud.com', 'https://jg-store-bd.press-cloud.com');
}

function getDiscountPct(product: StoreProduct): number {
  if (!product.retail_price || product.retail_price <= 0) return 0;
  return Math.max(
    0,
    Math.round(((product.retail_price - product.wholesale_price) / product.retail_price) * 100)
  );
}

async function loadInStockCatalog(): Promise<StoreProduct[]> {
  const cached = globalForWholesale.__wholesaleCatalogCache;
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.items;
  }

  if (globalForWholesale.__wholesaleCatalogInflight) {
    return globalForWholesale.__wholesaleCatalogInflight;
  }

  const promise = (async (): Promise<StoreProduct[]> => {
    try {
      const baseUrl = `${SUPABASE_URL}/rest/v1/products?select=${WHOLESALE_SELECT}&stock=gt.0&order=id.asc`;
      const headRes = await fetch(baseUrl, {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          Range: '0-999',
          Prefer: 'count=exact'
        },
        cache: 'no-store'
      });

      if (!headRes.ok) {
        return INITIAL_PRODUCTS.filter((p) => p.stock > 0);
      }

      const firstBatch = await headRes.json();
      const allRows: any[] = Array.isArray(firstBatch) ? [...firstBatch] : [];

      const cr = headRes.headers.get('content-range');
      const totalInDb = cr ? parseInt(cr.split('/')[1], 10) : allRows.length;

      if (totalInDb > 1000) {
        const numBatches = Math.ceil(totalInDb / 1000);
        const batchPromises: Promise<any[]>[] = [];
        for (let i = 1; i < numBatches; i++) {
          const from = i * 1000;
          const to = from + 999;
          batchPromises.push(
            fetch(baseUrl, {
              headers: {
                apikey: SUPABASE_ANON_KEY,
                Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
                Range: `${from}-${to}`
              },
              cache: 'no-store'
            }).then((r) => (r.ok ? r.json() : []))
          );
        }
        const remaining = await Promise.all(batchPromises);
        for (const batch of remaining) {
          if (Array.isArray(batch)) allRows.push(...batch);
        }
      }

      const normalized: StoreProduct[] = allRows.map((item) => {
        const img = normalizeImageUrl(item.image_url);
        return {
          id: String(item.id),
          sku: item.sku || `JG-${item.id}`,
          name: item.name,
          description: '',
          category_slug: item.category_slug,
          category_name: item.category_name,
          retail_price: Number(item.retail_price),
          wholesale_price: Number(item.wholesale_price),
          supplier_code: item.supplier_code,
          min_wholesale_qty: Number(item.min_wholesale_qty || 6),
          stock: Number(item.stock || 0),
          image_url: img,
          images: [img],
          has_variants: Array.isArray(item.product_variants) && item.product_variants.length > 0,
          product_variants: Array.isArray(item.product_variants) ? item.product_variants : [],
          unit: 'unidad',
          brand:
            !item.brand || /coronel/i.test(String(item.brand))
              ? 'JG Selección'
              : String(item.brand).trim()
        };
      });

      globalForWholesale.__wholesaleCatalogCache = {
        items: normalized,
        ts: Date.now()
      };

      return normalized;
    } catch {
      return INITIAL_PRODUCTS.filter((p) => p.stock > 0);
    } finally {
      globalForWholesale.__wholesaleCatalogInflight = undefined;
    }
  })();

  globalForWholesale.__wholesaleCatalogInflight = promise;
  return promise;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const category = searchParams.get('category') || 'all';
  const brand = searchParams.get('brand') || 'all';
  const search = (searchParams.get('q') || '').trim().toLowerCase();
  const sort = (searchParams.get('sort') as SortOptionV2) || 'discount_desc';
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
  const limit = Math.min(48, Math.max(1, parseInt(searchParams.get('limit') || String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT));

  if (searchParams.get('refresh') === '1') {
    globalForWholesale.__wholesaleCatalogCache = undefined;
  }

  const allItems = await loadInStockCatalog();

  // Compute category counts and available brands from the in-stock catalog
  const categoryCounts: Record<string, number> = {};
  const brandSet = new Set<string>();

  for (const p of allItems) {
    categoryCounts[p.category_slug] = (categoryCounts[p.category_slug] || 0) + 1;
    if ((category === 'all' || p.category_slug === category) && p.brand) {
      brandSet.add(p.brand);
    }
  }

  const filtered = allItems.filter((p) => {
    if (category !== 'all' && p.category_slug !== category) return false;
    if (brand !== 'all' && (p.brand || '') !== brand) return false;
    if (search) {
      const haystack = `${p.name} ${p.sku} ${p.supplier_code || ''} ${p.brand || ''} ${p.category_name}`.toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (sort === 'discount_desc') return getDiscountPct(b) - getDiscountPct(a);
    if (sort === 'price_asc') return a.wholesale_price - b.wholesale_price;
    if (sort === 'price_desc') return b.wholesale_price - a.wholesale_price;
    return a.name.localeCompare(b.name);
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  const items = filtered.slice(start, start + limit);

  return NextResponse.json(
    {
      items,
      total,
      totalInStock: allItems.length,
      page: safePage,
      totalPages,
      brands: Array.from(brandSet).sort((a, b) => a.localeCompare(b)),
      categoryCounts
    },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300'
      }
    }
  );
}
