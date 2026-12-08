'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useUser } from '@clerk/nextjs';
import { StoreProduct, ProductSortOption } from '@/types/store';
import { fetchStoreProductsWithMeta } from '@/lib/store-service';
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
import { pickWeeklyHomeShowcase } from '@/lib/weekly-selection';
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

  const { favoriteIds, showOnlyFavorites, setShowOnlyFavorites } = useFavoritesStore();

  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [searchMetadata, setSearchMetadata] = useState<SearchMatchMetadata | undefined>(undefined);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Carga de productos (carga rápida inicial de 60 en portada + hidratación completa en segundo plano)
  useEffect(() => {
    let isMounted = true;
    const isInitialHome =
      selectedCategory === 'all' &&
      selectedSubcategory === 'all' &&
      !searchQuery.trim() &&
      products.length === 0;

    setIsLoading(true);

    fetchStoreProductsWithMeta({
      category: selectedCategory,
      subcategory: selectedSubcategory,
      search: searchQuery,
      sort: sortOption,
      onlyInStock,
      limit: isInitialHome ? 60 : undefined
    })
      .then((data) => {
        if (!isMounted) return;
        setProducts(data.products);
        setSearchMetadata(data.searchMetadata);
        setIsLoading(false);

        if (isInitialHome) {
          fetchStoreProductsWithMeta({
            category: selectedCategory,
            subcategory: selectedSubcategory,
            search: searchQuery,
            sort: sortOption,
            onlyInStock
          })
            .then((fullData) => {
              if (isMounted && fullData.products.length > data.products.length) {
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
    };
  }, [selectedCategory, selectedSubcategory, searchQuery, sortOption, onlyInStock]);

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
      return featured.length > 0 ? featured.slice(0, row.limit) : products.slice(0, row.limit);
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
    return pickWeeklyHomeShowcase(products, bottomVisibleCount);
  }, [products, isCuratedHome, bottomVisibleCount]);

  const handleResetHome = () => {
    setSelectedCategory('all');
    setSelectedSubcategory('all');
    setSearchQuery('');
    setShowOnlyFavorites(false);
    setOnlyInStock(false);
    setSortOption('popular');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSelectCategory = (cat: string, subcat: string = 'all') => {
    setSelectedCategory(cat);
    setSelectedSubcategory(subcat);
    setSearchQuery('');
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
    setSelectedCategory('all');
    setSelectedSubcategory('all');
    setSearchQuery(brandName);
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
          setSearchQuery(q);
          if (q.trim()) {
            setSelectedCategory('all');
            setSelectedSubcategory('all');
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
                  onQuickView={setQuickViewProduct}
                />
              );
            })}
        </div>
      )}

      {/* Cuadrícula Principal de Productos */}
      <main id="catalogo-productos" className="flex-1">
        {isAuthLoaded && !isSignedIn && isFilteredView ? (
          <section className="max-w-3xl mx-auto px-4 py-14 text-center space-y-4">
            <div className="p-8 rounded-3xl border border-[#E63946]/30 bg-card shadow-xl space-y-4">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E63946]/10 text-[#E63946] text-xs font-bold">
                Acceso exclusivo para clientes registrados
              </span>
              <h2 className="text-2xl sm:text-3xl font-bebas tracking-wide text-foreground">
                Inicia sesión para ver todo el catálogo
              </h2>
              <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">
                Registrate gratis o inicia sesión con tu cuenta para buscar, explorar todas las categorías y ver los más de 1.800 productos disponibles.
              </p>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                <Link
                  href="/sign-in"
                  className="px-6 py-3 rounded-xl bg-[#E63946] hover:bg-[#d62839] text-white font-semibold text-xs sm:text-sm shadow-lg shadow-[#E63946]/30 transition-all"
                >
                  Iniciar sesión
                </Link>
                <Link
                  href="/sign-up"
                  className="px-6 py-3 rounded-xl border border-border bg-background hover:bg-muted text-foreground font-semibold text-xs sm:text-sm transition-all"
                >
                  Crear cuenta
                </Link>
                <button
                  type="button"
                  onClick={handleResetHome}
                  className="px-4 py-3 rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  Volver a la portada
                </button>
              </div>
            </div>
          </section>
        ) : isLoading ? (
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
              onQuickView={setQuickViewProduct}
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
                        Lo destacado de la semana
                      </span>
                    </h2>
                    <p className="text-xs text-[#6C757D] mt-0.5">
                      Selección variada de categorías actualizada automáticamente cada semana.
                    </p>
                  </div>
                </div>

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 sm:gap-5">
                  {weeklyShowcase.bottomProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onQuickView={setQuickViewProduct}
                    />
                  ))}
                </div>

                {/* Botón Ver más / Mostrar menos (bloqueado si no inició sesión) */}
                {isAuthLoaded && !isSignedIn ? (
                  <div className="mt-8 p-6 rounded-2xl border border-[#E63946]/30 bg-card/80 text-center space-y-3">
                    <p className="text-sm font-bold text-foreground">
                      ¿Quieres ver todos los productos del catálogo?
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Inicia sesión o crea tu cuenta para desbloquear el catálogo completo.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                      <Link
                        href="/sign-in"
                        className="px-6 py-2.5 rounded-xl bg-[#E63946] hover:bg-[#d62839] text-white font-semibold text-xs sm:text-sm shadow-md shadow-[#E63946]/25 transition-all"
                      >
                        Iniciar sesión para ver más
                      </Link>
                      <Link
                        href="/sign-up"
                        className="px-5 py-2.5 rounded-xl border border-border bg-background hover:bg-muted text-foreground font-semibold text-xs sm:text-sm transition-all"
                      >
                        Crear cuenta
                      </Link>
                    </div>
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
