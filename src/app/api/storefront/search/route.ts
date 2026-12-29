import { NextRequest, NextResponse } from 'next/server';
import { INITIAL_PRODUCTS } from '@/constants/initial-catalog';
import { performSmartSearch, SearchMatchMetadata } from '@/lib/search-engine';
import { ProductSortOption, StoreProduct } from '@/types/store';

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

// Lightweight columns for fast search & card rendering (excludes description)
const SEARCH_SELECT =
  'id,sku,name,category_slug,category_name,subcategory_slug,subcategory_name,sub_subcategory_slug,sub_subcategory_name,retail_price,wholesale_price,min_wholesale_qty,stock,image_url,unit,brand,featured,is_seasonal,tags,supplier_code,product_variants(id,attribute_color)';

const CACHE_TTL_MS = 5 * 60 * 1000;

interface CachedSearchCatalog {
  items: StoreProduct[];
  ts: number;
}

const globalForSearch = globalThis as unknown as {
  __storefrontSearchCache?: CachedSearchCatalog;
  __storefrontSearchInflight?: Promise<StoreProduct[]>;
};

function normalizeImageUrl(url?: string | null): string {
  if (!url) {
    return 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80';
  }
  return url.replace('http://jg-store-bd.press-cloud.com', 'https://jg-store-bd.press-cloud.com');
}

async function loadSearchCatalog(): Promise<StoreProduct[]> {
  const cached = globalForSearch.__storefrontSearchCache;
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.items;
  }

  if (globalForSearch.__storefrontSearchInflight) {
    return globalForSearch.__storefrontSearchInflight;
  }

  const promise = (async (): Promise<StoreProduct[]> => {
    try {
      const baseUrl = `${SUPABASE_URL}/rest/v1/products?select=${SEARCH_SELECT}&order=id.asc`;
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
        return [...INITIAL_PRODUCTS];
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
          subcategory_slug: item.subcategory_slug,
          subcategory_name: item.subcategory_name,
          sub_subcategory_slug: item.sub_subcategory_slug,
          sub_subcategory_name: item.sub_subcategory_name,
          retail_price: Number(item.retail_price),
          wholesale_price: Number(item.wholesale_price),
          supplier_code: item.supplier_code,
          min_wholesale_qty: Number(item.min_wholesale_qty || 6),
          stock: Number(item.stock || 0),
          image_url: img,
          images: [img],
          has_variants: Array.isArray(item.product_variants) && item.product_variants.length > 0,
          product_variants: Array.isArray(item.product_variants) ? item.product_variants : [],
          unit: item.unit || 'unidad',
          brand:
            !item.brand || /coronel/i.test(String(item.brand))
              ? 'JG Selección'
              : String(item.brand).trim(),
          featured: Boolean(item.featured),
          is_seasonal: Boolean(item.is_seasonal),
          tags: Array.isArray(item.tags)
            ? item.tags.map((t: any) =>
                typeof t === 'string' && /coronel/i.test(t) ? 'JG Selección' : t
              )
            : []
        };
      });

      globalForSearch.__storefrontSearchCache = {
        items: normalized,
        ts: Date.now()
      };

      return normalized;
    } catch {
      return [...INITIAL_PRODUCTS];
    } finally {
      globalForSearch.__storefrontSearchInflight = undefined;
    }
  })();

  globalForSearch.__storefrontSearchInflight = promise;
  return promise;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const q = (searchParams.get('q') || '').trim();
  const category = searchParams.get('category') || 'all';
  const subcategory = searchParams.get('subcategory') || 'all';
  const sort = (searchParams.get('sort') as ProductSortOption) || 'popular';
  const onlyInStock = searchParams.get('onlyInStock') === 'true';
  const limit = Math.min(80, Math.max(1, parseInt(searchParams.get('limit') || '48', 10) || 48));

  const allItems = await loadSearchCatalog();

  let pool = allItems;
  if (category && category !== 'all') {
    pool = pool.filter((p) => p.category_slug === category);
  }
  if (subcategory && subcategory !== 'all') {
    pool = pool.filter((p) => p.subcategory_slug === subcategory);
  }

  let results: StoreProduct[] = pool;
  let searchMetadata: SearchMatchMetadata | undefined;

  if (q) {
    let smartRes = performSmartSearch(pool, q);
    if (smartRes.products.length === 0 && (category !== 'all' || subcategory !== 'all')) {
      smartRes = performSmartSearch(allItems, q);
    }
    results = smartRes.products;
    searchMetadata = smartRes.metadata;
  }

  if (onlyInStock) {
    results = results.filter((p) => p.stock > 0);
  }

  if (!q) {
    switch (sort) {
      case 'price_asc':
        results = [...results].sort((a, b) => a.retail_price - b.retail_price);
        break;
      case 'price_desc':
        results = [...results].sort((a, b) => b.retail_price - a.retail_price);
        break;
      case 'wholesale_discount':
        results = [...results].sort((a, b) => {
          const discA = (a.retail_price - a.wholesale_price) / (a.retail_price || 1);
          const discB = (b.retail_price - b.wholesale_price) / (b.retail_price || 1);
          return discB - discA;
        });
        break;
      case 'name_asc':
        results = [...results].sort((a, b) => a.name.localeCompare(b.name));
        break;
      case 'popular':
      default:
        results = [...results].sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
        break;
    }
  } else if (sort !== 'popular') {
    // Keep relevance order for 'popular', otherwise apply requested sort
    switch (sort) {
      case 'price_asc':
        results = [...results].sort((a, b) => a.retail_price - b.retail_price);
        break;
      case 'price_desc':
        results = [...results].sort((a, b) => b.retail_price - a.retail_price);
        break;
      case 'wholesale_discount':
        results = [...results].sort((a, b) => {
          const discA = (a.retail_price - a.wholesale_price) / (a.retail_price || 1);
          const discB = (b.retail_price - b.wholesale_price) / (b.retail_price || 1);
          return discB - discA;
        });
        break;
      case 'name_asc':
        results = [...results].sort((a, b) => a.name.localeCompare(b.name));
        break;
    }
  }

  return NextResponse.json(
    {
      products: results.slice(0, limit),
      total: results.length,
      searchMetadata
    },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300'
      }
    }
  );
}
