'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { StoreProduct, ProductSortOption } from '@/types/store';
import { ProductCard } from './product-card';
import { Icons } from '@/components/icons';
import { SearchMatchMetadata } from '@/lib/search-engine';
import { SearchSidebarFilter } from './search-sidebar-filter';
import { useStoreConfigStore } from '@/hooks/use-store-config-store';
import { STORE_VISIBILITY } from '@/config/visibility.config';

interface ProductGridProps {
  products: StoreProduct[];
  categoryTitle: string;
  categorySlug: string;
  onSelectCategory?: (slug: string) => void;
  sortOption: ProductSortOption;
  onSortChange: (sort: ProductSortOption) => void;
  onlyInStock: boolean;
  onToggleInStock: () => void;
  onResetFilters: () => void;
  onQuickView: (product: StoreProduct) => void;
  searchQuery?: string;
  onClearSearch?: () => void;
  recommendedProducts?: StoreProduct[];
  searchMetadata?: SearchMatchMetadata;
  isCuratedHome?: boolean;
}

export function ProductGrid({
  products,
  categoryTitle,
  categorySlug,
  onSelectCategory,
  sortOption,
  onSortChange,
  onlyInStock,
  onToggleInStock,
  onResetFilters,
  onQuickView,
  searchQuery,
  onClearSearch,
  recommendedProducts = [],
  searchMetadata,
  isCuratedHome = false
}: ProductGridProps) {
  const isSearchMode = Boolean(searchQuery?.trim());
  const isCategoryMode = Boolean(categorySlug) && categorySlug !== 'all';
  const isFilterMode = isSearchMode || isCategoryMode;
  const isFilterEmpty = isFilterMode && products.length === 0;

  const showOfficialStoreFilter = useStoreConfigStore((s) => s.landing?.showOfficialStoreFilter ?? false);
  const showInStockSidebarFilter = useStoreConfigStore((s) => s.landing?.showInStockSidebarFilter ?? false);
  const showWholesaleSidebarFilter = useStoreConfigStore((s) => s.landing?.showWholesaleSidebarFilter ?? false);

  // Estados locales de filtrado lateral estilo Mercado Libre
  const [facetCategory, setFacetCategory] = useState<string>('all');
  const [facetSubcategory, setFacetSubcategory] = useState<string>('');
  const [facetBrand, setFacetBrand] = useState<string>('');
  const [facetMinPrice, setFacetMinPrice] = useState<number | null>(null);
  const [facetMaxPrice, setFacetMaxPrice] = useState<number | null>(null);
  const [facetWholesaleOnly, setFacetWholesaleOnly] = useState<boolean>(false);
  const [facetOfficialOnly, setFacetOfficialOnly] = useState<boolean>(false);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState<boolean>(false);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const ITEMS_PER_PAGE = 24;

  // Reiniciar filtros por facetas cada vez que se busca un término nuevo o cambia la categoría principal
  useEffect(() => {
    setFacetCategory('all');
    setFacetSubcategory('');
    setFacetBrand('');
    setCurrentPage(1);
    setFacetMinPrice(null);
    setFacetMaxPrice(null);
    setFacetWholesaleOnly(false);
    setFacetOfficialOnly(false);
    setIsMobileFilterOpen(false);
  }, [searchQuery, categorySlug]);

  const handleResetFacets = () => {
    setFacetCategory('all');
    setFacetSubcategory('');
    setFacetBrand('');
    setFacetMinPrice(null);
    setFacetMaxPrice(null);
    setFacetWholesaleOnly(false);
    setFacetOfficialOnly(false);
  };

  // Filtrado de productos basado en las facetas seleccionadas en la barra lateral
  const displayedProducts = useMemo(() => {
    if (!isFilterMode) return products;

    return products.filter((p) => {
      // Filtro por subcategoría lateral
      if (facetSubcategory && p.subcategory_slug !== facetSubcategory) {
        return false;
      }
      // Filtro por categoría lateral (si en modo búsqueda global se pulsa una categoría)
      if (facetCategory !== 'all' && p.category_slug !== facetCategory) {
        return false;
      }
      // Filtro por marca
      if (facetBrand) {
        const pBrand = p.brand || p.tags?.[0] || 'JG Selección';
        if (pBrand !== facetBrand) return false;
      }
      // Rango de precio
      if (facetMinPrice !== null && p.retail_price < facetMinPrice) {
        return false;
      }
      if (facetMaxPrice !== null && p.retail_price > facetMaxPrice) {
        return false;
      }
      // Solo ofertas con descuento mayorista alto (>= 20%)
      if (showWholesaleSidebarFilter && facetWholesaleOnly) {
        const discount = (p.retail_price - p.wholesale_price) / p.retail_price;
        if (discount < 0.2) return false;
      }
      // Filtro de tienda oficial (solo si está activado en configuración de la tienda)
      if (showOfficialStoreFilter && facetOfficialOnly && !p.featured) {
        return false;
      }
      return true;
    });
  }, [
    products,
    isFilterMode,
    facetSubcategory,
    facetCategory,
    facetBrand,
    facetMinPrice,
    facetMaxPrice,
    showWholesaleSidebarFilter,
    facetWholesaleOnly,
    showOfficialStoreFilter,
    facetOfficialOnly
  ]);

  const activeFiltersCount = useMemo(() => {
    return [
      facetCategory !== 'all',
      facetSubcategory !== '',
      facetBrand !== '',
      showInStockSidebarFilter && onlyInStock,
      showWholesaleSidebarFilter && facetWholesaleOnly,
      showOfficialStoreFilter && facetOfficialOnly,
      facetMinPrice !== null || facetMaxPrice !== null
    ].filter(Boolean).length;
  }, [
    facetCategory,
    facetSubcategory,
    facetBrand,
    showInStockSidebarFilter,
    onlyInStock,
    showWholesaleSidebarFilter,
    facetWholesaleOnly,
    showOfficialStoreFilter,
    facetOfficialOnly,
    facetMinPrice,
    facetMaxPrice
  ]);

  // Nombre de la subcategoría activa para breadcrumbs
  const activeSubcategoryName = useMemo(() => {
    if (!facetSubcategory) return '';
    const match = products.find((p) => p.subcategory_slug === facetSubcategory);
    return match?.subcategory_name || facetSubcategory;
  }, [products, facetSubcategory]);

  // Reiniciar a página 1 cuando cambian filtros laterales u ordenamiento
  useEffect(() => {
    setCurrentPage(1);
  }, [
    facetCategory,
    facetSubcategory,
    facetBrand,
    facetMinPrice,
    facetMaxPrice,
    facetWholesaleOnly,
    facetOfficialOnly,
    onlyInStock,
    sortOption,
    displayedProducts.length
  ]);

  const totalPages = Math.max(1, Math.ceil(displayedProducts.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedProducts = useMemo(() => {
    const start = (safePage - 1) * ITEMS_PER_PAGE;
    return displayedProducts.slice(start, start + ITEMS_PER_PAGE);
  }, [displayedProducts, safePage]);

  const handleGoToPage = (page: number) => {
    const next = Math.max(1, Math.min(totalPages, page));
    setCurrentPage(next);
    const gridEl = document.getElementById('catalogo-productos');
    if (gridEl) {
      gridEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const pageNumbers = useMemo(() => {
    const pages: Array<number | 'ellipsis'> = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
      return pages;
    }
    pages.push(1);
    if (safePage > 3) pages.push('ellipsis');
    const start = Math.max(2, safePage - 1);
    const end = Math.min(totalPages - 1, safePage + 1);
    for (let i = start; i <= end; i++) pages.push(i);
    if (safePage < totalPages - 2) pages.push('ellipsis');
    pages.push(totalPages);
    return pages;
  }, [totalPages, safePage]);

  return (
    <section
      className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 font-gotham ${
        isFilterEmpty ? 'py-3 sm:py-5' : 'py-6 sm:py-10'
      }`}
    >
      {/* Caso 1: Búsqueda o Categoría sin coincidencias */}
      {isFilterEmpty && (
        <div className="py-2 font-gotham space-y-5">
          <div className="p-3 sm:p-3.5 rounded-xl bg-card border border-border/70 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#E63946]/10 text-[#E63946] flex items-center justify-center shrink-0 border border-[#E63946]/20">
                <Icons.search className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-semibold text-foreground leading-snug">
                  {isSearchMode ? (
                    <>
                      No encontramos resultados para <span className="text-[#E63946]">"{searchQuery}"</span>
                    </>
                  ) : (
                    <>
                      No encontramos productos en el rubro <span className="text-[#E63946]">"{categoryTitle}"</span>
                    </>
                  )}
                </h3>
                <p className="text-[11px] text-[#6C757D] leading-tight">
                  Revisá la ortografía o mirá los productos destacados que te sugerimos abajo:
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
              {onClearSearch && isSearchMode && (
                <button
                  onClick={onClearSearch}
                  className="h-8 px-3 rounded-lg bg-[#E63946] hover:bg-[#d62839] text-white font-semibold text-xs transition-all cursor-pointer flex items-center gap-1.5 shadow-xs"
                >
                  <Icons.close className="w-3 h-3" />
                  <span>Limpiar búsqueda</span>
                </button>
              )}
              <button
                onClick={() => {
                  onResetFilters();
                  if (onSelectCategory) onSelectCategory('all');
                }}
                className="h-8 px-3 rounded-lg border border-border bg-muted/30 hover:bg-muted text-foreground font-semibold text-xs transition-all cursor-pointer"
              >
                Ver todo el catálogo
              </button>
            </div>
          </div>

          {/* Recomendaciones / Sugeridos */}
          {recommendedProducts.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h4 className="text-xl sm:text-2xl font-bebas tracking-wide text-foreground flex items-center gap-2">
                    <span>🔥 Productos Sugeridos de JG Store</span>
                    <span className="text-[11px] font-gotham font-semibold px-2 py-0.5 rounded-full bg-[#D4A017]/15 text-[#D4A017] border border-[#D4A017]/30">
                      Recomendados
                    </span>
                  </h4>
                  <p className="text-xs text-[#6C757D] font-gotham">
                    Los más vendidos y con stock inmediato en depósito:
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                {recommendedProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    onQuickView={onQuickView}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Caso 2: Modo Búsqueda o Modo Categoría con Productos -> Layout 2 Columnas Estilo Mercado Libre */}
      {isFilterMode && !isFilterEmpty && (
        <div className="flex flex-col md:flex-row items-start gap-6 lg:gap-8">
          {/* Columna Izquierda: Barra Lateral de Filtros (Desktop) */}
          <div className="hidden md:block w-64 lg:w-72 shrink-0 sticky top-20">
            <SearchSidebarFilter
              searchQuery={searchQuery || ''}
              categoryTitle={categoryTitle}
              categorySlug={categorySlug}
              totalResults={displayedProducts.length}
              matchedProducts={products}
              selectedCategory={categorySlug !== 'all' ? categorySlug : facetCategory}
              onSelectCategory={(slug) => {
                if (onSelectCategory) {
                  onSelectCategory(slug);
                } else {
                  setFacetCategory(slug);
                }
              }}
              selectedSubcategory={facetSubcategory}
              onSelectSubcategory={setFacetSubcategory}
              selectedBrand={facetBrand}
              onSelectBrand={setFacetBrand}
              showInStockFilter={showInStockSidebarFilter}
              onlyInStock={onlyInStock}
              onToggleInStock={onToggleInStock}
              showWholesaleFilter={showWholesaleSidebarFilter}
              wholesaleOnly={facetWholesaleOnly}
              onToggleWholesaleOnly={() => setFacetWholesaleOnly((v) => !v)}
              showOfficialStoreFilter={showOfficialStoreFilter}
              officialOnly={facetOfficialOnly}
              onToggleOfficialOnly={() => setFacetOfficialOnly((v) => !v)}
              minPrice={facetMinPrice}
              maxPrice={facetMaxPrice}
              onPriceChange={(min, max) => {
                setFacetMinPrice(min);
                setFacetMaxPrice(max);
              }}
              onResetFilters={handleResetFacets}
            />
          </div>

          {/* Modal Drawer para Filtros en Móviles */}
          {isMobileFilterOpen && (
            <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex md:hidden justify-end">
              <div className="w-[85%] max-w-sm h-full bg-background p-5 overflow-y-auto shadow-2xl animate-in slide-in-from-right duration-200">
                <SearchSidebarFilter
                  searchQuery={searchQuery || ''}
                  categoryTitle={categoryTitle}
                  categorySlug={categorySlug}
                  totalResults={displayedProducts.length}
                  matchedProducts={products}
                  selectedCategory={categorySlug !== 'all' ? categorySlug : facetCategory}
                  onSelectCategory={(slug) => {
                    if (onSelectCategory) {
                      onSelectCategory(slug);
                    } else {
                      setFacetCategory(slug);
                    }
                  }}
                  selectedSubcategory={facetSubcategory}
                  onSelectSubcategory={setFacetSubcategory}
                  selectedBrand={facetBrand}
                  onSelectBrand={setFacetBrand}
                  showInStockFilter={showInStockSidebarFilter}
                  onlyInStock={onlyInStock}
                  onToggleInStock={onToggleInStock}
                  showWholesaleFilter={showWholesaleSidebarFilter}
                  wholesaleOnly={facetWholesaleOnly}
                  onToggleWholesaleOnly={() => setFacetWholesaleOnly((v) => !v)}
                  showOfficialStoreFilter={showOfficialStoreFilter}
                  officialOnly={facetOfficialOnly}
                  onToggleOfficialOnly={() => setFacetOfficialOnly((v) => !v)}
                  minPrice={facetMinPrice}
                  maxPrice={facetMaxPrice}
                  onPriceChange={(min, max) => {
                    setFacetMinPrice(min);
                    setFacetMaxPrice(max);
                  }}
                  onResetFilters={handleResetFacets}
                  onCloseMobile={() => setIsMobileFilterOpen(false)}
                />
                <div className="sticky bottom-0 pt-4 pb-2 bg-background border-t border-border mt-6">
                  <button
                    onClick={() => setIsMobileFilterOpen(false)}
                    className="w-full py-2.5 rounded-xl bg-[#E63946] hover:bg-[#d62839] text-white font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    Ver {displayedProducts.length} {displayedProducts.length === 1 ? 'resultado' : 'resultados'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Columna Derecha: Barra Superior y Cuadrícula de Resultados */}
          <div className="flex-1 min-w-0 w-full space-y-5">
            {/* Breadcrumb de Navegación estilo Mercado Libre */}
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#6C757D] font-gotham">
              <button
                onClick={() => {
                  if (onSelectCategory) onSelectCategory('all');
                  if (onClearSearch) onClearSearch();
                }}
                className="hover:text-[#E63946] hover:underline cursor-pointer flex items-center gap-1"
              >
                <Icons.home className="w-3.5 h-3.5" />
                <span>Inicio</span>
              </button>
              <Icons.chevronRight className="w-3 h-3 text-[#6C757D]/50" />
              {isSearchMode ? (
                <span className="text-foreground font-semibold">Búsqueda: &ldquo;{searchQuery}&rdquo;</span>
              ) : (
                <button
                  onClick={() => setFacetSubcategory('')}
                  className={`cursor-pointer ${facetSubcategory ? 'hover:text-[#E63946] hover:underline' : 'text-foreground font-semibold'}`}
                >
                  {categoryTitle}
                </button>
              )}
              {facetSubcategory && (
                <>
                  <Icons.chevronRight className="w-3 h-3 text-[#6C757D]/50" />
                  <span className="text-[#E63946] font-semibold">{activeSubcategoryName}</span>
                </>
              )}
            </nav>

            {/* Barra de Ordenamiento y Acciones */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border/80">
              <div>
                <h2 className="text-xl sm:text-2xl font-bebas tracking-wide text-foreground flex items-center gap-2">
                  <span>
                    {searchMetadata?.matchType === 'related'
                      ? `Artículos Relacionados con "${searchQuery}"`
                      : searchMetadata?.matchType === 'typo'
                      ? `Resultados para "${searchMetadata.correctedWord}"`
                      : isSearchMode
                      ? `Resultados para "${searchQuery}"`
                      : facetSubcategory
                      ? `${activeSubcategoryName} en ${categoryTitle}`
                      : categoryTitle}
                  </span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#E63946]/10 text-[#E63946] border border-[#E63946]/20 font-gotham">
                    {displayedProducts.length}
                  </span>
                </h2>
                <p className="text-xs text-[#6C757D] font-gotham">
                  {STORE_VISIBILITY.showWholesalePrices
                    ? 'Precios oficiales por unidad al detal y por bulto cerrado al mayor.'
                    : 'Los mejores precios garantizados en cada categoría.'}
                </p>
              </div>

              <div className="flex items-center gap-2.5 self-start sm:self-auto">
                {/* Botón Filtros en Móvil */}
                <button
                  onClick={() => setIsMobileFilterOpen(true)}
                  className="md:hidden h-9 px-3 rounded-xl border border-border bg-card text-xs font-semibold flex items-center gap-1.5 cursor-pointer text-foreground shadow-xs"
                >
                  <Icons.filter className="w-3.5 h-3.5 text-[#E63946]" />
                  <span>Filtros</span>
                  {activeFiltersCount > 0 && (
                    <span className="w-4 h-4 rounded-full bg-[#E63946] text-white text-[10px] font-bold flex items-center justify-center">
                      {activeFiltersCount}
                    </span>
                  )}
                </button>

                {/* Selector de Orden */}
                <div className="relative flex items-center">
                  <select
                    value={sortOption}
                    onChange={(e) => onSortChange(e.target.value as ProductSortOption)}
                    aria-label="Ordenar productos"
                    className="h-9 px-3 pr-8 rounded-xl border border-border/80 bg-card text-xs font-medium text-foreground focus:ring-2 focus:ring-[#E63946]/20 focus:border-[#E63946] outline-none cursor-pointer appearance-none"
                  >
                    <option value="popular">Más destacados</option>
                    <option value="price_asc">
                      {STORE_VISIBILITY.showWholesalePrices ? 'Menor precio detal' : 'Menor precio'}
                    </option>
                    <option value="price_desc">
                      {STORE_VISIBILITY.showWholesalePrices ? 'Mayor precio detal' : 'Mayor precio'}
                    </option>
                    {STORE_VISIBILITY.showWholesalePrices && (
                      <option value="wholesale_discount">Mayor ahorro mayorista</option>
                    )}
                    <option value="name_asc">Nombre (A - Z)</option>
                  </select>
                  <Icons.chevronDown className="w-3.5 h-3.5 text-[#6C757D] absolute right-2.5 pointer-events-none" />
                </div>
              </div>
            </div>

            {/* Banners de Corrección Inteligente (solo si aplica en búsqueda) */}
            {searchMetadata?.matchType === 'related' && (
              <div className="p-3 sm:p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 border border-amber-500/30">
                    <Icons.sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-semibold text-foreground leading-snug">
                      Asociamos tu búsqueda con <span className="text-amber-600 dark:text-amber-400 font-bold">{searchMetadata.matchedConcept}</span>:
                    </h3>
                    <p className="text-[11px] text-[#6C757D] leading-tight">
                      Mostrando alternativas disponibles en depósito para "{searchQuery}".
                    </p>
                  </div>
                </div>
                {onClearSearch && (
                  <button
                    onClick={onClearSearch}
                    className="h-8 px-3 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground cursor-pointer shrink-0 flex items-center gap-1.5 transition-colors"
                  >
                    <Icons.close className="w-3.5 h-3.5" />
                    <span>Limpiar</span>
                  </button>
                )}
              </div>
            )}

            {searchMetadata?.matchType === 'typo' && (
              <div className="p-3 sm:p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 border border-blue-500/30">
                    <Icons.search className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-semibold text-foreground leading-snug">
                      Mostrando resultados para <span className="text-blue-600 dark:text-blue-400 font-bold">"{searchMetadata.correctedWord}"</span>:
                    </h3>
                    <p className="text-[11px] text-[#6C757D] leading-tight">
                      Corregimos automáticamente el término similar a "{searchQuery}".
                    </p>
                  </div>
                </div>
                {onClearSearch && (
                  <button
                    onClick={onClearSearch}
                    className="h-8 px-3 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground cursor-pointer shrink-0 flex items-center gap-1.5 transition-colors"
                  >
                    <Icons.close className="w-3.5 h-3.5" />
                    <span>Limpiar</span>
                  </button>
                )}
              </div>
            )}

            {/* Grid de Productos o Estado Vacío por Filtros Excesivos */}
            {displayedProducts.length > 0 ? (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                  {paginatedProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onQuickView={onQuickView}
                    />
                  ))}
                </div>

                {/* Controles de Paginación Rápida */}
                {totalPages > 1 && (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-border/80">
                    <p className="text-xs text-[#6C757D]">
                      Mostrando{' '}
                      <strong className="text-foreground">
                        {(safePage - 1) * ITEMS_PER_PAGE + 1}–
                        {Math.min(safePage * ITEMS_PER_PAGE, displayedProducts.length)}
                      </strong>{' '}
                      de <strong className="text-foreground">{displayedProducts.length}</strong> productos
                    </p>

                    <nav aria-label="Paginación de productos" className="flex items-center gap-1.5 flex-wrap justify-center">
                      <button
                        type="button"
                        onClick={() => handleGoToPage(safePage - 1)}
                        disabled={safePage <= 1}
                        className="h-9 px-3 rounded-xl border border-border bg-card hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-foreground transition-colors cursor-pointer"
                      >
                        ← Anterior
                      </button>

                      {pageNumbers.map((item, idx) =>
                        item === 'ellipsis' ? (
                          <span key={`ellipsis-${idx}`} className="px-2 text-xs text-muted-foreground">
                            ...
                          </span>
                        ) : (
                          <button
                            key={item}
                            type="button"
                            onClick={() => handleGoToPage(item)}
                            className={`h-9 min-w-9 px-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                              item === safePage
                                ? 'bg-[#E63946] text-white shadow-sm shadow-[#E63946]/30'
                                : 'border border-border bg-card hover:bg-muted text-foreground'
                            }`}
                          >
                            {item}
                          </button>
                        )
                      )}

                      <button
                        type="button"
                        onClick={() => handleGoToPage(safePage + 1)}
                        disabled={safePage >= totalPages}
                        className="h-9 px-3 rounded-xl border border-border bg-card hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-foreground transition-colors cursor-pointer"
                      >
                        Siguiente →
                      </button>
                    </nav>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-12 text-center bg-card rounded-2xl border border-border/80 p-8 shadow-xs">
                <div className="w-12 h-12 rounded-xl bg-muted/60 text-[#6C757D] flex items-center justify-center mx-auto mb-3">
                  <Icons.filter className="w-6 h-6 text-[#E63946]" />
                </div>
                <h3 className="text-sm font-bold text-foreground">
                  No hay productos con los filtros aplicados
                </h3>
                <p className="text-xs text-[#6C757D] mt-1 max-w-sm mx-auto">
                  Prueba cambiando la subcategoría, la marca seleccionada o ajustando el rango de precio.
                </p>
                <button
                  onClick={handleResetFacets}
                  className="mt-4 px-4 py-2 rounded-xl bg-[#E63946] hover:bg-[#d62839] text-white font-semibold text-xs transition-colors cursor-pointer shadow-xs"
                >
                  Restablecer filtros laterales
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Caso 3: Navegación General del Catálogo en la Home (Todos los Departamentos, Sin Búsqueda Activa) */}
      {!isFilterMode && (
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-border/80">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bebas tracking-wide text-foreground flex items-center gap-2.5">
                <span>{categoryTitle}</span>
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#E63946]/10 text-[#E63946] border border-[#E63946]/20 font-gotham">
                  {products.length} producto{products.length === 1 ? '' : 's'}
                </span>
              </h2>
              <p className="text-xs text-[#6C757D] mt-0.5 font-gotham">
                {STORE_VISIBILITY.showWholesalePrices
                  ? 'Precios con descuento mayorista automático por volumen y PVP para compras al detal.'
                  : 'Catálogo oficial con los mejores precios directos y stock garantizado.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
              {/* Switch de Solo Stock */}
              <button
                onClick={onToggleInStock}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  onlyInStock
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                    : 'bg-card hover:bg-muted border-border text-[#6C757D]'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    onlyInStock ? 'bg-emerald-500' : 'bg-[#6C757D]/40'
                  }`}
                />
                <span>Solo en stock</span>
              </button>

              {/* Selector de Orden */}
              <div className="relative flex items-center">
                <select
                  value={sortOption}
                  onChange={(e) => onSortChange(e.target.value as ProductSortOption)}
                  aria-label="Ordenar productos del catálogo"
                  className="h-9 px-3 pr-8 rounded-xl border border-border/80 bg-card text-xs font-medium text-foreground focus:ring-2 focus:ring-[#E63946]/20 focus:border-[#E63946] outline-none cursor-pointer appearance-none"
                >
                  <option value="popular">Más destacados</option>
                  <option value="price_asc">
                    {STORE_VISIBILITY.showWholesalePrices ? 'Menor precio detal' : 'Menor precio'}
                  </option>
                  <option value="price_desc">
                    {STORE_VISIBILITY.showWholesalePrices ? 'Mayor precio detal' : 'Mayor precio'}
                  </option>
                  {STORE_VISIBILITY.showWholesalePrices && (
                    <option value="wholesale_discount">Mayor ahorro mayorista</option>
                  )}
                  <option value="name_asc">Nombre (A - Z)</option>
                </select>
                <Icons.chevronDown className="w-3.5 h-3.5 text-[#6C757D] absolute right-2.5 pointer-events-none" />
              </div>
            </div>
          </div>

          {products.length === 0 ? (
            <div className="py-12 text-center">
              <div className="w-12 h-12 rounded-xl bg-muted/60 text-[#6C757D] flex items-center justify-center mx-auto mb-3">
                <Icons.search className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-foreground">No encontramos productos en esta sección</h3>
              <p className="text-xs text-[#6C757D] mt-1 max-w-sm mx-auto">
                Prueba seleccionando otro rubro o desactivando el filtro de solo stock.
              </p>
              <button
                onClick={onResetFilters}
                className="mt-4 px-4 py-2 rounded-xl bg-[#E63946] hover:bg-[#d62839] text-white font-semibold text-xs transition-colors cursor-pointer shadow-sm shadow-[#E63946]/20"
              >
                Restablecer filtros
              </button>
            </div>
          ) : (
            <div
              className={`mt-6 grid gap-4 sm:gap-5 ${
                isCuratedHome
                  ? 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5'
                  : 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 sm:gap-6'
              }`}
            >
              {products.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onQuickView={onQuickView}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
