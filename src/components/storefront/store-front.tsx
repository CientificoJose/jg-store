'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useUser } from '@clerk/nextjs';
import { StoreProduct, ProductSortOption } from '@/types/store';
import { fetchStoreProductsWithMeta, hasWarmCategoryCache } from '@/lib/store-service';
import { SearchMatchMetadata } from '@/lib/search-engine';
import { useFavoritesStore } from '@/hooks/use-favorites-store';
import { useStoreConfigStore } from '@/hooks/use-store-config-store';
import { useCategories } from '@/hooks/use-categories';
import { CATEGORY_MAP } from '@/constants/categories';
import { StoreHeader } from './store-header';
import { CategoryBar } from './category-bar';
import { HeroBanner } from './hero-banner';
import { CategoryShowcase } from './category-showcase';
import { HorizontalProductRow } from './horizontal-product-row';
import { ProductGrid } from './product-grid';
import { ProductCard } from './product-card';
import { WeeklyFeaturedSpotlight } from './weekly-featured-spotlight';
import { CustomerProfileModal } from './customer-profile-modal';
import { SessionActivityTracker } from '@/components/layout/session-activity-tracker';
import { pickWeeklyHomeShowcase, seededShuffle } from '@/lib/weekly-selection';
import { CartDrawer } from './cart-drawer';
import { OrderSuccessModal } from './order-success-modal';
import { ProductQuickView } from './product-quick-view';
import { StoreFooter } from './store-footer';
import { INITIAL_PRODUCTS } from '@/constants/initial-catalog';

const handleExploreCatalog = () => {
  const gridEl = document.getElementById('catalogo-productos');
  if (gridEl) {
    gridEl.scrollIntoView({ behavior: 'smooth' });
  }
};

export function StoreFront() {
  const { isLoaded: isAuthLoaded, isSignedIn } = useUser();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortOption, setSortOption] = useState<ProductSortOption>('popular');
  const [onlyInStock, setOnlyInStock] = useState<boolean>(false);
  const [quickViewProduct, setQuickViewProduct] = useState<StoreProduct | null>(null);
  const [bottomVisibleCount, setBottomVisibleCount] = useState<number>(5);
  const [showAuthPromptModal, setShowAuthPromptModal] = useState<boolean>(false);
  const [rotationSeed, setRotationSeed] = useState<number>(0);

  useEffect(() => {
    setRotationSeed(Math.floor(Math.random() * 1_000_000_000) + 1);
  }, []);

  // Sincronizar navegación por categorías/búsqueda con el historial del navegador
  // para que al presionar "Atrás" desde una categoría vuelva a la portada y no al login.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const applyFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const urlCat = params.get('categoria') || 'all';
      const urlSub = params.get('subcategoria') || 'all';
      const urlSearch = params.get('buscar') || '';
      setSelectedCategory(urlCat);
      setSelectedSubcategory(urlSub);
      setSearchQuery(urlSearch);
    };

    applyFromUrl();
    window.addEventListener('popstate', applyFromUrl);
    return () => window.removeEventListener('popstate', applyFromUrl);
  }, []);

  const pushStoreHistory = (cat: string, subcat: string, search: string) => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams();
    if (cat && cat !== 'all') params.set('categoria', cat);
    if (subcat && subcat !== 'all') params.set('subcategoria', subcat);
    if (search.trim()) params.set('buscar', search.trim());
    const qs = params.toString();
    const nextUrl = qs ? `/?${qs}` : '/';
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (currentUrl !== nextUrl) {
      window.history.pushState({ cat, subcat, search }, '', nextUrl);
    }
  };

  const { favoriteIds, showOnlyFavorites, setShowOnlyFavorites } = useFavoritesStore();

  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [searchMetadata, setSearchMetadata] = useState<SearchMatchMetadata | undefined>(undefined);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Carga de productos: búsqueda rápida en servidor o carga progresiva por categoría/portada
  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();
    const trimmedSearch = searchQuery.trim();
    const effectiveOnlyInStock = !trimmedSearch ? true : onlyInStock;

    if (trimmedSearch) {
      setIsLoading(true);
      const params = new URLSearchParams({
        q: trimmedSearch,
        category: selectedCategory,
        subcategory: selectedSubcategory,
        sort: sortOption,
        onlyInStock: String(effectiveOnlyInStock),
        limit: '48'
      });

      fetch(`/api/storefront/search?${params.toString()}`, {
        signal: controller.signal
      })
        .then((res) => {
          if (!res.ok) throw new Error('Search failed');
          return res.json();
        })
        .then((data) => {
          if (!isMounted || controller.signal.aborted) return;
          setProducts(Array.isArray(data.products) ? data.products : []);
          setSearchMetadata(data.searchMetadata);
          setIsLoading(false);
        })
        .catch((err) => {
          if (err?.name === 'AbortError' || !isMounted) return;
          setIsLoading(false);
        });

      return () => {
        isMounted = false;
        controller.abort();
      };
    }

    const isInitialHome =
      selectedCategory === 'all' &&
      selectedSubcategory === 'all' &&
      products.length === 0;

    const isColdCategory =
      selectedCategory !== 'all' &&
      selectedSubcategory === 'all' &&
      !hasWarmCategoryCache(selectedCategory);

    const fastLimit = isInitialHome ? 60 : isColdCategory ? 48 : undefined;

    // Si ya tenemos caché caliente para esta categoría, no hace falta flashear skeleton
    if (!hasWarmCategoryCache(selectedCategory)) {
      setIsLoading(true);
    }

    fetchStoreProductsWithMeta({
      category: selectedCategory,
      subcategory: selectedSubcategory,
      search: '',
      sort: sortOption,
      onlyInStock: effectiveOnlyInStock,
      limit: fastLimit
    })
      .then((data) => {
        if (!isMounted) return;
        setProducts(data.products);
        setSearchMetadata(data.searchMetadata);
        setIsLoading(false);

        if (fastLimit) {
          fetchStoreProductsWithMeta({
            category: selectedCategory,
            subcategory: selectedSubcategory,
            search: '',
            sort: sortOption,
            onlyInStock: effectiveOnlyInStock
          })
            .then((fullData) => {
              if (isMounted && fullData.products.length >= data.products.length) {
                setProducts(fullData.products);
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [selectedCategory, selectedSubcategory, searchQuery, sortOption, onlyInStock]);

  const handleOpenQuickView = (product: StoreProduct) => {
    setQuickViewProduct(product);
    fetch(`/api/products/${encodeURIComponent(product.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((full) => {
        if (!full) return;
        const details = full.data ?? full;
        if (details?.id) {
          setQuickViewProduct((prev) =>
            prev && prev.id === String(details.id)
              ? {
                  ...prev,
                  description: details.description ?? prev.description,
                  images:
                    Array.isArray(details.images) && details.images.length > 0
                      ? details.images
                      : prev.images,
                  product_variants: Array.isArray(details.product_variants)
                    ? details.product_variants
                    : prev.product_variants
                }
              : prev
          );
        }
      })
      .catch(() => {});
  };

  // Si se activa el filtro de favoritos, hacer scroll hacia el catálogo
  useEffect(() => {
    if (showOnlyFavorites) {
      const gridEl = document.getElementById('catalogo-productos');
      if (gridEl) {
        gridEl.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [showOnlyFavorites]);


  const landing = useStoreConfigStore((s) => s.landing);

  // Productos filtrados para visualización (con soporte de favoritos y límite de 20 como máximo en catálogo general)
  const displayedProducts = useMemo(() => {
    if (showOnlyFavorites) {
      return products.filter((p) => favoriteIds.includes(p.id));
    }
    // Si estamos en la vista general (sin búsqueda activa y sin categoría específica), limitar a 20 como máximo
    if (selectedCategory === 'all' && selectedSubcategory === 'all' && !searchQuery.trim()) {
      const maxLimit = landing.catalogMaxProducts ?? 20;
      return products.slice(0, maxLimit);
    }
    return products;
  }, [products, showOnlyFavorites, favoriteIds, selectedCategory, selectedSubcategory, searchQuery, landing.catalogMaxProducts]);

  const { categories: dynamicCategories } = useCategories();

  // Título dinámico de la sección
  const categoryTitle = useMemo(() => {
    if (showOnlyFavorites) {
      return `Mis Productos Favoritos (${displayedProducts.length})`;
    }
    if (searchQuery.trim()) {
      return `Resultados para "${searchQuery.trim()}"`;
    }
    if (selectedCategory === 'all' && selectedSubcategory === 'all') {
      return landing.catalogSectionTitle || 'Catálogo de Productos';
    }
    const cat =
      dynamicCategories.find((c) => c.slug === selectedCategory) ||
      CATEGORY_MAP.get(selectedCategory);
    if (selectedSubcategory && selectedSubcategory !== 'all') {
      const sub = cat?.subcategories?.find((s) => s.slug === selectedSubcategory);
      if (sub) {
        return `${cat?.name || 'Categoría'}: ${sub.name}`;
      }
    }
    return cat ? cat.name : 'Productos';
  }, [
    showOnlyFavorites,
    displayedProducts.length,
    searchQuery,
    selectedCategory,
    selectedSubcategory,
    landing.catalogSectionTitle,
    dynamicCategories
  ]);

  const handleResetFilters = () => {
    setSelectedCategory('all');
    setSelectedSubcategory('all');
    setSearchQuery('');
    setSortOption('popular');
    setOnlyInStock(false);
    setShowOnlyFavorites(false);
  };

  // Productos recomendados para búsquedas sin resultados
  const recommendedProducts = useMemo(() => {
    return products.length > 0 ? products.slice(0, 8) : INITIAL_PRODUCTS.slice(0, 8);
  }, [products]);


  // Computar productos para cada fila horizontal de la landing
  const getRowProducts = (row: (typeof landing.productRows)[0]) => {
    if (row.type === 'trending') {
      const featured = products.filter((p) => p.featured);
      const pool = featured.length > 0 ? featured : products;
      const rotated = rotationSeed > 0 ? seededShuffle(pool, rotationSeed) : pool;
      return rotated.slice(0, row.limit);
    }
    if (row.type === 'wholesale') {
      const wholesale = products.filter(
        (p) => (p.retail_price - p.wholesale_price) / p.retail_price >= 0.25 || p.min_wholesale_qty <= 6
      );
      return wholesale.length > 0 ? wholesale.slice(0, row.limit) : products.slice(0, row.limit);
    }
    if (row.type === 'category' && row.categorySlug) {
      return products.filter((p) => p.category_slug === row.categorySlug).slice(0, row.limit);
    }
    return products.slice(0, row.limit);
  };

  const isSearching = searchQuery.trim().length > 0;
  const isCategorySelected =
    (selectedCategory && selectedCategory !== 'all') ||
    (selectedSubcategory && selectedSubcategory !== 'all');
  const isFilteredView = isSearching || isCategorySelected;
  const isCuratedHome = !isFilteredView && !showOnlyFavorites;

  const weeklyShowcase = useMemo(() => {
    if (!isCuratedHome) {
      return {
        topProducts: [],
        featuredProduct: null,
        bottomProducts: [],
        hasMoreBottom: false,
        remainingCount: 0
      };
    }
    return pickWeeklyHomeShowcase(products, bottomVisibleCount, rotationSeed);
  }, [products, isCuratedHome, bottomVisibleCount, rotationSeed]);

  const handleResetHome = () => {
    setSelectedCategory('all');
    setSelectedSubcategory('all');
    setSearchQuery('');
    setShowOnlyFavorites(false);
    setOnlyInStock(false);
    setSortOption('popular');
    pushStoreHistory('all', 'all', '');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSelectCategory = (cat: string, subcat: string = 'all') => {
    if (isAuthLoaded && !isSignedIn && (cat !== 'all' || subcat !== 'all')) {
      setShowAuthPromptModal(true);
      return;
    }
    setSelectedCategory(cat);
    setSelectedSubcategory(subcat);
    setSearchQuery('');
    pushStoreHistory(cat, subcat, '');
    if (cat !== 'all') {
      setTimeout(() => {
        const gridEl = document.getElementById('catalogo-productos');
        if (gridEl) {
          gridEl.scrollIntoView({ behavior: 'smooth' });
        }
      }, 50);
    }
  };

  const handleSelectBrand = (brandName: string) => {
    if (isAuthLoaded && !isSignedIn) {
      setShowAuthPromptModal(true);
      return;
    }
    setSelectedCategory('all');
    setSelectedSubcategory('all');
    setSearchQuery(brandName);
    pushStoreHistory('all', 'all', brandName);
    setTimeout(() => {
      const gridEl = document.getElementById('catalogo-productos');
      if (gridEl) {
        gridEl.scrollIntoView({ behavior: 'smooth' });
      }
    }, 50);
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground selection:bg-[#E63946] selection:text-white font-gotham transition-colors duration-200">
      {/* Header Fijo */}
      <StoreHeader
        searchQuery={searchQuery}
        selectedCategory={selectedCategory}
        selectedSubcategory={selectedSubcategory}
        onSearchChange={(q) => {
          if (isAuthLoaded && !isSignedIn && q.trim()) {
            setShowAuthPromptModal(true);
            return;
          }
          setSearchQuery(q);
          if (q.trim()) {
            setSelectedCategory('all');
            setSelectedSubcategory('all');
            pushStoreHistory('all', 'all', q);
          } else {
            pushStoreHistory(selectedCategory, selectedSubcategory, '');
          }
        }}
        onSelectCategory={handleSelectCategory}
        onResetHome={handleResetHome}
      />

      {/* Hero Banner con Carrusel Promocional (se oculta al realizar una búsqueda o seleccionar una categoría para mostrar directamente el catálogo filtrado estilo Mercado Libre) */}
      {!isFilteredView && (
        <HeroBanner
          onExploreCatalog={handleExploreCatalog}
          onSelectCategory={handleSelectCategory}
        />
      )}

      {/* Vitrina de Categorías con Fotos Miniatura (Inspiración SHOPLUXE) */}
      {!isFilteredView && !showOnlyFavorites && landing.showCategoryCards && (
        <CategoryShowcase
          selectedCategory={selectedCategory}
          onSelectCategory={handleSelectCategory}
          style={landing.categoryStyle}
        />
      )}

      {/* Barra de 24 Categorías Pegajosa (Texto plano / Pills - Controlada desde Configuración) */}
      {!isFilteredView && !showOnlyFavorites && landing.showCategoryPillsBar && (
        <CategoryBar
          selectedCategory={selectedCategory}
          onSelectCategory={handleSelectCategory}
        />
      )}

      {/* Filas de Productos Horizontales "de costado" configurables desde el panel de control */}
      {!isFilteredView && selectedCategory === 'all' && !showOnlyFavorites && (
        <div>
          {landing.productRows
            .filter((row) => row.enabled)
            .map((row) => {
              const rowItems = getRowProducts(row);
              if (rowItems.length === 0) return null;
              return (
                <HorizontalProductRow
                  key={row.id}
                  id={row.id}
                  title={row.title}
                  subtitle={row.subtitle}
                  products={rowItems}
                  categorySlug={row.categorySlug}
                  onSelectCategory={handleSelectCategory}
                  onQuickView={handleOpenQuickView}
                />
              );
            })}
        </div>
      )}

      {/* Cuadrícula Principal de Productos */}
      <main id="catalogo-productos" className="flex-1">
        {isFilteredView && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-1 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleResetHome}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-colors cursor-pointer"
            >
              <span>← Volver a la portada</span>
            </button>
          </div>
        )}
        {isLoading ? (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
            <div className="h-7 w-52 rounded-lg bg-muted/50 animate-pulse" />
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 sm:gap-5">
              {[1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  className="rounded-2xl border border-border/60 bg-card/60 p-3 space-y-3 animate-pulse"
                >
                  <div className="aspect-square rounded-xl bg-muted/50" />
                  <div className="h-3 w-1/2 rounded bg-muted/50" />
                  <div className="h-4 w-4/5 rounded bg-muted/60" />
                  <div className="h-9 w-full rounded-xl bg-muted/50" />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            <ProductGrid
              products={isCuratedHome ? weeklyShowcase.topProducts : displayedProducts}
              categoryTitle={categoryTitle}
              categorySlug={selectedCategory}
              onSelectCategory={handleSelectCategory}
              sortOption={sortOption}
              onSortChange={setSortOption}
              onlyInStock={onlyInStock}
              onToggleInStock={() => setOnlyInStock((v) => !v)}
              onResetFilters={handleResetFilters}
              onQuickView={handleOpenQuickView}
              searchQuery={searchQuery}
              onClearSearch={() => setSearchQuery('')}
              recommendedProducts={recommendedProducts}
              searchMetadata={searchMetadata}
              isCuratedHome={isCuratedHome}
            />

            {/* Bloque Central: Producto Destacado Semanal al Azar */}
            {isCuratedHome && weeklyShowcase.featuredProduct && (
              <WeeklyFeaturedSpotlight product={weeklyShowcase.featuredProduct} />
            )}

            {/* Bloque Inferior: Esto te puede interesar / Lo destacado de la semana (5 productos) */}
            {isCuratedHome && weeklyShowcase.bottomProducts.length > 0 && (
              <section
                aria-label="Esto te puede interesar"
                className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-2 pb-10 font-gotham"
              >
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-5 border-b border-border/80">
                  <div>
                    <h2 className="text-2xl sm:text-3xl font-bebas tracking-wide text-foreground flex items-center gap-2.5 flex-wrap">
                      <span>Esto te puede interesar</span>
                      <span className="text-xs font-gotham font-semibold px-2.5 py-0.5 rounded-full bg-[#D4A017]/15 text-[#D4A017] border border-[#D4A017]/30">
                        Tendencias al azar
                      </span>
                    </h2>
                    <p className="text-xs text-[#6C757D] mt-0.5">
                      Selección variada de productos en tendencia que rota automáticamente en cada visita.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRotationSeed(Math.floor(Math.random() * 1_000_000_000) + 1)}
                    className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-all cursor-pointer shrink-0"
                  >
                    <span>↻ Rotar tendencias</span>
                  </button>
                </div>

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 sm:gap-5">
                  {weeklyShowcase.bottomProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onQuickView={handleOpenQuickView}
                    />
                  ))}
                </div>

                {/* Botón Ver más / Mostrar menos (si no inició sesión, pregunta antes) */}
                {isAuthLoaded && !isSignedIn ? (
                  <div className="mt-8 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowAuthPromptModal(true)}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#E63946] hover:bg-[#d62839] text-white font-semibold text-xs sm:text-sm shadow-lg shadow-[#E63946]/25 transition-all cursor-pointer"
                    >
                      <span>Ver más productos</span>
                    </button>
                  </div>
                ) : (weeklyShowcase.hasMoreBottom || bottomVisibleCount > 5) && (
                  <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                    {weeklyShowcase.hasMoreBottom && (
                      <button
                        type="button"
                        onClick={() => setBottomVisibleCount((prev) => prev + 10)}
                        className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#E63946] hover:bg-[#d62839] text-white font-semibold text-xs sm:text-sm shadow-lg shadow-[#E63946]/25 hover:shadow-xl transition-all cursor-pointer active:scale-95"
                      >
                        <span>Ver más productos</span>
                        <span className="text-[11px] font-normal text-white/85">
                          (+{Math.min(10, weeklyShowcase.remainingCount)})
                        </span>
                      </button>
                    )}

                    {bottomVisibleCount > 5 && (
                      <button
                        type="button"
                        onClick={() => setBottomVisibleCount(5)}
                        className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl border border-border bg-card hover:bg-muted text-foreground font-semibold text-xs sm:text-sm transition-all cursor-pointer"
                      >
                        <span>Mostrar menos</span>
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {/* Modal de Aviso para Iniciar Sesión cuando quiere ver más productos */}
      {showAuthPromptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm font-gotham animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-2xl space-y-4 text-center">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-[#E63946]/15 border border-[#E63946]/30 text-[#E63946] flex items-center justify-center">
              <span className="text-xl font-bold">🔒</span>
            </div>
            <h3 className="text-2xl font-bebas tracking-wide text-foreground">
              ¿Quieres iniciar sesión para ver más productos?
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Para explorar todo el catálogo, buscar artículos o filtrar por categorías necesitas iniciar sesión. Si prefieres, puedes seguir viendo la portada principal.
            </p>
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2.5">
              <Link
                href="/sign-in"
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-[#E63946] hover:bg-[#d62839] text-white font-semibold text-xs sm:text-sm shadow-md shadow-[#E63946]/25 transition-all"
              >
                Sí, iniciar sesión
              </Link>
              <button
                type="button"
                onClick={() => setShowAuthPromptModal(false)}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-border bg-background hover:bg-muted text-foreground font-semibold text-xs sm:text-sm transition-all cursor-pointer"
              >
                No, seguir en la portada
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Registro de sesión de cliente en Bitácora y Modal de Perfil */}
      <SessionActivityTracker />
      <CustomerProfileModal />

      {/* Modal de Vista Rápida */}
      <ProductQuickView
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
      />

      {/* Drawer del Carrito */}
      <CartDrawer />

      {/* Pantalla de Confirmación Post-Pedido (Éxito & Datos Bancarios 10% OFF) */}
      <OrderSuccessModal />


      {/* Pie de Página */}
      <StoreFooter
        onSelectCategory={handleSelectCategory}
        onResetHome={handleResetHome}
        onSelectBrand={handleSelectBrand}
      />
    </div>
  );
}
