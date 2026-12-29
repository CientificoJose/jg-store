import { NextRequest } from 'next/server';
import { exec } from 'child_process';
import path from 'path';
import { promisify } from 'util';
import { uploadImageToSupabaseStorage, ensureProductsBucketExists } from '@/lib/supabase-storage';
import { logActivity } from '@/lib/activity-logger';

const execAsync = promisify(exec);

const SCRAPER_AUTH_TOKEN = process.env.SCRAPER_AUTH_TOKEN || 'jgstore_scraper_secure_token_2026';

const DEFAULT_SUPABASE_SERVICE_ROLE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpYXQiOjE3ODkwNTU2NzQsImV4cCI6MTg5MzQ1NjAwMCwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlzcyI6InN1cGFiYXNlIn0.P5JT7GeyL83BMSwCLkSCqIY9TIo2VGxv86tlYwXXZ2A';

const rawSupabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  process.env.SUPABASE_PUBLIC_URL ||
  (process.env.SUPABASE_HOST
    ? `https://${process.env.SUPABASE_HOST}`
    : 'https://jg-store-bd.press-cloud.com');

const SUPABASE_URL = rawSupabaseUrl.replace(/^http:\/\//i, 'https://');

const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SECRET_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.ANON_KEY ||
  DEFAULT_SUPABASE_SERVICE_ROLE_KEY;

function getScraperHost() {
  return (
    process.env.SCRAPER_SERVICE_URL ||
    (process.env.NODE_ENV === 'production' ? 'https://coronel.press-cloud.com' : undefined)
  );
}

function toSlug(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const {
      category = 'all',
      default_retail_margin = 100,
      default_wholesale_margin = 40,
      price_strategy = 'only_new',
      limit
    } = body;

    let productsToMigrate: any[] = [];

    // 1. Obtener productos de Scraper (Remoto o Local SQLite)
    const scraperHost = getScraperHost();
    if (scraperHost) {
      try {
        const catParam =
          category && category !== 'all' ? `&category=${encodeURIComponent(category)}` : '';
        const limitParam = limit ? `&limit=${limit}` : '';
        const remoteUrl = `${scraperHost.replace(/\/$/, '')}/api/products?all_products=true&token=${SCRAPER_AUTH_TOKEN}${catParam}${limitParam}`;

        const res = await fetch(remoteUrl, {
          headers: { Authorization: `Bearer ${SCRAPER_AUTH_TOKEN}` },
          cache: 'no-store'
        });

        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.latest_products) && data.latest_products.length > 0) {
            productsToMigrate = data.latest_products;
          }
        }
      } catch (err) {
        console.warn('Scraper remoto no respondió o falló, recurriendo a SQLite local:', err);
      }
    }

    // Fallback: Ejecutar exportador local SQLite
    if (productsToMigrate.length === 0) {
      const baseDir = path.join(process.cwd(), 'scraping-coronel');
      const scriptPath = path.join(baseDir, 'export_products_json.py');
      const pythonBin = process.env.PYTHON_BIN || 'python3';

      const catArg = category && category !== 'all' ? `--category "${category}"` : '';
      const limitArg = limit ? `--limit ${limit}` : '';

      const { stdout } = await execAsync(`"${pythonBin}" "${scriptPath}" ${catArg} ${limitArg}`, {
        cwd: baseDir,
        maxBuffer: 50 * 1024 * 1024
      });

      productsToMigrate = JSON.parse(stdout.trim() || '[]');
    }

    if (productsToMigrate.length === 0) {
      return Response.json(
        {
          success: false,
          message: 'No se encontraron productos en SQLite ni en el scraper para migrar.'
        },
        { status: 404 }
      );
    }

    // 2. Cargar estado actual de Supabase (Categorías, Subcategorías, Sub-subcategorías y Productos existentes)
    const headers: Record<string, string> = {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json'
    };

    const [catRes, subRes, subSubRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/categories?select=id,slug,name`, {
        headers,
        cache: 'no-store'
      }),
      fetch(`${SUPABASE_URL}/rest/v1/subcategories?select=id,category_id,category_slug,slug,name`, {
        headers,
        cache: 'no-store'
      }),
      fetch(
        `${SUPABASE_URL}/rest/v1/sub_subcategories?select=id,subcategory_id,subcategory_slug,category_slug,slug,name`,
        { headers, cache: 'no-store' }
      )
    ]);

    // Paginar todos los productos existentes en Supabase (PostgREST devuelve máx. 1000 por petición)
    const existingProducts: any[] = [];
    let prodResOk = true;
    let prodFailedRes: Response | null = null;
    for (let offset = 0; offset < 50000; offset += 1000) {
      const pageRes = await fetch(
        `${SUPABASE_URL}/rest/v1/products?select=id,sku,retail_price,wholesale_price,cost_price,retail_margin_pct,wholesale_margin_pct,stock,subcategory_id,subcategory_slug,subcategory_name,sub_subcategory_id,sub_subcategory_slug,sub_subcategory_name,brand,tags&offset=${offset}&limit=1000`,
        { headers, cache: 'no-store' }
      );
      if (!pageRes.ok) {
        prodResOk = false;
        prodFailedRes = pageRes;
        break;
      }
      const batch: any[] = await pageRes.json();
      if (!Array.isArray(batch) || batch.length === 0) break;
      existingProducts.push(...batch);
      if (batch.length < 1000) break;
    }

    if (!catRes.ok || !prodResOk) {
      const failedRes = !prodResOk && prodFailedRes ? prodFailedRes : catRes;
      let errDetail = '';
      try {
        const errJson = await failedRes.json();
        errDetail = errJson.message || errJson.error || JSON.stringify(errJson);
      } catch {
        errDetail = await failedRes.text().catch(() => 'Error de respuesta');
      }
      return Response.json(
        {
          success: false,
          error: `Error al conectar con la base de datos de JG Store (${SUPABASE_URL}) [HTTP ${failedRes.status}]: ${errDetail.slice(0, 200)}. Tras la reversión del VPS, es necesario reiniciar o redesplegar el servicio 'supabase-jg-stores' en Dokploy para reconectar PostgREST con la base de datos.`
        },
        { status: 502 }
      );
    }

    const existingCategories: any[] = await catRes.json();
    const existingSubcategories: any[] = subRes.ok ? await subRes.json() : [];
    const existingSubSubcategories: any[] = subSubRes.ok ? await subSubRes.json() : [];

    // Mapas de búsqueda rápida
    const catBySlug = new Map<string, any>();
    const catByName = new Map<string, any>();
    for (const c of existingCategories) {
      if (c.slug) catBySlug.set(c.slug.toLowerCase(), c);
      if (c.name) catByName.set(c.name.toLowerCase().trim(), c);
    }

    const subByKey = new Map<string, any>();
    const subByName = new Map<string, any>();
    for (const s of existingSubcategories) {
      subByKey.set(`${s.category_id}__${s.slug}`, s);
      subByName.set(`${s.category_id}__${s.name.toLowerCase().trim()}`, s);
    }

    const subSubByKey = new Map<string, any>();
    const subSubByName = new Map<string, any>();
    for (const ss of existingSubSubcategories) {
      subSubByKey.set(`${ss.subcategory_id}__${ss.slug}`, ss);
      subSubByName.set(`${ss.subcategory_id}__${ss.name.toLowerCase().trim()}`, ss);
    }

    const prodBySku = new Map<string, any>();
    for (const p of existingProducts) {
      if (p.sku) prodBySku.set(p.sku.trim(), p);
    }

    const createdCategories: string[] = [];
    const createdSubcategories: string[] = [];
    const createdSubSubcategories: string[] = [];
    let insertedProducts = 0;
    let updatedProducts = 0;
    let preservedPricesCount = 0;
    const refilledSkus: string[] = [];
    const outOfStockSkus: string[] = [];
    const newSkus: string[] = [];
    let lastError = '';

    await ensureProductsBucketExists();

    const COMMON_COLORS = [
      'AZUL', 'ROJO', 'NEGRO', 'BLANCO', 'VERDE', 'AMARILLO', 'ROSA', 'GRIS',
      'CELESTE', 'NARANJA', 'VIOLETA', 'LILA', 'BEIGE', 'MARRON', 'TURQUESA',
      'FUCSIA', 'DORADO', 'PLATEADO', 'SURTIDO', 'SURTIDOS', 'ESTAMPADO',
      'MULTICOLOR', 'BORDO', 'AQUA', 'CORAL', 'OCRE', 'PETROLEO', 'CAMEL',
      'VISON', 'NUDE', 'ARENA', 'CHOCOLATE', 'GRISCLARO', 'GRISOSCURO',
      'AZULOSCURO', 'AZULCLARO', 'ROSACLARO', 'ROSAOSCURO', 'VERDECLARO',
      'VERDEOSCURO', 'TRANSPARENTE', 'SUELA', 'TERRACOTA', 'SALMON', 'MENTA',
      'CREMA', 'NATURAL', 'HUMO', 'GRAFITO', 'NENA', 'VARON'
    ];

    function extractBaseSkuAndVariant(rawSku: string, rawVariant?: string): { baseSku: string; variantColor: string | null } {
      const sku = (rawSku || '').trim();
      const color = (rawVariant || '').toUpperCase().trim();
      const parts = sku.split('-');
      if (parts.length >= 2) {
        const lastPart = parts[parts.length - 1].toUpperCase().trim();
        const prevPart = parts[parts.length - 2] || '';
        const looksLikePrefixedVariant = parts.length >= 3 && /^[A-Z]+$/.test(lastPart) && /\d/.test(prevPart);
        if (COMMON_COLORS.includes(lastPart) || looksLikePrefixedVariant) {
          const base = parts.slice(0, -1).join('-');
          return { baseSku: base, variantColor: color || lastPart };
        }
      }
      return { baseSku: sku, variantColor: color || null };
    }

    // Pre-procesar y consolidar productos entrantes por baseSku para evitar duplicados en products
    const consolidatedMap = new Map<string, any>();

    for (const item of productsToMigrate) {
      const rawSku = (item.codigo || item.sku || '').trim();
      if (!rawSku) continue;

      const { baseSku, variantColor } = extractBaseSkuAndVariant(rawSku, item.variante);
      const cleanColor = variantColor || '';
      const variantSku = cleanColor ? `${baseSku}-${cleanColor.replace(/[^A-Z0-9]/g, '')}` : baseSku;
      const itemImg = item.imagen_url || (item.foto ? `/api/scraper/image?file=${encodeURIComponent(item.foto)}` : '') || '';

      if (!consolidatedMap.has(baseSku)) {
        const parentItem = {
          ...item,
          codigo: baseSku,
          sku: baseSku,
          variantes: [],
          imagenes_galeria: []
        };

        let prevVars: any[] = [];
        if (Array.isArray(item.variantes)) {
          prevVars = item.variantes;
        } else if (typeof item.variantes === 'string' && item.variantes.trim().startsWith('[')) {
          try { prevVars = JSON.parse(item.variantes); } catch {}
        }

        if (cleanColor) {
          prevVars.push({
            variant_sku: variantSku,
            color: cleanColor,
            imagen_url: itemImg,
            stock: Number(item.stock || 1),
            precio_costo: Number(item.precio_costo || item.precio || 0)
          });
        }
        parentItem.variantes = prevVars;

        let gal: string[] = [];
        if (Array.isArray(item.imagenes_galeria)) gal = [...item.imagenes_galeria];
        else if (Array.isArray(item.images)) gal = [...item.images];
        if (itemImg && !gal.includes(itemImg)) gal.unshift(itemImg);
        parentItem.imagenes_galeria = gal;

        consolidatedMap.set(baseSku, parentItem);
      } else {
        const parent = consolidatedMap.get(baseSku);

        if (cleanColor) {
          const exists = parent.variantes.some((v: any) => v.color === cleanColor || v.variant_sku === variantSku);
          if (!exists) {
            parent.variantes.push({
              variant_sku: variantSku,
              color: cleanColor,
              imagen_url: itemImg,
              stock: Number(item.stock || 1),
              precio_costo: Number(item.precio_costo || item.precio || 0)
            });
          }
        }

        if (itemImg && !parent.imagenes_galeria.includes(itemImg)) {
          parent.imagenes_galeria.push(itemImg);
        }
      }
    }

    const normalizedProductsToMigrate = Array.from(consolidatedMap.values());

    // 3. Procesar cada producto migrando categorías y upserting
    for (const p of normalizedProductsToMigrate) {
      const sku = (p.codigo || p.sku || '').trim();
      if (!sku) continue;

      // Obtener o inferir niveles de categoría
      let levels: string[] = [];
      if (Array.isArray(p.categoria_niveles) && p.categoria_niveles.length > 0) {
        levels = p.categoria_niveles;
      } else if (p.categoria_ruta && typeof p.categoria_ruta === 'string') {
        levels = p.categoria_ruta
          .split('>')
          .map((s: string) => s.trim())
          .filter(Boolean);
      } else {
        levels = [p.categoria, p.subcategoria, p.sub_subcategoria].filter(Boolean);
      }

      if (levels.length === 0) {
        levels = ['General'];
      }

      const rawL1 = levels[0];
      const rawL2 = levels.length > 1 ? levels[1] : null;
      const rawL3 = levels.length > 2 ? levels[2] : null;

      // --- NIVEL 1: Categoría Principal ---
      const l1Slug = toSlug(rawL1);
      let cat = catByName.get(rawL1.toLowerCase().trim()) || catBySlug.get(l1Slug);
      if (!cat) {
        const newCat = {
          id: l1Slug,
          slug: l1Slug,
          name: rawL1,
          description: `Catálogo oficial de ${rawL1}`,
          icon: 'package',
          display_order: 95
        };
        try {
          const insertRes = await fetch(`${SUPABASE_URL}/rest/v1/categories`, {
            method: 'POST',
            headers: { ...headers, Prefer: 'return=representation' },
            body: JSON.stringify(newCat)
          });
          if (insertRes.ok) {
            const [saved] = await insertRes.json();
            cat = saved || newCat;
          } else {
            cat = newCat;
          }
        } catch {
          cat = newCat;
        }
        catBySlug.set(l1Slug, cat);
        catByName.set(rawL1.toLowerCase().trim(), cat);
        createdCategories.push(rawL1);
      }

      // --- NIVEL 2: Subcategoría ---
      let sub: any = null;
      if (rawL2 && cat) {
        const l2Slug = toSlug(rawL2);
        const subKey = `${cat.id}__${l2Slug}`;
        const subNameKey = `${cat.id}__${rawL2.toLowerCase().trim()}`;
        sub = subByName.get(subNameKey) || subByKey.get(subKey);

        if (!sub) {
          const subId = `sub-${cat.slug}-${l2Slug}`.slice(0, 50);
          const newSub = {
            id: subId,
            category_id: cat.id,
            category_slug: cat.slug,
            slug: l2Slug,
            name: rawL2,
            description: `Subcategoría ${rawL2}`,
            display_order: 1
          };
          try {
            const insertSubRes = await fetch(`${SUPABASE_URL}/rest/v1/subcategories`, {
              method: 'POST',
              headers: { ...headers, Prefer: 'return=representation' },
              body: JSON.stringify(newSub)
            });
            if (insertSubRes.ok) {
              const [saved] = await insertSubRes.json();
              sub = saved || newSub;
            } else {
              sub = newSub;
            }
          } catch {
            sub = newSub;
          }
          subByKey.set(subKey, sub);
          subByName.set(subNameKey, sub);
          createdSubcategories.push(rawL2);
        }
      }

      // --- NIVEL 3: Sub-subcategoría (Línea) ---
      let subSub: any = null;
      if (rawL3 && sub && cat) {
        const l3Slug = toSlug(rawL3);
        const subSubKey = `${sub.id}__${l3Slug}`;
        const subSubNameKey = `${sub.id}__${rawL3.toLowerCase().trim()}`;
        subSub = subSubByName.get(subSubNameKey) || subSubByKey.get(subSubKey);

        if (!subSub) {
          const subSubId = `line-${sub.id}-${l3Slug}`.slice(0, 50);
          const newSubSub = {
            id: subSubId,
            subcategory_id: sub.id,
            subcategory_slug: sub.slug,
            category_slug: cat.slug,
            slug: l3Slug,
            name: rawL3,
            description: `Línea de producto: ${rawL3}`,
            display_order: 1
          };
          try {
            const insertSubSubRes = await fetch(`${SUPABASE_URL}/rest/v1/sub_subcategories`, {
              method: 'POST',
              headers: { ...headers, Prefer: 'return=representation' },
              body: JSON.stringify(newSubSub)
            });
            if (insertSubSubRes.ok) {
              const [saved] = await insertSubSubRes.json();
              subSub = saved || newSubSub;
            } else {
              subSub = newSubSub;
            }
          } catch {
            subSub = newSubSub;
          }
          subSubByKey.set(subSubKey, subSub);
          subSubByName.set(subSubNameKey, subSub);
          createdSubSubcategories.push(rawL3);
        }
      }

      // --- CÁLCULO DE PRECIOS Y MÁRGENES ---
      let costPrice = Number(p.precio_costo || 0);
      if (!costPrice && p.precio) {
        const cleaned = String(p.precio)
          .replace(/[^0-9,-]/g, '')
          .replace(',', '.');
        costPrice = parseFloat(cleaned) || 0;
      }

      const retailMargin = Number(p.margen_minorista ?? default_retail_margin ?? 40);
      const wholesaleMargin = Number(p.margen_mayorista ?? default_wholesale_margin ?? 18);

      const retailPrice =
        p.precio_minorista && Number(p.precio_minorista) > 0
          ? Number(p.precio_minorista)
          : Math.round(costPrice * (1 + retailMargin / 100));

      const wholesalePrice =
        p.precio_mayorista && Number(p.precio_mayorista) > 0
          ? Number(p.precio_mayorista)
          : Math.round(costPrice * (1 + wholesaleMargin / 100));

      // Omitir registros incompletos o con precio $0 (evita crear categoría "General" con SKUs sin datos)
      const rawName = String(p.descripcion || p.name || '').trim();
      if (retailPrice <= 0 || (!rawName && (!rawL1 || rawL1.toLowerCase() === 'general'))) {
        continue;
      }

      // --- PROCESAMIENTO DE GALERÍA Y FOTOS EN SUPABASE STORAGE ---
      let gallerySources: string[] = [];
      if (Array.isArray(p.imagenes_galeria)) {
        gallerySources = p.imagenes_galeria;
      } else if (typeof p.imagenes_galeria === 'string' && p.imagenes_galeria.startsWith('[')) {
        try {
          gallerySources = JSON.parse(p.imagenes_galeria);
        } catch {}
      } else if (Array.isArray(p.images)) {
        gallerySources = p.images;
      }

      const uploadedGallery: string[] = [];
      if (gallerySources.length > 0) {
        for (let i = 0; i < gallerySources.length; i++) {
          const rawSrc = gallerySources[i];
          if (!rawSrc) continue;
          if (rawSrc.includes('/storage/v1/object/public/products/')) {
            uploadedGallery.push(rawSrc);
          } else {
            const suffix = i === 0 ? '' : `_${i}`;
            const uploaded = await uploadImageToSupabaseStorage(rawSrc, `${sku}${suffix}.jpg`);
            if (uploaded) uploadedGallery.push(uploaded);
          }
        }
      }

      let rawImageSrc =
        p.imagen_url ||
        (p.foto ? `/api/scraper/image?file=${encodeURIComponent(p.foto)}` : null) ||
        '';

      let imageUrl = uploadedGallery[0] || '';
      if (!imageUrl && rawImageSrc) {
        if (!rawImageSrc.includes('/storage/v1/object/public/products/')) {
          imageUrl = await uploadImageToSupabaseStorage(rawImageSrc, `${sku}.jpg`);
        } else {
          imageUrl = rawImageSrc;
        }
        if (imageUrl && !uploadedGallery.includes(imageUrl)) {
          uploadedGallery.unshift(imageUrl);
        }
      }

      if (!imageUrl) {
        imageUrl =
          'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80';
      }

      // --- MARCA AUTÉNTICA (DESDE NIVEL 4 O CAMPO MARCA, NUNCA EXPONER NOMBRE DEL PROVEEDOR) ---
      const sanitizePublicBrand = (raw?: string | null): string => {
        const val = (raw || '').trim();
        if (!val || /coronel/i.test(val)) return 'JG Selección';
        return val;
      };

      let rawBrand = '';
      if (p.marca && typeof p.marca === 'string' && p.marca.trim()) {
        rawBrand = p.marca.trim();
      } else if (levels.length > 3 && levels[3]) {
        rawBrand = levels[3].trim();
      } else if (p.brand && typeof p.brand === 'string') {
        rawBrand = p.brand.trim();
      }
      const cleanBrand = sanitizePublicBrand(rawBrand);

      const productPayload: Record<string, any> = {
        sku,
        name: p.descripcion || p.name || sku,
        description: p.descripcion || p.name || '',
        category_id: cat?.id || (l1Slug ? l1Slug : null),
        category_slug: cat?.slug || l1Slug || 'general',
        category_name: cat?.name || rawL1 || 'General',
        subcategory_id: sub?.id || null,
        subcategory_slug: sub?.slug || null,
        subcategory_name: sub?.name || null,
        sub_subcategory_id: subSub?.id || null,
        sub_subcategory_slug: subSub?.slug || null,
        sub_subcategory_name: subSub?.name || null,
        retail_price: retailPrice,
        wholesale_price: wholesalePrice,
        cost_price: Number(p.precio_costo || p.cost_price || 0),
        barcode: p.codigo_barra || p.barcode || null,
        supplier_code: p.supplier_code || p.codigo || null,
        min_wholesale_qty: 6,
        stock: Math.min(10, Math.max(0, Number(p.stock ?? 10))),
        image_url: imageUrl,
        images: uploadedGallery.length > 0 ? uploadedGallery : [imageUrl],
        unit: 'unidad',
        brand: cleanBrand,
        featured: false,
        is_seasonal: false,
        tags: [cat?.name, sub?.name, subSub?.name, cleanBrand].filter(Boolean),
        updated_at: new Date().toISOString()
      };

      // --- UPSERT EN PRODUCTOS ---
      const existing = prodBySku.get(sku);
      if (existing) {
        // Preservar subcategorías y marca real si el scrape actual las trae vacías o genéricas
        const finalSubId = sub?.id || existing.subcategory_id || null;
        const finalSubSlug = sub?.slug || existing.subcategory_slug || null;
        const finalSubName = sub?.name || existing.subcategory_name || null;
        const finalSubSubId = subSub?.id || existing.sub_subcategory_id || null;
        const finalSubSubSlug = subSub?.slug || existing.sub_subcategory_slug || null;
        const finalSubSubName = subSub?.name || existing.sub_subcategory_name || null;
        const existingBrand = typeof existing.brand === 'string' ? existing.brand.trim() : '';
        const isGenericIncomingBrand =
          !cleanBrand ||
          cleanBrand === 'JG Selección' ||
          /coronel/i.test(cleanBrand);
        const isRealExistingBrand = Boolean(
          existingBrand &&
            existingBrand !== 'JG Selección' &&
            !/coronel/i.test(existingBrand)
        );
        const finalBrand = isGenericIncomingBrand && isRealExistingBrand ? existingBrand : cleanBrand;
        const existingTags = (Array.isArray(existing.tags) ? existing.tags : []).filter(
          (t: any) => typeof t === 'string' && !/coronel/i.test(t)
        );
        const finalTags = Array.from(
          new Set(
            [cat?.name, finalSubName, finalSubSubName, finalBrand, ...existingTags].filter(Boolean)
          )
        );

        const safePayload: Record<string, any> = {
          ...productPayload,
          subcategory_id: finalSubId,
          subcategory_slug: finalSubSlug,
          subcategory_name: finalSubName,
          sub_subcategory_id: finalSubSubId,
          sub_subcategory_slug: finalSubSubSlug,
          sub_subcategory_name: finalSubSubName,
          brand: finalBrand,
          tags: finalTags
        };

        // Actualización según estrategia de precios
        let patchBody: Record<string, any>;

        if (price_strategy === 'stock_only') {
          patchBody = {
            stock: Math.min(10, Math.max(0, Number(p.stock ?? 10))),
            updated_at: new Date().toISOString()
          };
        } else if (price_strategy === 'only_new' || price_strategy === 'keep_prices') {
          // Respetar precios preexistentes fijados en la tienda oficial
          patchBody = {
            ...safePayload,
            retail_price: Number(existing.retail_price ?? productPayload.retail_price),
            wholesale_price: Number(existing.wholesale_price ?? productPayload.wholesale_price),
            cost_price: Number(existing.cost_price ?? productPayload.cost_price),
            retail_margin_pct: Number(
              existing.retail_margin_pct ?? productPayload.retail_margin_pct ?? 40
            ),
            wholesale_margin_pct: Number(
              existing.wholesale_margin_pct ?? productPayload.wholesale_margin_pct ?? 18
            )
          };
          preservedPricesCount++;
        } else {
          // 'overwrite_all': sobrescribe precios con los calculados
          patchBody = safePayload;
        }

        try {
          const patchRes = await fetch(`${SUPABASE_URL}/rest/v1/products?id=eq.${existing.id}`, {
            method: 'PATCH',
            headers,
            body: JSON.stringify(patchBody)
          });
          if (patchRes.ok) {
            updatedProducts++;
            const prevStock = Number(existing.stock ?? 0);
            const nextStock = Math.min(10, Math.max(0, Number(p.stock ?? 10)));
            if (prevStock <= 0 && nextStock > 0) refilledSkus.push(sku);
            if (prevStock > 0 && nextStock === 0) outOfStockSkus.push(sku);
          } else {
            const errJson = await patchRes.json().catch(() => null);
            const errDetail =
              errJson?.message ||
              errJson?.hint ||
              errJson?.details ||
              (await patchRes.text().catch(() => `HTTP ${patchRes.status}`));
            lastError = `PATCH ${sku} [HTTP ${patchRes.status}]: ${errDetail}`;
            console.error(lastError);
          }
        } catch (err: any) {
          lastError = `PATCH ${sku} fallo de red: ${err?.message || err}`;
          console.error(`Error actualizando producto ${sku}:`, err);
        }
      } else {
        // Inserción POST
        try {
          const newId = crypto.randomUUID();
          const insertPayload = { ...productPayload, id: newId };
          const postRes = await fetch(`${SUPABASE_URL}/rest/v1/products`, {
            method: 'POST',
            headers,
            body: JSON.stringify(insertPayload)
          });
          if (postRes.ok) {
            prodBySku.set(sku, { id: newId, sku });
            insertedProducts++;
            newSkus.push(sku);
          } else if (postRes.status === 409) {
            // Respaldo: si el SKU ya existía en Supabase, actualizar por SKU sin pisar subcategorías/marca con null
            const safeFallbackPayload: Record<string, any> = { ...productPayload };
            if (!sub) {
              delete safeFallbackPayload.subcategory_id;
              delete safeFallbackPayload.subcategory_slug;
              delete safeFallbackPayload.subcategory_name;
            }
            if (!subSub) {
              delete safeFallbackPayload.sub_subcategory_id;
              delete safeFallbackPayload.sub_subcategory_slug;
              delete safeFallbackPayload.sub_subcategory_name;
            }
            if (!cleanBrand || cleanBrand === 'JG Selección' || /coronel/i.test(cleanBrand)) {
              delete safeFallbackPayload.brand;
            }
            const fallbackPatch = await fetch(
              `${SUPABASE_URL}/rest/v1/products?sku=eq.${encodeURIComponent(sku)}`,
              {
                method: 'PATCH',
                headers,
                body: JSON.stringify(safeFallbackPayload)
              }
            );
            if (fallbackPatch.ok) {
              prodBySku.set(sku, { id: newId, sku });
              updatedProducts++;
            } else {
              const errJson = await postRes.json().catch(() => null);
              const errDetail =
                errJson?.message ||
                errJson?.hint ||
                errJson?.details ||
                `HTTP ${postRes.status}`;
              lastError = `POST ${sku} [HTTP ${postRes.status}]: ${errDetail}`;
              console.error(lastError);
            }
          } else {
            const errJson = await postRes.json().catch(() => null);
            const errDetail =
              errJson?.message ||
              errJson?.hint ||
              errJson?.details ||
              (await postRes.text().catch(() => `HTTP ${postRes.status}`));
            lastError = `POST ${sku} [HTTP ${postRes.status}]: ${errDetail}`;
            console.error(lastError);
          }
        } catch (err: any) {
          lastError = `POST ${sku} fallo de red: ${err?.message || err}`;
          console.error(`Error insertando nuevo producto ${sku}:`, err);
        }
      }

      // --- INGESTA DE VARIANTES EN PUBLIC.PRODUCT_VARIANTS ---
      const targetId = existing?.id || (prodBySku.get(sku) as any)?.id;
      if (targetId) {
        let rawVariants: any[] = [];
        if (Array.isArray(p.variantes)) {
          rawVariants = p.variantes;
        } else if (typeof p.variantes === 'string' && p.variantes.trim().startsWith('[')) {
          try {
            rawVariants = JSON.parse(p.variantes);
          } catch {}
        }

        if (rawVariants.length > 0) {
          for (const v of rawVariants) {
            const vColor = v.color || null;
            const vCleanColor = (vColor || 'VAR').toUpperCase().replace(/[^A-Z0-9]/g, '');
            const vSku = v.variant_sku || `${sku}-${vCleanColor}`;
            const vImg = v.imagen_url || imageUrl;
            const vStock = Number(v.stock ?? 10);

            try {
              await fetch(`${SUPABASE_URL}/rest/v1/product_variants`, {
                method: 'POST',
                headers: {
                  ...headers,
                  Prefer: 'resolution=merge-duplicates'
                },
                body: JSON.stringify({
                  product_id: targetId,
                  variant_sku: vSku,
                  attribute_color: vColor,
                  image_url: vImg,
                  stock: vStock,
                  price_adjustment: 0,
                  updated_at: new Date().toISOString()
                })
              });

              // Si existía un producto viejo duplicado con este SKU de color, eliminarlo de products
              if (prodBySku.has(vSku)) {
                const oldDup = prodBySku.get(vSku);
                if (oldDup && oldDup.id !== targetId) {
                  await fetch(`${SUPABASE_URL}/rest/v1/products?id=eq.${oldDup.id}`, {
                    method: 'DELETE',
                    headers
                  });
                  prodBySku.delete(vSku);
                }
              }
            } catch (vErr) {
              console.warn(`Error guardando variante ${vSku}:`, vErr);
            }
          }
        }
      }
    }

    if (insertedProducts === 0 && updatedProducts === 0 && productsToMigrate.length > 0) {
      return Response.json(
        {
          success: false,
          error: `No se pudo registrar ni actualizar ningún producto en Supabase (${productsToMigrate.length} productos procesados pero las operaciones de inserción fallaron). Causa: ${lastError || 'Error de permisos o esquema'}.`
        },
        { status: 500 }
      );
    }

    await logActivity({
      section: 'scraping_stock',
      action: price_strategy === 'stock_only' ? 'refill_sync' : 'catalog_sync',
      title: `Sincronización (${price_strategy}): ${insertedProducts} nuevos, ${refilledSkus.length} repuestos, ${outOfStockSkus.length} agotados`,
      actor: body.triggered_by || 'Scraper Coronel',
      details: {
        category,
        price_strategy,
        default_retail_margin,
        default_wholesale_margin,
        inserted_products: insertedProducts,
        updated_products: updatedProducts,
        refilled_count: refilledSkus.length,
        out_of_stock_count: outOfStockSkus.length,
        refilled_skus_sample: refilledSkus.slice(0, 25),
        out_of_stock_skus_sample: outOfStockSkus.slice(0, 25),
        new_skus_sample: newSkus.slice(0, 25)
      }
    });

    return Response.json({
      success: true,
      migrated_products: insertedProducts + updatedProducts,
      inserted_products: insertedProducts,
      updated_products: updatedProducts,
      refilled_count: refilledSkus.length,
      out_of_stock_count: outOfStockSkus.length,
      preserved_prices: preservedPricesCount,
      price_strategy,
      created_categories: createdCategories.length,
      created_subcategories: createdSubcategories.length,
      created_sub_subcategories: createdSubSubcategories.length,
      categories_list: createdCategories,
      message: `¡Migración completada! ${insertedProducts} nuevos registrados, ${updatedProducts} actualizados (${preservedPricesCount} con precios protegidos).`
    });
  } catch (error: any) {
    console.error('Error durante la migración de productos:', error);
    return Response.json(
      { success: false, error: error.message || 'Error desconocido durante la migración' },
      { status: 500 }
    );
  }
}
