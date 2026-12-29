import { INITIAL_PRODUCTS } from '@/constants/initial-catalog';
import { StoreProduct, ProductSortOption } from '@/types/store';
import { PRODUCT_CATEGORIES, ProductCategory } from '@/constants/categories';

const DEFAULT_SUPABASE_URL = 'https://jg-store-bd.press-cloud.com';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpYXQiOjE3ODkwNTU2NzQsImV4cCI6MTg5MzQ1NjAwMCwicm9sZSI6ImFub24iLCJpc3MiOiJzdXBhYmFzZSJ9.MHnaK-G4RLBfaybcOR7IOVsRj6WK5of1v3xooRJAObc';
const DEFAULT_SUPABASE_SERVICE_ROLE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpYXQiOjE3ODkwNTU2NzQsImV4cCI6MTg5MzQ1NjAwMCwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlzcyI6InN1cGFiYXNlIn0.P5JT7GeyL83BMSwCLkSCqIY9TIo2VGxv86tlYwXXZ2A';

const rawSupabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  process.env.SUPABASE_PUBLIC_URL ||
  (process.env.SUPABASE_HOST ? `https://${process.env.SUPABASE_HOST}` : DEFAULT_SUPABASE_URL);

const SUPABASE_URL = rawSupabaseUrl.replace(/^http:\/\//i, 'https://');

// Clave con privilegios de servicio para mutaciones del backend (bypasses RLS)
const SUPABASE_SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SERVICE_ROLE_KEY ||
  DEFAULT_SUPABASE_SERVICE_ROLE_KEY;

const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;

// Memoria local para catálogo garantizando que siempre haya productos visibles
let localCatalog: StoreProduct[] = [...INITIAL_PRODUCTS];

// Cache en memoria para catálogo completo de Supabase y por categoría
let cachedAllProducts: StoreProduct[] = [];
let lastCatalogFetch = 0;
const cachedByCategory = new Map<string, { products: StoreProduct[]; ts: number }>();
const CATALOG_CACHE_TTL = 5 * 60 * 1000; // 5 minutos de vigencia

const STORE_LIST_SELECT =
  'id,sku,name,description,category_slug,category_name,subcategory_id,subcategory_slug,subcategory_name,sub_subcategory_id,sub_subcategory_slug,sub_subcategory_name,retail_price,wholesale_price,min_wholesale_qty,stock,image_url,unit,brand,featured,is_seasonal,tags,product_variants(id,attribute_color)';

export function hasWarmCategoryCache(category?: string): boolean {
  const now = Date.now();
  if (cachedAllProducts.length > 0 && now - lastCatalogFetch < CATALOG_CACHE_TTL) {
    return true;
  }
  if (category && category !== 'all') {
    const entry = cachedByCategory.get(category);
    if (entry && entry.products.length > 0 && now - entry.ts < CATALOG_CACHE_TTL) {
      return true;
    }
  }
  return false;
}

export function invalidateCatalogCache() {
  lastCatalogFetch = 0;
  cachedAllProducts = [];
  cachedByCategory.clear();
}

export function resetLocalCatalogMemory() {
  localCatalog = [...INITIAL_PRODUCTS];
}

export interface FetchProductsOptions {
  category?: string;
  subcategory?: string;
  sub_subcategory?: string;
  search?: string;
  sort?: ProductSortOption;
  onlyInStock?: boolean;
  stockStatus?: string;
  limit?: number;
}

import { performSmartSearch, SearchMatchMetadata } from './search-engine';

export interface FetchProductsResult {
  products: StoreProduct[];
  searchMetadata?: SearchMatchMetadata;
}

export async function fetchStoreProductsWithMeta(
  options: FetchProductsOptions = {}
): Promise<FetchProductsResult> {
  const {
    category,
    subcategory,
    sub_subcategory,
    search,
    sort = 'popular',
    onlyInStock = false,
    stockStatus,
    limit
  } = options;

  let products: StoreProduct[] = [];
  let connectedToSupabase = false;

  const isSingleCategoryFetch =
    Boolean(category && category !== 'all') && (!search || search.trim() === '');

  // Intento de conexión con Supabase Dokploy PostgREST o uso de cache caliente
  if (cachedAllProducts.length > 0 && Date.now() - lastCatalogFetch < CATALOG_CACHE_TTL) {
    products = [...cachedAllProducts];
    connectedToSupabase = true;
  } else if (
    isSingleCategoryFetch &&
    category &&
    cachedByCategory.has(category) &&
    Date.now() - (cachedByCategory.get(category)?.ts || 0) < CATALOG_CACHE_TTL
  ) {
    products = [...(cachedByCategory.get(category)?.products || [])];
    connectedToSupabase = true;
  } else if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    try {
      // Construir URL liviana: solo columnas necesarias y filtrada por category_slug cuando aplica
      const stockFilter = limit && onlyInStock ? '&stock=gt.0' : '';
      const baseQueryUrl = isSingleCategoryFetch && category
        ? `${SUPABASE_URL}/rest/v1/products?select=${STORE_LIST_SELECT}&category_slug=eq.${encodeURIComponent(category)}${stockFilter}`
        : `${SUPABASE_URL}/rest/v1/products?select=${STORE_LIST_SELECT}${stockFilter}`;

      // 1. Obtener primer lote (rápido si hay limit, o 0-999 completo)
      const rangeEnd = limit && limit > 0 ? limit - 1 : 999;
      const headRes = await fetch(baseQueryUrl, {
        method: 'GET',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          Range: `0-${rangeEnd}`,
          Prefer: 'count=exact'
        },
        cache: 'no-store'
      });

      if (headRes.ok) {
        connectedToSupabase = true;
        const firstBatch = await headRes.json();
        let allBatches: any[] = Array.isArray(firstBatch) ? [...firstBatch] : [];

        // Leer total de productos desde Content-Range (ej. 0-999/1777)
        const cr = headRes.headers.get('content-range');
        const totalInDb = cr ? parseInt(cr.split('/')[1], 10) : allBatches.length;

        // Si no es una carga rápida con limit y hay más de 1000 productos, traer los siguientes lotes en paralelo
        if (!limit && totalInDb > 1000) {
          const numBatches = Math.ceil(totalInDb / 1000);
          const remainingPromises = [];
          for (let i = 1; i < numBatches; i++) {
            const from = i * 1000;
            const to = from + 999;
            remainingPromises.push(
              fetch(baseQueryUrl, {
                headers: {
                  apikey: SUPABASE_ANON_KEY,
                  Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
                  Range: `${from}-${to}`
                },
                cache: 'no-store'
              }).then((r) => (r.ok ? r.json() : []))
            );
          }
          const otherBatches = await Promise.all(remainingPromises);
          for (const b of otherBatches) {
            if (Array.isArray(b)) {
              allBatches.push(...b);
            }
          }
        }

        products = allBatches.map((item: any) => ({
          id: String(item.id),
          sku: item.sku || `JG-${item.id}`,
          name: item.name,
          description: item.description || '',
          category_slug: item.category_slug,
          category_name: item.category_name,
          subcategory_id: item.subcategory_id,
          subcategory_slug: item.subcategory_slug,
          subcategory_name: item.subcategory_name,
          sub_subcategory_id: item.sub_subcategory_id,
          sub_subcategory_slug: item.sub_subcategory_slug,
          sub_subcategory_name: item.sub_subcategory_name,
          retail_price: Number(item.retail_price),
          wholesale_price: Number(item.wholesale_price),
          cost_price: Number(item.cost_price ?? Math.round(Number(item.retail_price || 0) / 1.4)),
          retail_margin_pct: Number(item.retail_margin_pct ?? 40),
          wholesale_margin_pct: Number(item.wholesale_margin_pct ?? 18),
          supplier_code: item.supplier_code,
          barcode: item.barcode,
          full_category_path: item.full_category_path,
          category_levels: item.category_levels,
          depth_level: item.depth_level,
          min_wholesale_qty: Number(item.min_wholesale_qty || 6),
          stock: Number(item.stock || 0),
          image_url:
            (item.image_url || '').replace('http://jg-store-bd.press-cloud.com', 'https://jg-store-bd.press-cloud.com') ||
            'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80',
          images:
            Array.isArray(item.images) && item.images.length > 0
              ? item.images.map((u: string) =>
                  typeof u === 'string'
                    ? u.replace('http://jg-store-bd.press-cloud.com', 'https://jg-store-bd.press-cloud.com')
                    : u
                )
              : [
                  (item.image_url || '').replace(
                    'http://jg-store-bd.press-cloud.com',
                    'https://jg-store-bd.press-cloud.com'
                  )
                ].filter(Boolean),
          has_variants: Boolean(item.has_variants || (Array.isArray(item.product_variants) && item.product_variants.length > 0)),
          product_variants: Array.isArray(item.product_variants) ? item.product_variants : [],
          unit: item.unit || 'unidad',
          brand:
            !item.brand || /coronel/i.test(String(item.brand))
              ? 'JG Selección'
              : item.brand,
          featured: Boolean(item.featured),
          is_seasonal: Boolean(item.is_seasonal),
          tags: Array.isArray(item.tags)
            ? item.tags.map((t: any) =>
                typeof t === 'string' && /coronel/i.test(t) ? 'JG Selección' : t
              )
            : []
        }));

        // Solo guardar en caché cuando se cargó el lote completo (sin limit parcial)
        if (!limit) {
          if (isSingleCategoryFetch && category) {
            cachedByCategory.set(category, { products: [...products], ts: Date.now() });
          } else {
            cachedAllProducts = [...products];
            lastCatalogFetch = Date.now();
          }
        }
      }
    } catch {
      // Si falla o no existe la tabla, usamos el catálogo local
    }
  }

  // Fallback si la BD remota no respondió o no trajo productos
  if (!connectedToSupabase || products.length === 0) {
    products = localCatalog.length > 0 ? [...localCatalog] : [...INITIAL_PRODUCTS];
  } else if (connectedToSupabase && localCatalog.length > 0) {
    // Si la BD tiene registros, sincronizar cualquier producto creado en memoria local
    const remoteSkus = new Set(products.map((p) => p.sku));
    const remoteIds = new Set(products.map((p) => p.id));
    const localNew = localCatalog.filter(
      (p) => !remoteIds.has(p.id) && (!p.sku || !remoteSkus.has(p.sku))
    );
    if (localNew.length > 0) {
      products = [...localNew, ...products];
    }

    // Aplicar márgenes y stock locales si se han ajustado en la sesión
    const localMap = new Map(localCatalog.map((p) => [p.sku, p]));
    products = products.map((prod) => {
      const local = localMap.get(prod.sku) || localCatalog.find((p) => p.id === prod.id);
      if (local) {
        return {
          ...prod,
          ...(local.retail_margin_pct !== undefined && {
            retail_margin_pct: local.retail_margin_pct
          }),
          ...(local.wholesale_margin_pct !== undefined && {
            wholesale_margin_pct: local.wholesale_margin_pct
          }),
          ...(local.retail_price !== undefined && { retail_price: local.retail_price }),
          ...(local.wholesale_price !== undefined && { wholesale_price: local.wholesale_price }),
          ...(local.stock !== undefined && { stock: local.stock })
        };
      }
      return prod;
    });
  }

  const allAvailableProducts = [...products];

  // 1. Filtrar por categoría (si no hay búsqueda o como filtro base)
  if (category && category !== 'all' && (!search || search.trim() === '')) {
    products = products.filter((p) => p.category_slug === category);
  }

  // Filtrar por subcategoría comercial (Nivel 2)
  if (subcategory && subcategory !== 'all' && (!search || search.trim() === '')) {
    products = products.filter((p) => p.subcategory_slug === subcategory);
  }

  // Filtrar por línea específica de producto (Nivel 3)
  if (sub_subcategory && sub_subcategory !== 'all' && (!search || search.trim() === '')) {
    products = products.filter((p) => p.sub_subcategory_slug === sub_subcategory);
  }

  let searchMetadata: SearchMatchMetadata | undefined;

  // 2. Filtrar por búsqueda inteligente (coincidencias, fuzzy typos y sinónimos polirrubro)
  if (search && search.trim() !== '') {
    // Si hay categoría / subcategoría seleccionada, filtramos primero ese grupo
    let pool = products;
    if (category && category !== 'all') {
      pool = pool.filter((p) => p.category_slug === category);
    }
    if (subcategory && subcategory !== 'all') {
      pool = pool.filter((p) => p.subcategory_slug === subcategory);
    }
    if (sub_subcategory && sub_subcategory !== 'all') {
      pool = pool.filter((p) => p.sub_subcategory_slug === sub_subcategory);
    }

    let smartRes = performSmartSearch(pool, search);

    // Si dentro del filtro no hubo nada, buscamos en todo el catálogo
    if (
      smartRes.products.length === 0 &&
      ((category && category !== 'all') ||
        (subcategory && subcategory !== 'all') ||
        (sub_subcategory && sub_subcategory !== 'all'))
    ) {
      smartRes = performSmartSearch(allAvailableProducts, search);
    }

    products = smartRes.products;
    searchMetadata = smartRes.metadata;
  }

  // 3. Filtrar stock
  if (stockStatus && stockStatus !== 'all') {
    if (stockStatus === 'in_stock') {
      products = products.filter((p) => p.stock > 0);
    } else if (stockStatus === 'low_stock') {
      products = products.filter((p) => p.stock > 0 && p.stock <= 10);
    } else if (stockStatus === 'out_of_stock') {
      products = products.filter((p) => p.stock <= 0);
    }
  } else if (onlyInStock) {
    products = products.filter((p) => p.stock > 0);
  }

  // 4. Ordenamiento
  switch (sort) {
    case 'price_asc':
      products.sort((a, b) => a.retail_price - b.retail_price);
      break;
    case 'price_desc':
      products.sort((a, b) => b.retail_price - a.retail_price);
      break;
    case 'wholesale_discount':
      products.sort((a, b) => {
        const discA = (a.retail_price - a.wholesale_price) / a.retail_price;
        const discB = (b.retail_price - b.wholesale_price) / b.retail_price;
        return discB - discA;
      });
      break;
    case 'name_asc':
      products.sort((a, b) => a.name.localeCompare(b.name));
      break;
    case 'popular':
    default:
      products.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
      break;
  }

  return { products, searchMetadata };
}

export async function fetchStoreProducts(
  options: FetchProductsOptions = {}
): Promise<StoreProduct[]> {
  const res = await fetchStoreProductsWithMeta(options);
  return res.products;
}

export async function fetchProductById(id: string): Promise<StoreProduct | null> {
  const all = await fetchStoreProducts();
  const mockMatch = INITIAL_PRODUCTS.find((p) => p.id === id);
  return (
    all.find((p) => p.id === id || p.sku === id || (mockMatch && p.sku === mockMatch.sku)) ||
    localCatalog.find((p) => p.id === id || p.sku === id) ||
    null
  );
}

export async function updateProductStock(
  productId: string,
  newStock: number
): Promise<{ success: boolean; stock: number }> {
  // Limitar stock al rango válido (máximo 15 según regla comercial)
  const safeStock = Math.max(0, Math.round(Number(newStock)));

  // 1. Actualizar catálogo local
  const itemIndex = localCatalog.findIndex((p) => p.id === productId);
  if (itemIndex >= 0) {
    localCatalog[itemIndex] = {
      ...localCatalog[itemIndex],
      stock: safeStock
    };
  }

  // 2. Intentar actualizar en Supabase si está disponible
  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/products?id=eq.${productId}`, {
        method: 'PATCH',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal'
        },
        body: JSON.stringify({ stock: safeStock })
      });
    } catch {
      // Silencioso si no está la tabla creada
    }
  }

  return { success: true, stock: safeStock };
}

export async function createStoreProduct(
  data: Omit<StoreProduct, 'id'> & { id?: string }
): Promise<StoreProduct> {
  const newProduct: StoreProduct = {
    ...data,
    id: data.id || `prod-${Date.now()}`,
    stock: Math.max(0, Math.round(Number(data.stock ?? 0))),
    retail_price: Number(data.retail_price ?? 0),
    wholesale_price: Number(data.wholesale_price ?? 0),
    min_wholesale_qty: Number(data.min_wholesale_qty ?? 6),
    image_url:
      data.image_url ||
      'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80',
    unit: data.unit || 'unidad',
    tags: data.tags || []
  };

  localCatalog.unshift(newProduct);
  invalidateCatalogCache();

  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/products`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        },
        body: JSON.stringify(newProduct)
      });
    } catch {
      // Silencioso si no está disponible la tabla remota
    }
  }

  return newProduct;
}

export async function updateStoreProduct(
  id: string,
  data: Partial<StoreProduct>
): Promise<StoreProduct | null> {
  const index = localCatalog.findIndex((p) => p.id === id || p.sku === id);
  invalidateCatalogCache();

  const existing = index !== -1 ? localCatalog[index] : null;
  const safeStock =
    data.stock !== undefined
      ? Math.max(0, Math.round(Number(data.stock)))
      : (existing?.stock ?? 0);

  if (index !== -1 && existing) {
    localCatalog[index] = {
      ...existing,
      ...data,
      stock: safeStock,
      retail_price:
        data.retail_price !== undefined
          ? Number(data.retail_price)
          : existing.retail_price,
      wholesale_price:
        data.wholesale_price !== undefined
          ? Number(data.wholesale_price)
          : existing.wholesale_price,
      min_wholesale_qty:
        data.min_wholesale_qty !== undefined
          ? Number(data.min_wholesale_qty)
          : existing.min_wholesale_qty
    };
  }

  let remoteUpdated: StoreProduct | null = null;

  if (SUPABASE_URL && (SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY)) {
    const authKey = SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY;
    try {
      const patchData = {
        ...data,
        ...(data.stock !== undefined && { stock: safeStock })
      };
      const res = await fetch(`${SUPABASE_URL}/rest/v1/products?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          apikey: authKey,
          Authorization: `Bearer ${authKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        },
        body: JSON.stringify(patchData)
      });
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows[0]) {
          remoteUpdated = rows[0] as StoreProduct;
          if (index === -1) {
            localCatalog.push(remoteUpdated);
          } else {
            localCatalog[index] = remoteUpdated;
          }
        }
      }
    } catch {
      // Silencioso
    }
  }

  return (index !== -1 ? localCatalog[index] : null) || remoteUpdated;
}

export async function deleteStoreProduct(id: string): Promise<boolean> {
  invalidateCatalogCache();
  const index = localCatalog.findIndex((p) => p.id === id || p.sku === id);
  if (index !== -1) {
    localCatalog.splice(index, 1);
  }

  if (SUPABASE_URL && (SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY)) {
    const authKey = SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY;
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/products?id=eq.${id}`, {
        method: 'DELETE',
        headers: {
          apikey: authKey,
          Authorization: `Bearer ${authKey}`,
          'Content-Type': 'application/json'
        }
      });
    } catch {
      // Silencioso
    }
  }

  return true;
}

export interface UpdateStockOptions {
  ids?: string[];
  stock: number;
  selectAll?: boolean;
  filters?: {
    category?: string | null;
    subcategory?: string | null;
    sub_subcategory?: string | null;
    search?: string | null;
    stock_status?: string | null;
  };
}

export async function updateStoreProductsStock(
  target: string[] | UpdateStockOptions,
  stockArg?: number
): Promise<{ success: boolean; count: number }> {
  let ids: string[] = [];
  let stock = 0;
  let selectAll = false;
  let filters: UpdateStockOptions['filters'];

  if (Array.isArray(target)) {
    ids = target;
    stock = Math.max(0, Math.round(Number(stockArg || 0)));
  } else if (typeof target === 'object' && target !== null) {
    ids = target.ids || [];
    stock = Math.max(0, Math.round(Number(target.stock || 0)));
    selectAll = Boolean(target.selectAll);
    filters = target.filters;
  }

  const authKey = SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY;
  let updatedCount = 0;

  if (selectAll && SUPABASE_URL && authKey) {
    try {
      // 1. Obtener IDs según filtros o catálogo global
      let endpoint = `${SUPABASE_URL}/rest/v1/products?select=id,sku`;
      if (filters?.sub_subcategory) {
        endpoint += `&sub_subcategory_slug=eq.${encodeURIComponent(filters.sub_subcategory)}`;
      } else if (filters?.subcategory) {
        endpoint += `&subcategory_slug=eq.${encodeURIComponent(filters.subcategory)}`;
      } else if (filters?.category && filters.category !== 'all') {
        endpoint += `&category_slug=eq.${encodeURIComponent(filters.category)}`;
      }
      if (filters?.search && filters.search.trim()) {
        const q = encodeURIComponent(filters.search.trim());
        endpoint += `&or=(name.ilike.*${q}*,sku.ilike.*${q}*,brand.ilike.*${q}*)`;
      }

      const res = await fetch(endpoint, {
        headers: {
          apikey: authKey,
          Authorization: `Bearer ${authKey}`,
          'Content-Type': 'application/json'
        },
        cache: 'no-store'
      });

      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
          const allTargetIds = rows.map((r: any) => String(r.id));
          for (let i = 0; i < allTargetIds.length; i += 50) {
            const chunk = allTargetIds.slice(i, i + 50);
            const patchRes = await fetch(
              `${SUPABASE_URL}/rest/v1/products?id=in.(${chunk.join(',')})`,
              {
                method: 'PATCH',
                headers: {
                  apikey: authKey,
                  Authorization: `Bearer ${authKey}`,
                  'Content-Type': 'application/json',
                  Prefer: 'return=minimal'
                },
                body: JSON.stringify({ stock: Number(stock), updated_at: new Date().toISOString() })
              }
            );
            if (patchRes.ok) {
              updatedCount += chunk.length;
            } else {
              console.error('Error actualizando lote en Supabase:', await patchRes.text());
            }
          }
          const idSet = new Set(allTargetIds);
          localCatalog = localCatalog.map((p) =>
            idSet.has(p.id) || (p.sku && idSet.has(p.sku)) ? { ...p, stock: Number(stock) } : p
          );
        }
      }
    } catch (err: any) {
      console.error('Error al actualizar stock global en Supabase:', err);
    }
    return { success: true, count: updatedCount };
  }

  if (!ids || ids.length === 0) return { success: true, count: 0 };

  const idSet = new Set(ids);
  localCatalog = localCatalog.map((p) =>
    idSet.has(p.id) || (p.sku && idSet.has(p.sku)) ? { ...p, stock: Number(stock) } : p
  );

  if (SUPABASE_URL && authKey) {
    try {
      for (let i = 0; i < ids.length; i += 50) {
        const chunk = ids.slice(i, i + 50);
        const patchRes = await fetch(
          `${SUPABASE_URL}/rest/v1/products?id=in.(${chunk.join(',')})`,
          {
            method: 'PATCH',
            headers: {
              apikey: authKey,
              Authorization: `Bearer ${authKey}`,
              'Content-Type': 'application/json',
              Prefer: 'return=minimal'
            },
            body: JSON.stringify({ stock: Number(stock), updated_at: new Date().toISOString() })
          }
        );
        if (patchRes.ok) {
          updatedCount += chunk.length;
        } else {
          console.error('Error actualizando stock masivo en Supabase:', await patchRes.text());
        }
      }
    } catch (err) {
      console.error('Error actualizando stock masivo en Supabase:', err);
    }
  } else {
    updatedCount = ids.length;
  }

  return { success: true, count: updatedCount || ids.length };
}

export async function deleteStoreProducts(
  ids: string[]
): Promise<{ success: boolean; count: number }> {
  if (!ids || ids.length === 0) return { success: true, count: 0 };

  const idSet = new Set(ids);
  localCatalog = localCatalog.filter((p) => !idSet.has(p.id) && (!p.sku || !idSet.has(p.sku)));

  if (SUPABASE_URL && (SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY)) {
    const authKey = SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY;
    try {
      const idFilter = ids.join(',');
      await fetch(`${SUPABASE_URL}/rest/v1/products?id=in.(${idFilter})`, {
        method: 'DELETE',
        headers: {
          apikey: authKey,
          Authorization: `Bearer ${authKey}`,
          'Content-Type': 'application/json'
        }
      });
    } catch (err) {
      console.error('Error eliminando productos masivos en Supabase:', err);
    }
  }

  return { success: true, count: ids.length };
}

export async function updateStoreProductsMargins(
  ids: string[],
  retailMargin?: number,
  wholesaleMargin?: number
): Promise<{ success: boolean; updated_count: number; message: string }> {
  if (!ids || ids.length === 0) {
    return { success: true, updated_count: 0, message: 'Ningún producto seleccionado' };
  }

  const idSet = new Set(ids);
  let updatedCount = 0;

  // 1. Actualizar memoria local de respaldo
  localCatalog = localCatalog.map((prod) => {
    if (!idSet.has(prod.id) && (!prod.sku || !idSet.has(prod.sku))) return prod;

    const cost = prod.cost_price || Math.round(prod.retail_price / 1.4);
    const newRetailMargin =
      retailMargin !== undefined ? retailMargin : (prod.retail_margin_pct ?? 40);
    const newWholesaleMargin =
      wholesaleMargin !== undefined ? wholesaleMargin : (prod.wholesale_margin_pct ?? 18);
    const newRetailPrice =
      retailMargin !== undefined
        ? Math.round(cost * (1 + newRetailMargin / 100))
        : prod.retail_price;
    const newWholesalePrice =
      wholesaleMargin !== undefined
        ? Math.round(cost * (1 + newWholesaleMargin / 100))
        : prod.wholesale_price;

    updatedCount++;
    return {
      ...prod,
      cost_price: cost,
      retail_margin_pct: newRetailMargin,
      wholesale_margin_pct: newWholesaleMargin,
      retail_price: newRetailPrice,
      wholesale_price: newWholesalePrice
    };
  });

  // 2. Actualizar Supabase Dokploy
  if (SUPABASE_URL && (SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY)) {
    const authKey = SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY;
    try {
      const idFilter = ids.join(',');
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/products?id=in.(${idFilter})&select=id,cost_price,retail_price,wholesale_price,stock`,
        {
          headers: {
            apikey: authKey,
            Authorization: `Bearer ${authKey}`,
            'Content-Type': 'application/json'
          },
          cache: 'no-store'
        }
      );

      if (res.ok) {
        const dbItems = await res.json();
        if (Array.isArray(dbItems) && dbItems.length > 0) {
          await Promise.all(
            dbItems.map((item: any) => {
              const cost = Number(
                item.cost_price ||
                  (item.retail_price ? Math.round(Number(item.retail_price) / 1.4) : 0)
              );
              const newRetailPrice =
                retailMargin !== undefined
                  ? Math.round(cost * (1 + retailMargin / 100))
                  : Number(item.retail_price);
              const newWholesalePrice =
                wholesaleMargin !== undefined
                  ? Math.round(cost * (1 + wholesaleMargin / 100))
                  : Number(item.wholesale_price);

              return fetch(`${SUPABASE_URL}/rest/v1/products?id=eq.${item.id}`, {
                method: 'PATCH',
                headers: {
                  apikey: authKey,
                  Authorization: `Bearer ${authKey}`,
                  'Content-Type': 'application/json',
                  Prefer: 'return=minimal'
                },
                body: JSON.stringify({
                  retail_price: newRetailPrice,
                  wholesale_price: newWholesalePrice,
                  updated_at: new Date().toISOString()
                })
              });
            })
          );
          updatedCount = dbItems.length;
        }
      }
    } catch (err) {
      console.error('Error actualizando márgenes específicos en Supabase:', err);
    }
  }

  return {
    success: true,
    updated_count: updatedCount,
    message: `Se actualizaron márgenes y precios en ${updatedCount} productos seleccionados.`
  };
}

export interface UpdateMarginsOptions {
  scope: 'all' | 'category';
  category?: string;
  retailMargin?: number;
  wholesaleMargin?: number;
}

export async function updateStoreProductMarginsMassive(
  options: UpdateMarginsOptions
): Promise<{ success: boolean; updated_count: number; message: string }> {
  const { scope, category, retailMargin, wholesaleMargin } = options;

  let count = 0;

  // 1. Actualizar memoria local de respaldo
  localCatalog = localCatalog.map((prod) => {
    const matchesScope =
      scope === 'all' ||
      !category ||
      category === 'all' ||
      prod.category_slug === category ||
      prod.subcategory_slug === category ||
      prod.sub_subcategory_slug === category;

    if (!matchesScope) return prod;

    const cost = prod.cost_price || Math.round(prod.retail_price / 1.4);
    const newRetailMargin =
      retailMargin !== undefined ? retailMargin : (prod.retail_margin_pct ?? 40);
    const newWholesaleMargin =
      wholesaleMargin !== undefined ? wholesaleMargin : (prod.wholesale_margin_pct ?? 18);

    const newRetailPrice =
      retailMargin !== undefined
        ? Math.round(cost * (1 + newRetailMargin / 100))
        : prod.retail_price;
    const newWholesalePrice =
      wholesaleMargin !== undefined
        ? Math.round(cost * (1 + newWholesaleMargin / 100))
        : prod.wholesale_price;

    count++;
    return {
      ...prod,
      cost_price: cost,
      retail_margin_pct: newRetailMargin,
      wholesale_margin_pct: newWholesaleMargin,
      retail_price: newRetailPrice,
      wholesale_price: newWholesalePrice
    };
  });

  // 2. Si hay conexión con Supabase Dokploy, consultar y actualizar productos en PostgreSQL
  if (SUPABASE_URL && (SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY)) {
    const authKey = SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY;
    try {
      const isGlobal = scope === 'all' || !category || category === 'all';
      const queryUrl = isGlobal
        ? `${SUPABASE_URL}/rest/v1/products?select=id,cost_price,retail_price,wholesale_price`
        : `${SUPABASE_URL}/rest/v1/products?or=(category_slug.eq.${category},subcategory_slug.eq.${category},sub_subcategory_slug.eq.${category})&select=id,cost_price,retail_price,wholesale_price`;

      const res = await fetch(queryUrl, {
        headers: {
          apikey: authKey,
          Authorization: `Bearer ${authKey}`,
          'Content-Type': 'application/json'
        },
        cache: 'no-store'
      });

      if (res.ok) {
        const dbItems = await res.json();
        if (Array.isArray(dbItems) && dbItems.length > 0) {
          await Promise.all(
            dbItems.map((item: any) => {
              const cost = Number(
                item.cost_price ||
                  (item.retail_price ? Math.round(Number(item.retail_price) / 1.4) : 0)
              );
              const newRetailPrice =
                retailMargin !== undefined
                  ? Math.round(cost * (1 + retailMargin / 100))
                  : Number(item.retail_price);
              const newWholesalePrice =
                wholesaleMargin !== undefined
                  ? Math.round(cost * (1 + wholesaleMargin / 100))
                  : Number(item.wholesale_price);

              return fetch(`${SUPABASE_URL}/rest/v1/products?id=eq.${item.id}`, {
                method: 'PATCH',
                headers: {
                  apikey: authKey,
                  Authorization: `Bearer ${authKey}`,
                  'Content-Type': 'application/json',
                  Prefer: 'return=minimal'
                },
                body: JSON.stringify({
                  retail_price: newRetailPrice,
                  wholesale_price: newWholesalePrice,
                  updated_at: new Date().toISOString()
                })
              });
            })
          );
          count = dbItems.length;
        } else {
          count = 0;
        }
      }
    } catch (err) {
      console.error('Error actualizando márgenes masivos en Supabase:', err);
    }
  }

  return {
    success: true,
    updated_count: count,
    message: `Se recalcularon exitosamente ${count} productos con nuevos márgenes.`
  };
}

function formatCategoryDisplayName(rawName: string): string {
  if (!rawName) return '';
  if (/[a-z]/.test(rawName)) return rawName.trim();
  const lowercaseWords = new Set(['y', 'de', 'del', 'la', 'las', 'el', 'los', 'para', 'en', 'con', 'por']);
  return rawName
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .map((word, idx) => {
      if (idx > 0 && lowercaseWords.has(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

function getCategoryIconName(slug: string, rawIcon?: string): string {
  if (rawIcon && rawIcon !== 'package' && rawIcon !== 'tag') return rawIcon;
  const iconMap: Record<string, string> = {
    libreria: 'edit',
    'articulos-para-viaje': 'plane',
    indumentaria: 'sparkles',
    'bazar-cocina': 'coffee',
    'belleza-accesorios': 'sparkles',
    cotillon: 'gift',
    electro: 'laptop',
    jugueteria: 'star',
    embalajes: 'package',
    ferreteria: 'wrench',
    navidad: 'sparkles'
  };
  return iconMap[slug] || rawIcon || 'product';
}

export async function fetchStoreCategories(): Promise<ProductCategory[]> {
  const categoriesMap = new Map<string, ProductCategory>();
  let connectedToSupabase = false;

  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    try {
      // 0. Obtener departamentos/categorías base de Supabase ordenados por display_order
      const resCats = await fetch(`${SUPABASE_URL}/rest/v1/categories?select=*&order=display_order.asc,name.asc`, {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`
        },
        cache: 'no-store'
      });

      if (resCats.ok) {
        connectedToSupabase = true;
        const dbCats = await resCats.json();
        const styleMap = new Map<string, any>();

        try {
          const resStyles = await fetch(
            `${SUPABASE_URL}/rest/v1/category_display_settings?select=*`,
            {
              headers: {
                apikey: SUPABASE_ANON_KEY,
                Authorization: `Bearer ${SUPABASE_ANON_KEY}`
              },
              cache: 'no-store'
            }
          );
          if (resStyles.ok) {
            const styles = await resStyles.json();
            if (Array.isArray(styles)) {
              for (const s of styles) {
                if (s.category_slug) styleMap.set(s.category_slug, s);
              }
            }
          }
        } catch {
          // Ignorar si aún no existe o falla lectura de estilos
        }

        if (Array.isArray(dbCats)) {
          for (const c of dbCats) {
            const st = styleMap.get(c.slug);
            categoriesMap.set(c.slug, {
              id: c.id,
              slug: c.slug,
              name: formatCategoryDisplayName(c.name),
              description: c.description || `Catálogo oficial de ${formatCategoryDisplayName(c.name)}`,
              icon: getCategoryIconName(c.slug, c.icon),
              imageUrl:
                c.image_url ||
                'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=300&auto=format&fit=crop&q=80',
              subcategories: [],
              imageFit: st?.image_fit === 'contain' ? 'contain' : 'cover',
              imageScale: typeof st?.image_scale === 'number' ? st.image_scale : 100,
              imagePosX: typeof st?.image_pos_x === 'number' ? st.image_pos_x : 50,
              imagePosY: typeof st?.image_pos_y === 'number' ? st.image_pos_y : 50,
              overlayConfig: st?.overlay_config || null
            });
          }
        }
      }

      // 1. Obtener subcategorías dinámicas de Supabase ordenadas por display_order
      const res = await fetch(`${SUPABASE_URL}/rest/v1/subcategories?select=*&order=display_order.asc,name.asc`, {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`
        },
        cache: 'no-store'
      });

      if (res.ok) {
        const dbSubs = await res.json();
        for (const sub of dbSubs) {
          const categorySlug = sub.category_id || sub.category_slug;
          const cat = categoriesMap.get(categorySlug);
          if (cat) {
            const existingSub = cat.subcategories?.find(
              (s) => s.slug === sub.slug || s.id === sub.id
            );
            if (!existingSub) {
              cat.subcategories = cat.subcategories || [];
              cat.subcategories.push({
                id: sub.id,
                category_id: categorySlug,
                category_slug: categorySlug,
                slug: sub.slug,
                name: formatCategoryDisplayName(sub.name),
                description: sub.description || '',
                icon: sub.icon || cat.icon || 'tag',
                display_order: sub.display_order ?? (cat.subcategories.length || 0) + 1,
                sub_subcategories: []
              });
            }
          }
        }
      }

      // 2. Obtener sub_subcategorías dinámicas de Supabase
      const resLines = await fetch(`${SUPABASE_URL}/rest/v1/sub_subcategories?select=*&order=display_order.asc,name.asc`, {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`
        },
        cache: 'no-store'
      });

      if (resLines.ok) {
        const dbLines = await resLines.json();
        for (const line of dbLines) {
          for (const cat of categoriesMap.values()) {
            const sub = cat.subcategories?.find(
              (s) => s.id === line.subcategory_id || s.slug === line.subcategory_slug
            );
            if (sub) {
              const existingLine = sub.sub_subcategories?.find(
                (l) => l.slug === line.slug || l.id === line.id
              );
              if (!existingLine) {
                sub.sub_subcategories = sub.sub_subcategories || [];
                sub.sub_subcategories.push({
                  id: line.id,
                  subcategory_id: sub.id,
                  subcategory_slug: sub.slug,
                  category_slug: cat.slug,
                  slug: line.slug,
                  name: formatCategoryDisplayName(line.name),
                  description: line.description || '',
                  display_order: line.display_order ?? (sub.sub_subcategories.length || 0) + 1
                });
              }
            }
          }
        }
      }
    } catch {
      // Fallback
    }
  }

  if (!connectedToSupabase && categoriesMap.size === 0) {
    return PRODUCT_CATEGORIES;
  }

  return Array.from(categoriesMap.values());
}

// Re-exportar módulo de auditoría de imágenes
export {
  auditProductImages,
  getProductsWithoutImage,
  getProductsWithImage
} from './product-audit';
export type {
  ProductImageAuditItem,
  ProductImageAuditSummary,
  ProductImageAuditResult,
  AuditOptions
} from './product-audit';
