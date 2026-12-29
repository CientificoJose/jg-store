'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useUser } from '@clerk/nextjs';
import { StoreProduct } from '@/types/store';
import { isApprovedAdminUser } from '@/lib/admin-auth';
import { useCategories } from '@/hooks/use-categories';
import { PRODUCT_CATEGORIES } from '@/constants/categories';
import { useCartStore } from '@/hooks/use-cart-store';
import { useFavoritesStore } from '@/hooks/use-favorites-store';
import { formatPrice, WHOLESALE_MIN_AMOUNT_ARS } from '@/lib/whatsapp';
import { getProductColorSummary } from '@/lib/color-variants';
import { Logo } from '@/components/brand/logo';
import { Icons } from '@/components/icons';
import { CartDrawer } from '@/components/storefront/cart-drawer';
import { OrderSuccessModal } from '@/components/storefront/order-success-modal';
import { ProductQuickView } from '@/components/storefront/product-quick-view';
import { StoreFooter } from '@/components/storefront/store-footer';
import { toast } from 'sonner';

type SortOptionV2 = 'discount_desc' | 'price_asc' | 'price_desc' | 'name_asc';

const ITEMS_PER_PAGE = 24;

function getDiscountPct(product: StoreProduct): number {
  if (!product.retail_price || product.retail_price <= 0) return 0;
  return Math.max(
    0,
    Math.round(((product.retail_price - product.wholesale_price) / product.retail_price) * 100)
  );
}

interface ConventionalB2BCardProps {
  product: StoreProduct;
  priority?: boolean;
  onQuickView: (product: StoreProduct) => void;
  onAdd: (product: StoreProduct, qty: number) => void;
}

function ConventionalB2BCard({
  product,
  priority = false,
  onQuickView,
  onAdd
}: ConventionalB2BCardProps) {
  const minQty = Math.max(6, product.min_wholesale_qty || 6);
  const [qty, setQty] = useState<number>(minQty);
  const { isFavorite, toggleFavorite } = useFavoritesStore();
  const isFav = isFavorite(product.id);
  const discountPct = getDiscountPct(product);
  const colorSummary = getProductColorSummary(product);
  const lineTotal = Math.round(product.wholesale_price * qty);

  return (
    <div className="group flex flex-col justify-between rounded-2xl bg-card border border-border/80 hover:border-[#D4A017]/70 hover:shadow-xl hover:shadow-[#D4A017]/10 transition-all duration-300 overflow-hidden font-gotham">
      {/* Imagen y Badges estilo tienda convencional con paleta Dorada/Esmeralda */}
      <div className="relative aspect-square w-full overflow-hidden bg-white dark:bg-zinc-900 p-3">
        <button
          type="button"
          onClick={() => onQuickView(product)}
          className="block w-full h-full relative cursor-pointer"
        >
          <Image
            src={product.image_url}
            alt={product.name}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            className="object-contain group-hover:scale-105 transition-transform duration-300"
            priority={priority}
            loading={priority ? 'eager' : 'lazy'}
          />
        </button>

        {/* Badges superiores */}
        <div className="absolute top-2.5 left-2.5 flex flex-col gap-1.5 z-10 pointer-events-none">
          <span className="px-2.5 py-0.5 rounded-md bg-emerald-600/90 text-white text-[10px] font-bold tracking-wide shadow-sm">
            En stock ({product.stock})
          </span>
          {discountPct > 0 && (
            <span className="px-2 py-0.5 rounded-md bg-gradient-to-r from-[#D4A017] to-[#E5B83B] text-[#111216] text-[10px] font-black tracking-wider shadow-sm uppercase">
              -{discountPct}% Mayor
            </span>
          )}
        </div>

        {/* Favorito y Vista Rápida */}
        <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5 z-10">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const added = toggleFavorite(product.id);
              toast[added ? 'success' : 'info'](
                added ? 'Guardado en favoritos' : 'Eliminado de favoritos',
                { description: product.name }
              );
            }}
            className={`w-8 h-8 rounded-full border shadow-sm flex items-center justify-center transition-colors cursor-pointer ${
              isFav
                ? 'bg-[#D4A017] border-[#D4A017] text-[#111216]'
                : 'bg-background/90 border-border text-muted-foreground hover:text-[#D4A017]'
            }`}
            title="Favorito"
          >
            <Icons.heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => onQuickView(product)}
            className="w-8 h-8 rounded-full bg-background/90 border border-border shadow-sm flex items-center justify-center text-muted-foreground hover:text-[#D4A017] transition-colors cursor-pointer"
            title="Vista rápida"
          >
            <Icons.search className="w-3.5 h-3.5" />
          </button>
        </div>

        <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-md bg-[#111216]/85 text-[#F5C542] text-[10px] font-bold border border-[#D4A017]/40 pointer-events-none">
          Mín. {minQty} u.
        </span>

        {colorSummary.hasMultipleColors && (
          <div
            title={
              colorSummary.colors.length > 0
                ? `Colores disponibles: ${colorSummary.colors.join(', ')}`
                : `${colorSummary.count} colores disponibles`
            }
            className="absolute bottom-2.5 right-2.5 z-10 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-background/90 dark:bg-zinc-900/90 backdrop-blur-md border border-border/80 shadow-sm pointer-events-none"
          >
            <span className="flex items-center -space-x-1">
              {colorSummary.swatches.map((hex, i) => (
                <span
                  key={`${hex}-${i}`}
                  className="w-2.5 h-2.5 rounded-full ring-1 ring-white dark:ring-zinc-900"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </span>
            <span className="text-[10px] font-bold text-foreground">
              {colorSummary.count} colores
            </span>
          </div>
        )}
      </div>

      {/* Cuerpo de la tarjeta */}
      <div className="p-3.5 flex flex-col flex-1 justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#B8860B] dark:text-[#F5C542] truncate mb-1">
            {product.category_name} {product.brand ? `• ${product.brand}` : ''}
          </p>
          <button
            type="button"
            onClick={() => onQuickView(product)}
            className="text-left text-xs sm:text-sm font-bold text-foreground hover:text-[#D4A017] line-clamp-2 transition-colors cursor-pointer"
          >
            {product.name}
          </button>
        </div>

        <div className="space-y-2.5 pt-2 border-t border-border/60">
          {/* Bloque de precios */}
          <div className="flex items-end justify-between gap-2">
            <div>
              <span className="text-[10px] font-bold uppercase text-muted-foreground block">
                Precio Mayorista
              </span>
              <span className="font-bebas text-2xl tracking-wide text-[#D4A017] leading-none">
                {formatPrice(product.wholesale_price)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-muted-foreground block">Detal</span>
              <span className="text-xs text-muted-foreground line-through">
                {formatPrice(product.retail_price)}
              </span>
            </div>
          </div>

          {/* Selector cantidad mínimo 6 + Botón Agregar */}
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-xl border border-border bg-background h-9 shrink-0">
              <button
                type="button"
                disabled={qty <= minQty}
                onClick={() => setQty((q) => Math.max(minQty, q - 1))}
                className="w-7 h-full flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer"
                aria-label="Restar"
              >
                <Icons.minus className="w-3 h-3" />
              </button>
              <span className="w-8 text-center text-xs font-bold">{qty}</span>
              <button
                type="button"
                disabled={qty >= product.stock}
                onClick={() => setQty((q) => Math.min(product.stock, q + 1))}
                className="w-7 h-full flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer"
                aria-label="Sumar"
              >
                <Icons.add className="w-3 h-3" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onAdd(product, qty)}
              className="flex-1 h-9 px-3 rounded-xl bg-gradient-to-r from-[#D4A017] to-[#E5B83B] hover:from-[#C08E10] hover:to-[#D4A017] text-[#111216] text-xs font-black inline-flex items-center justify-center gap-1.5 shadow-sm shadow-[#D4A017]/20 transition-all cursor-pointer"
            >
              <Icons.cart className="w-3.5 h-3.5" />
              <span className="truncate">{formatPrice(lineTotal)}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function WholesalePortalV2() {
  const router = useRouter();
  const { isLoaded: isAuthLoaded, isSignedIn, user } = useUser();
  const isAdmin = Boolean(isSignedIn && isApprovedAdminUser(user));

  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (isAuthLoaded && !isAdmin) {
      router.replace('/');
    }
  }, [isAuthLoaded, isAdmin, router]);

  const { addItem, setOpen, getSummary } = useCartStore();
  const summary = getSummary();

  const { categories: dynamicCategories } = useCategories();
  const availableCategories =
    dynamicCategories && dynamicCategories.length > 0
      ? dynamicCategories
      : PRODUCT_CATEGORIES;

  const [items, setItems] = useState<StoreProduct[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalInStock, setTotalInStock] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [brands, setBrands] = useState<string[]>([]);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedBrand, setSelectedBrand] = useState('all');
  const [sortBy, setSortBy] = useState<SortOptionV2>('discount_desc');
  const [currentPage, setCurrentPage] = useState(1);
  const [quickViewProduct, setQuickViewProduct] = useState<StoreProduct | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, selectedCategory, selectedBrand, sortBy]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoadingProducts(true);

    const params = new URLSearchParams({
      category: selectedCategory,
      brand: selectedBrand,
      q: debouncedSearch,
      sort: sortBy,
      page: String(currentPage),
      limit: String(ITEMS_PER_PAGE)
    });

    fetch(`/api/mayorista/catalog?${params.toString()}`, {
      signal: controller.signal
    })
      .then((res) => {
        if (!res.ok) throw new Error('Catalog fetch failed');
        return res.json();
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        setItems(Array.isArray(data.items) ? data.items : []);
        setTotalCount(Number(data.total || 0));
        setTotalInStock(Number(data.totalInStock || 0));
        setTotalPages(Math.max(1, Number(data.totalPages || 1)));
        setBrands(Array.isArray(data.brands) ? data.brands : []);
        setCategoryCounts(data.categoryCounts || {});
        setIsLoadingProducts(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setIsLoadingProducts(false);
      });

    return () => controller.abort();
  }, [selectedCategory, selectedBrand, debouncedSearch, sortBy, currentPage]);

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

  const handleAddWholesale = (product: StoreProduct, qty: number) => {
    const res = addItem(product, qty);
    if (res.success) {
      toast.success('Agregado al pedido mayorista', {
        description: `${qty}x ${product.name} (${formatPrice(product.wholesale_price)} c/u)`
      });
    } else {
      toast.error(res.message || 'No se pudo agregar al carrito');
    }
  };

  const isDark = mounted && (resolvedTheme === 'dark' || theme === 'dark');
  const safeTotalItems = mounted ? summary.total_items : 0;
  const safeSubtotal = mounted ? summary.subtotal : 0;
  const activeCatObj = availableCategories.find((c) => c.slug === selectedCategory);

  if (!mounted || !isAdmin) {
    return null;
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground font-gotham">
      {/* Header Convencional con Paleta B2B Dorada/Obsidiana */}
      <header className="sticky top-0 z-40 w-full bg-[#0E1015]/95 backdrop-blur-md border-b border-[#D4A017]/40 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 shrink-0">
            <Logo size="sm" />
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-[#D4A017] to-[#E5B83B] text-[#111216] text-[10px] font-black uppercase tracking-widest">
              <Icons.pro className="w-3 h-3" />
              Mayorista
            </span>
          </div>

          {/* Buscador central estilo tienda convencional */}
          <div className="flex-1 max-w-xl hidden md:block">
            <div className="relative">
              <Icons.search className="w-4 h-4 text-[#D4A017] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar productos mayoristas, marcas o SKU..."
                className="w-full h-10 pl-10 pr-8 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-zinc-400 focus:border-[#D4A017] focus:ring-2 focus:ring-[#D4A017]/20 outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <Icons.close className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Acciones derecha */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/"
              className="h-9 px-3 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 transition-colors"
            >
              <Icons.store className="w-3.5 h-3.5 text-[#FF85A2]" />
              <span className="hidden sm:inline">Detal</span>
            </Link>

            <button
              type="button"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              className="h-9 w-9 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 flex items-center justify-center cursor-pointer"
              title="Cambiar tema"
            >
              {isDark ? (
                <Icons.sun className="w-4 h-4 text-[#F5C542]" />
              ) : (
                <Icons.moon className="w-4 h-4 text-zinc-300" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setOpen(true)}
              className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-[#D4A017] to-[#E5B83B] hover:from-[#E5B83B] hover:to-[#F0C954] text-[#111216] font-black text-xs inline-flex items-center gap-2 shadow-md shadow-[#D4A017]/25 cursor-pointer"
            >
              <Icons.cart className="w-4 h-4" />
              <span className="font-bebas text-base tracking-wider">
                {safeSubtotal > 0 ? formatPrice(safeSubtotal) : 'CARRITO'}
              </span>
              {safeTotalItems > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#111216] text-[#F5C542] text-[10px] font-black">
                  {safeTotalItems}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Hero Banner Convencional limpio (sin tarjetas KPI a la derecha) */}
      <section className="bg-gradient-to-r from-[#111216] via-[#1B170F] to-[#111916] text-white border-b border-[#D4A017]/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-9">
          <div className="space-y-2 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D4A017]/20 border border-[#D4A017]/40 text-[#F5C542] text-[11px] font-bold uppercase tracking-wider">
              <Icons.sparkles className="w-3.5 h-3.5" />
              Tienda Mayorista JG Store • Compra mínima 6 unidades
            </span>
            <h1 className="font-bebas text-3xl sm:text-5xl tracking-wider leading-none">
              PRECIOS DIRECTOS DE <span className="text-[#D4A017]">DISTRIBUIDORA</span>
            </h1>
            <p className="text-xs sm:text-sm text-zinc-300">
              Navegá por nuestros departamentos oficiales con stock en tiempo real, mínimo de 6
              unidades por artículo y tarifa mayorista global desde{' '}
              <strong className="text-[#F5C542]">{formatPrice(WHOLESALE_MIN_AMOUNT_ARS)}</strong>.
            </p>
          </div>
        </div>
      </section>

      {/* Vitrina Circular de Categorías (Estilo Convencional JG Store con Aro Dorado) */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-2">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-bebas text-xl sm:text-2xl tracking-wider text-foreground">
            EXPLORAR DEPARTAMENTOS <span className="text-[#D4A017]">MAYORISTAS</span>
          </h2>
          {selectedCategory !== 'all' && (
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('all');
                setSelectedBrand('all');
              }}
              className="text-xs font-bold text-[#D4A017] hover:underline cursor-pointer"
            >
              Ver todos los rubros
            </button>
          )}
        </div>

        <div className="flex items-start gap-3 sm:gap-4 overflow-x-auto pb-3 no-scrollbar">
          {/* Círculo Todos */}
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('all');
              setSelectedBrand('all');
            }}
            className="group flex flex-col items-center gap-1.5 shrink-0 w-20 cursor-pointer"
          >
            <div
              className={`w-16 h-16 rounded-full flex items-center justify-center border-2 transition-all ${
                selectedCategory === 'all'
                  ? 'border-[#D4A017] bg-[#D4A017] text-[#111216] shadow-md shadow-[#D4A017]/30 scale-105'
                  : 'border-[#D4A017]/30 bg-card text-[#D4A017] group-hover:border-[#D4A017]'
              }`}
            >
              <Icons.store className="w-6 h-6" />
            </div>
            <span
              className={`text-[11px] text-center leading-tight font-bold line-clamp-2 ${
                selectedCategory === 'all' ? 'text-[#D4A017]' : 'text-foreground'
              }`}
            >
              Todos
            </span>
          </button>

          {availableCategories.map((cat) => {
            const count = categoryCounts[cat.slug] || 0;
            if (count === 0) return null;
            const active = selectedCategory === cat.slug;
            return (
              <button
                key={cat.slug}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat.slug);
                  setSelectedBrand('all');
                }}
                className="group flex flex-col items-center gap-1.5 shrink-0 w-20 cursor-pointer"
              >
                <div
                  className={`relative w-16 h-16 rounded-full overflow-hidden bg-white border-2 transition-all ${
                    active
                      ? 'border-[#D4A017] ring-2 ring-[#D4A017]/30 scale-105 shadow-md'
                      : 'border-border group-hover:border-[#D4A017]/70'
                  }`}
                >
                  {cat.imageUrl ? (
                    <Image
                      src={cat.imageUrl}
                      alt={cat.name}
                      fill
                      sizes="64px"
                      className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-muted">
                      <Icons.package className="w-6 h-6 text-[#D4A017]" />
                    </div>
                  )}
                </div>
                <span
                  className={`text-[11px] text-center leading-tight font-semibold line-clamp-2 ${
                    active ? 'text-[#D4A017] font-bold' : 'text-foreground'
                  }`}
                >
                  {cat.name}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Layout Convencional: Barra Lateral Izquierda + Grilla */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-4">
        {/* Buscador móvil */}
        <div className="md:hidden mb-4">
          <div className="relative">
            <Icons.search className="w-4 h-4 text-[#D4A017] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Buscar producto, SKU o marca..."
              className="w-full h-10 pl-9 pr-8 rounded-xl bg-card border border-border text-xs outline-none focus:border-[#D4A017]"
            />
          </div>
        </div>

        <div className="flex flex-col lg:flex-row gap-6">
          {/* Sidebar Izquierdo Convencional */}
          <aside className="w-full lg:w-64 shrink-0 space-y-5">
            <div className="rounded-2xl bg-card border border-border/80 p-4 space-y-4">
              <div>
                <h3 className="font-bebas text-lg tracking-wider text-foreground mb-2">
                  ORDENAR POR
                </h3>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOptionV2)}
                  className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs font-semibold outline-none focus:border-[#D4A017]"
                >
                  <option value="discount_desc">Mayor % ahorro B2B</option>
                  <option value="price_asc">Menor precio mayorista</option>
                  <option value="price_desc">Mayor precio mayorista</option>
                  <option value="name_asc">Nombre A-Z</option>
                </select>
              </div>

              {brands.length > 0 && (
                <div className="pt-3 border-t border-border/60">
                  <h3 className="font-bebas text-lg tracking-wider text-foreground mb-2">
                    MARCAS
                  </h3>
                  <select
                    value={selectedBrand}
                    onChange={(e) => setSelectedBrand(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl border border-border bg-background text-xs font-semibold outline-none focus:border-[#D4A017]"
                  >
                    <option value="all">Todas las marcas</option>
                    {brands.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="pt-3 border-t border-border/60">
                <h3 className="font-bebas text-lg tracking-wider text-foreground mb-2">
                  RUBROS CON STOCK
                </h3>
                <div className="space-y-1 max-h-72 overflow-y-auto pr-1">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('all')}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-between cursor-pointer transition-colors ${
                      selectedCategory === 'all'
                        ? 'bg-[#D4A017]/15 text-[#B8860B] dark:text-[#F5C542] font-bold'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    }`}
                  >
                    <span>Todos</span>
                    <span>{totalInStock}</span>
                  </button>
                  {availableCategories.map((cat) => {
                    const count = categoryCounts[cat.slug] || 0;
                    if (count === 0) return null;
                    const active = selectedCategory === cat.slug;
                    return (
                      <button
                        key={cat.slug}
                        type="button"
                        onClick={() => setSelectedCategory(cat.slug)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-between cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#D4A017]/15 text-[#B8860B] dark:text-[#F5C542] font-bold'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                        }`}
                      >
                        <span className="truncate pr-2">{cat.name}</span>
                        <span className="shrink-0 opacity-75">{count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </aside>

          {/* Grilla Convencional de Productos */}
          <div className="flex-1 min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/70">
              <div>
                <h2 className="font-bebas text-2xl tracking-wider text-foreground">
                  {activeCatObj ? activeCatObj.name : 'CATÁLOGO MAYORISTA COMPLETO'}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {totalCount} productos disponibles con compra mínima de 6 unidades
                </p>
              </div>
            </div>

            {isLoadingProducts ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="rounded-2xl border border-border bg-card p-4 space-y-3 animate-pulse"
                  >
                    <div className="aspect-square rounded-xl bg-muted" />
                    <div className="h-4 w-3/4 rounded bg-muted" />
                    <div className="h-8 w-1/2 rounded bg-[#D4A017]/20" />
                  </div>
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="rounded-2xl border border-border bg-card p-10 text-center space-y-3">
                <Icons.package className="w-10 h-10 text-muted-foreground mx-auto" />
                <p className="font-bebas text-2xl tracking-wider">
                  Sin productos para esta selección
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSelectedCategory('all');
                    setSelectedBrand('all');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#D4A017] text-[#111216] text-xs font-black cursor-pointer"
                >
                  Limpiar filtros
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {items.map((product, index) => (
                  <ConventionalB2BCard
                    key={product.id}
                    product={product}
                    priority={index < 4}
                    onQuickView={handleOpenQuickView}
                    onAdd={handleAddWholesale}
                  />
                ))}
              </div>
            )}

            {/* Paginación */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-3">
                <p className="text-xs text-muted-foreground">
                  Página <strong>{currentPage}</strong> de <strong>{totalPages}</strong>
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="h-9 px-3 rounded-xl border border-border bg-card hover:bg-muted text-xs font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Anterior
                  </button>
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="h-9 px-3 rounded-xl border border-border bg-card hover:bg-muted text-xs font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Siguiente
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      <StoreFooter
        onSelectBrand={(brandName) => {
          setSelectedCategory('all');
          setSelectedBrand('all');
          setSearchInput(brandName);
          if (typeof window !== 'undefined') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
      />

      <CartDrawer />
      <OrderSuccessModal />
      <ProductQuickView
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
      />
    </div>
  );
}
