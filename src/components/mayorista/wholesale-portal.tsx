'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useUser } from '@clerk/nextjs';
import { StoreProduct } from '@/types/store';
import { fetchStoreProductsWithMeta, hasWarmCategoryCache } from '@/lib/store-service';
import { isApprovedAdminUser, hasAdminVerifiedCookie } from '@/lib/admin-auth';
import { useCategories } from '@/hooks/use-categories';
import { PRODUCT_CATEGORIES } from '@/constants/categories';
import { useCartStore } from '@/hooks/use-cart-store';
import { useWholesaleAccess } from '@/hooks/use-wholesale-access';
import { formatPrice, WHOLESALE_MIN_AMOUNT_ARS, JG_STORE_WHATSAPP_NUMBER } from '@/lib/whatsapp';
import { Logo } from '@/components/brand/logo';
import { Icons } from '@/components/icons';
import { CartDrawer } from '@/components/storefront/cart-drawer';
import { OrderSuccessModal } from '@/components/storefront/order-success-modal';
import { ProductQuickView } from '@/components/storefront/product-quick-view';
import { toast } from 'sonner';

type WholesaleSort = 'discount_desc' | 'price_asc' | 'price_desc' | 'stock_desc' | 'name_asc';
type WholesaleViewMode = 'table' | 'grid';

const ITEMS_PER_PAGE = 24;

function getDiscountPct(product: StoreProduct): number {
  if (!product.retail_price || product.retail_price <= 0) return 0;
  return Math.max(
    0,
    Math.round(((product.retail_price - product.wholesale_price) / product.retail_price) * 100)
  );
}

interface WholesaleRowProps {
  product: StoreProduct;
  onQuickView: (p: StoreProduct) => void;
  onAdd: (p: StoreProduct, qty: number) => void;
}

function WholesaleTableRow({ product, onQuickView, onAdd }: WholesaleRowProps) {
  const minQty = Math.max(6, product.min_wholesale_qty || 6);
  const [qty, setQty] = useState<number>(minQty);
  const isOutOfStock = product.stock <= 0;
  const discountPct = getDiscountPct(product);
  const lineTotal = Math.round(product.wholesale_price * qty);

  return (
    <tr className="group border-b border-border/70 hover:bg-[#D4A017]/[0.04] transition-colors">
      {/* Producto + Imagen */}
      <td className="py-3 pl-4 pr-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onQuickView(product)}
            className="relative w-14 h-14 rounded-xl bg-white dark:bg-zinc-900 border border-border/80 overflow-hidden shrink-0 cursor-pointer hover:border-[#D4A017] transition-colors"
          >
            <Image
              src={product.image_url}
              alt={product.name}
              fill
              sizes="56px"
              className="object-contain p-1"
            />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#D4A017]/15 text-[#B8860B] dark:text-[#F5C542]">
                {product.category_name}
              </span>
              {product.brand && (
                <span className="text-[10px] font-semibold text-muted-foreground">
                  {product.brand}
                </span>
              )}
              <span className="text-[10px] font-mono text-muted-foreground/80">
                SKU {product.sku}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onQuickView(product)}
              className="text-left text-sm font-bold text-foreground hover:text-[#D4A017] transition-colors line-clamp-2 cursor-pointer"
            >
              {product.name}
            </button>
          </div>
        </div>
      </td>

      {/* Stock */}
      <td className="py-3 px-3 whitespace-nowrap">
        {isOutOfStock ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-zinc-500/15 text-zinc-500">
            Sin stock
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            {product.stock} u.
          </span>
        )}
      </td>

      {/* Precio Detal vs Mayorista */}
      <td className="py-3 px-3 whitespace-nowrap">
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5">
            <span className="font-bebas text-xl tracking-wide text-[#D4A017]">
              {formatPrice(product.wholesale_price)}
            </span>
            {discountPct > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-black">
                -{discountPct}%
              </span>
            )}
          </div>
          <span className="text-[11px] text-muted-foreground line-through">
            Detal: {formatPrice(product.retail_price)}
          </span>
        </div>
      </td>

      {/* Mínimo por bulto */}
      <td className="py-3 px-3 whitespace-nowrap text-center">
        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-500/10 border border-[#D4A017]/30 text-xs font-bold text-[#B8860B] dark:text-[#F5C542]">
          {minQty} {minQty === 1 ? 'unid.' : 'unid.'}
        </span>
      </td>

      {/* Selector Rápido de Cantidad */}
      <td className="py-3 px-3 whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          <div className="inline-flex items-center rounded-xl border border-border bg-background h-9">
            <button
              type="button"
              disabled={isOutOfStock || qty <= minQty}
              onClick={() => setQty((q) => Math.max(minQty, q - 1))}
              className="w-8 h-full flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer"
              aria-label="Disminuir cantidad"
            >
              <Icons.minus className="w-3.5 h-3.5" />
            </button>
            <input
              type="number"
              min={minQty}
              max={Math.max(minQty, product.stock)}
              disabled={isOutOfStock}
              value={qty}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (!Number.isNaN(val)) {
                  setQty(
                    Math.max(
                      minQty,
                      Math.min(Math.max(minQty, product.stock), Math.floor(val))
                    )
                  );
                }
              }}
              className="w-12 text-center text-xs font-bold bg-transparent outline-none"
            />
            <button
              type="button"
              disabled={isOutOfStock || qty >= product.stock}
              onClick={() => setQty((q) => Math.min(product.stock, q + 1))}
              className="w-8 h-full flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer"
              aria-label="Aumentar cantidad"
            >
              <Icons.add className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="button"
            disabled={isOutOfStock}
            onClick={() => setQty((q) => Math.min(Math.max(minQty, product.stock), q + 6))}
            className="hidden xl:inline-flex px-2 h-9 items-center rounded-lg border border-border/80 bg-muted/50 hover:bg-[#D4A017]/15 hover:border-[#D4A017]/40 text-[11px] font-bold text-muted-foreground hover:text-[#D4A017] transition-colors cursor-pointer disabled:opacity-40"
          >
            +6
          </button>
          <button
            type="button"
            disabled={isOutOfStock}
            onClick={() => setQty((q) => Math.min(Math.max(minQty, product.stock), q + 12))}
            className="hidden xl:inline-flex px-2 h-9 items-center rounded-lg border border-border/80 bg-muted/50 hover:bg-[#D4A017]/15 hover:border-[#D4A017]/40 text-[11px] font-bold text-muted-foreground hover:text-[#D4A017] transition-colors cursor-pointer disabled:opacity-40"
          >
            +12
          </button>
        </div>
      </td>

      {/* Subtotal + Botón Agregar */}
      <td className="py-3 pl-3 pr-4 whitespace-nowrap text-right">
        <div className="flex items-center justify-end gap-2.5">
          <span className="text-xs font-bold text-foreground hidden sm:inline">
            {formatPrice(lineTotal)}
          </span>
          <button
            type="button"
            disabled={isOutOfStock}
            onClick={() => onAdd(product, qty)}
            className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-[#D4A017] to-[#E5B83B] hover:from-[#C08E10] hover:to-[#D4A017] text-[#111216] text-xs font-black tracking-wide inline-flex items-center gap-1.5 shadow-sm shadow-[#D4A017]/20 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Icons.cart className="w-3.5 h-3.5" />
            <span>Agregar</span>
          </button>
        </div>
      </td>
    </tr>
  );
}

function WholesaleGridCard({ product, onQuickView, onAdd }: WholesaleRowProps) {
  const minQty = Math.max(6, product.min_wholesale_qty || 6);
  const [qty, setQty] = useState<number>(minQty);
  const isOutOfStock = product.stock <= 0;
  const discountPct = getDiscountPct(product);

  return (
    <div className="group flex flex-col justify-between rounded-2xl bg-card border border-[#D4A017]/25 hover:border-[#D4A017] hover:shadow-xl hover:shadow-[#D4A017]/10 transition-all duration-200 overflow-hidden font-gotham">
      <div className="relative aspect-square w-full bg-white dark:bg-zinc-900 p-3">
        <button
          type="button"
          onClick={() => onQuickView(product)}
          className="relative w-full h-full block cursor-pointer"
        >
          <Image
            src={product.image_url}
            alt={product.name}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            className="object-contain group-hover:scale-105 transition-transform duration-300"
          />
        </button>

        <div className="absolute top-2.5 left-2.5 flex flex-col gap-1 pointer-events-none">
          {discountPct > 0 && (
            <span className="px-2 py-0.5 rounded-md bg-gradient-to-r from-[#D4A017] to-[#E5B83B] text-[#111216] text-[10px] font-black uppercase tracking-wider shadow-sm">
              -{discountPct}% B2B
            </span>
          )}
          <span
            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
              isOutOfStock
                ? 'bg-zinc-600 text-white'
                : 'bg-emerald-600/90 text-white'
            }`}
          >
            {isOutOfStock ? 'Sin stock' : `Stock: ${product.stock}`}
          </span>
        </div>

        <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-[#111216]/85 text-[#F5C542] text-[10px] font-bold border border-[#D4A017]/40">
          Mín. {minQty} u.
        </span>
      </div>

      <div className="p-3.5 flex flex-col gap-2.5 flex-1 justify-between">
        <div>
          <div className="flex items-center justify-between gap-1 text-[10px] text-muted-foreground mb-1">
            <span className="font-bold uppercase tracking-wider text-[#B8860B] dark:text-[#F5C542] truncate">
              {product.category_name}
            </span>
            <span className="font-mono shrink-0">#{product.sku}</span>
          </div>
          <button
            type="button"
            onClick={() => onQuickView(product)}
            className="text-left text-xs sm:text-sm font-bold text-foreground hover:text-[#D4A017] line-clamp-2 transition-colors cursor-pointer"
          >
            {product.name}
          </button>
        </div>

        <div className="pt-2 border-t border-border/60">
          <div className="flex items-baseline justify-between gap-2 mb-2.5">
            <div>
              <p className="text-[10px] uppercase font-bold text-muted-foreground">
                Precio Mayorista
              </p>
              <p className="font-bebas text-2xl tracking-wide text-[#D4A017] leading-none">
                {formatPrice(product.wholesale_price)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] text-muted-foreground">Detal</p>
              <p className="text-xs text-muted-foreground line-through">
                {formatPrice(product.retail_price)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-xl border border-border bg-background h-9 shrink-0">
              <button
                type="button"
                disabled={isOutOfStock || qty <= minQty}
                onClick={() => setQty((q) => Math.max(minQty, q - 1))}
                className="w-7 h-full flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer"
              >
                <Icons.minus className="w-3 h-3" />
              </button>
              <span className="w-8 text-center text-xs font-bold">{qty}</span>
              <button
                type="button"
                disabled={isOutOfStock || qty >= product.stock}
                onClick={() => setQty((q) => Math.min(product.stock, q + 1))}
                className="w-7 h-full flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer"
              >
                <Icons.add className="w-3 h-3" />
              </button>
            </div>

            <button
              type="button"
              disabled={isOutOfStock}
              onClick={() => onAdd(product, qty)}
              className="flex-1 h-9 px-3 rounded-xl bg-gradient-to-r from-[#D4A017] to-[#E5B83B] hover:from-[#C08E10] hover:to-[#D4A017] text-[#111216] text-xs font-black inline-flex items-center justify-center gap-1.5 shadow-sm shadow-[#D4A017]/20 transition-all cursor-pointer disabled:opacity-40"
            >
              <Icons.cart className="w-3.5 h-3.5" />
              <span>Agregar</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function WholesalePortal() {
  const router = useRouter();
  const { isLoaded: isAuthLoaded, user } = useUser();
  const isAdmin = isApprovedAdminUser(user) || hasAdminVerifiedCookie();

  const {
    userName
  } = useWholesaleAccess();

  useEffect(() => {
    if (isAuthLoaded && !isAdmin) {
      router.replace('/');
    }
  }, [isAuthLoaded, isAdmin, router]);

  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  const { addItem, setOpen, getSummary } = useCartStore();
  const summary = getSummary();

  const { categories: dynamicCategories } = useCategories();
  const availableCategories =
    dynamicCategories && dynamicCategories.length > 0
      ? dynamicCategories
      : PRODUCT_CATEGORIES;

  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);

  const [searchInput, setSearchInput] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedBrand, setSelectedBrand] = useState('all');
  const [sortBy, setSortBy] = useState<WholesaleSort>('discount_desc');
  const [viewMode, setViewMode] = useState<WholesaleViewMode>('table');
  const [currentPage, setCurrentPage] = useState(1);
  const [quickViewProduct, setQuickViewProduct] = useState<StoreProduct | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    let active = true;
    const isWarm = hasWarmCategoryCache();

    if (!isWarm) {
      setIsLoadingProducts(true);
    }

    // 1. Carga rápida inicial (si no hay caché caliente, trae 48 productos en stock al instante)
    fetchStoreProductsWithMeta({
      category: 'all',
      subcategory: 'all',
      search: '',
      sort: 'popular',
      onlyInStock: !isWarm,
      limit: isWarm ? undefined : 48
    })
      .then((res) => {
        if (!active) return;
        setProducts(res.products);
        setIsLoadingProducts(false);

        // 2. Hidratación completa en segundo plano sin bloquear la pantalla
        if (!isWarm) {
          fetchStoreProductsWithMeta({
            category: 'all',
            subcategory: 'all',
            search: '',
            sort: 'popular',
            onlyInStock: false
          })
            .then((fullRes) => {
              if (active && fullRes.products.length >= res.products.length) {
                setProducts(fullRes.products);
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        if (active) setIsLoadingProducts(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Reset de página al cambiar filtros
  useEffect(() => {
    setCurrentPage(1);
  }, [searchInput, selectedCategory, selectedBrand, sortBy]);

  const brands = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.stock > 0 && p.brand && p.brand.trim()) set.add(p.brand.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    products.forEach((p) => {
      if (p.stock <= 0) return;
      map.set(p.category_slug, (map.get(p.category_slug) || 0) + 1);
    });
    return map;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchInput.trim().toLowerCase();

    const list = products.filter((p) => {
      if (p.stock <= 0) return false;
      if (selectedCategory !== 'all' && p.category_slug !== selectedCategory) return false;
      if (selectedBrand !== 'all' && (p.brand || '') !== selectedBrand) return false;
      if (q) {
        const haystack = `${p.name} ${p.sku} ${p.supplier_code || ''} ${p.brand || ''} ${p.category_name}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'discount_desc') return getDiscountPct(b) - getDiscountPct(a);
      if (sortBy === 'price_asc') return a.wholesale_price - b.wholesale_price;
      if (sortBy === 'price_desc') return b.wholesale_price - a.wholesale_price;
      if (sortBy === 'stock_desc') return b.stock - a.stock;
      return a.name.localeCompare(b.name);
    });
  }, [products, searchInput, selectedCategory, selectedBrand, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / ITEMS_PER_PAGE));
  const paginatedProducts = filteredProducts.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const avgDiscount = useMemo(() => {
    if (filteredProducts.length === 0) return 0;
    const sum = filteredProducts.reduce((acc, p) => acc + getDiscountPct(p), 0);
    return Math.round(sum / filteredProducts.length);
  }, [filteredProducts]);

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
  const safeSavings = mounted ? summary.total_savings : 0;
  const wholesaleProgressPct = Math.min(
    100,
    Math.round(((mounted ? summary.total_retail : 0) / WHOLESALE_MIN_AMOUNT_ARS) * 100)
  );

  if (!mounted || (!isAdmin && !isAuthLoaded)) {
    return null;
  }

  if (!isAdmin) {
    return null;
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground font-gotham">
      {/* Header Ejecutivo B2B */}
      <header className="sticky top-0 z-40 w-full bg-[#0E1015]/95 backdrop-blur-md border-b border-[#D4A017]/35 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 shrink-0">
            <Logo size="sm" />
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-[#D4A017] to-[#E5B83B] text-[#111216] text-[10px] font-black uppercase tracking-widest">
              <Icons.pro className="w-3 h-3" />
              Mayorista B2B
            </span>
          </div>

          {/* Buscador B2B */}
          <div className="flex-1 max-w-md hidden md:block">
            <div className="relative">
              <Icons.search className="w-4 h-4 text-[#D4A017] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar por nombre, SKU, código o marca..."
                className="w-full h-10 pl-9 pr-8 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-zinc-400 focus:border-[#D4A017] focus:ring-2 focus:ring-[#D4A017]/20 outline-none"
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

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/"
              className="h-9 px-3 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 transition-colors"
            >
              <Icons.store className="w-3.5 h-3.5 text-[#FF85A2]" />
              <span className="hidden sm:inline">Ir al Detal</span>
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
                {safeSubtotal > 0 ? formatPrice(safeSubtotal) : 'PEDIDO B2B'}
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

      {/* Hero / Panel Resumen B2B con Estética Dorada & Esmeralda */}
      <section className="bg-gradient-to-br from-[#12141A] via-[#1B1811] to-[#111916] text-white border-b border-[#D4A017]/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#D4A017]/20 border border-[#D4A017]/40 text-[#F5C542] text-[11px] font-bold uppercase tracking-wider">
                  <Icons.badgeCheck className="w-3.5 h-3.5" />
                  Canal Privado Mayorista
                </span>
                {userName && (
                  <span className="text-xs text-zinc-300">
                    Admin: <strong className="text-white">{userName}</strong>
                  </span>
                )}
              </div>

              <h1 className="font-bebas text-3xl sm:text-5xl tracking-wider text-white">
                CATÁLOGO MAYORISTA <span className="text-[#D4A017]">DIRECTO B2B</span>
              </h1>
              <p className="text-xs sm:text-sm text-zinc-300 max-w-2xl mt-1">
                Misma línea oficial de productos JG Store organizada para reposición ágil de comercios:
                precios por bulto visibles, descuento vs. detal y carga rápida por cantidad.
              </p>
            </div>
          </div>

          {/* Barra de progreso hacia compra mayorista global */}
          <div className="mt-5 rounded-2xl bg-black/30 border border-white/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs">
              <Icons.truck className="w-4 h-4 text-[#D4A017] shrink-0" />
              <span className="text-zinc-200">
                {wholesaleProgressPct >= 100 ? (
                  <strong className="text-emerald-400">
                    ¡Tarifa mayorista global desbloqueada en todo tu pedido!
                  </strong>
                ) : (
                  <>
                    Superando{' '}
                    <strong className="text-[#F5C542]">
                      {formatPrice(WHOLESALE_MIN_AMOUNT_ARS)}
                    </strong>{' '}
                    globales activás tarifa mayorista incluso en unidades sueltas ({wholesaleProgressPct}%).
                  </>
                )}
              </span>
            </div>
            <div className="w-full sm:w-52 h-2 rounded-full bg-white/10 overflow-hidden shrink-0">
              <div
                className={`h-full transition-all duration-500 ${
                  wholesaleProgressPct >= 100 ? 'bg-emerald-500' : 'bg-[#D4A017]'
                }`}
                style={{ width: `${wholesaleProgressPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Contenido Principal Reorganizado */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {/* Buscador móvil */}
        <div className="md:hidden">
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

        {/* Barra de Categorías por Rubro con Imágenes */}
        <div className="flex items-center gap-2.5 overflow-x-auto pb-1.5 no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`shrink-0 px-3.5 py-2 rounded-2xl text-xs font-bold inline-flex items-center gap-2 transition-all cursor-pointer border ${
              selectedCategory === 'all'
                ? 'bg-[#D4A017] text-[#111216] border-[#D4A017] shadow-sm'
                : 'bg-card hover:bg-muted text-foreground border-border'
            }`}
          >
            <span
              className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                selectedCategory === 'all'
                  ? 'bg-[#111216]/15 text-[#111216]'
                  : 'bg-[#D4A017]/15 text-[#D4A017]'
              }`}
            >
              <Icons.store className="w-3.5 h-3.5" />
            </span>
            <span>
              Todos los Rubros ({products.filter((p) => p.stock > 0).length})
            </span>
          </button>

          {availableCategories.map((cat) => {
            const count = categoryCounts.get(cat.slug) || 0;
            if (count === 0) return null;
            const active = selectedCategory === cat.slug;
            return (
              <button
                key={cat.slug}
                type="button"
                onClick={() => setSelectedCategory(cat.slug)}
                className={`shrink-0 pl-2 pr-3.5 py-1.5 rounded-2xl text-xs font-bold inline-flex items-center gap-2 transition-all cursor-pointer border ${
                  active
                    ? 'bg-[#D4A017] text-[#111216] border-[#D4A017] shadow-sm'
                    : 'bg-card hover:bg-muted text-muted-foreground hover:text-foreground border-border'
                }`}
              >
                <span className="relative w-7 h-7 rounded-full overflow-hidden bg-white border border-[#D4A017]/40 shrink-0 flex items-center justify-center">
                  {cat.imageUrl ? (
                    <Image
                      src={cat.imageUrl}
                      alt={cat.name}
                      fill
                      sizes="28px"
                      className="object-cover"
                    />
                  ) : (
                    <Icons.package className="w-3.5 h-3.5 text-[#D4A017]" />
                  )}
                </span>
                <span>
                  {cat.name} <span className="opacity-75">({count})</span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Barra de Herramientas B2B: Marca, Orden y Cambio de Vista */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card border border-border/80 p-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {brands.length > 0 && (
              <select
                value={selectedBrand}
                onChange={(e) => setSelectedBrand(e.target.value)}
                className="h-9 px-3 rounded-xl border border-border bg-background text-xs font-semibold outline-none focus:border-[#D4A017]"
              >
                <option value="all">Todas las marcas</option>
                {brands.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            )}

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as WholesaleSort)}
              className="h-9 px-3 rounded-xl border border-border bg-background text-xs font-semibold outline-none focus:border-[#D4A017]"
            >
              <option value="discount_desc">Ordenar: Mayor % ahorro</option>
              <option value="price_asc">Menor precio mayorista</option>
              <option value="price_desc">Mayor precio mayorista</option>
              <option value="stock_desc">Mayor stock disponible</option>
              <option value="name_asc">Nombre A-Z</option>
            </select>
          </div>

          {/* Selector de Organización: Tabla Rápida B2B vs Grilla B2B */}
          <div className="inline-flex rounded-xl bg-muted p-1 border border-border/60">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-[#111216] text-[#F5C542] shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icons.forms className="w-3.5 h-3.5" />
              Lista Rápida B2B
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[#111216] text-[#F5C542] shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icons.product className="w-3.5 h-3.5" />
              Grilla Tarjetas
            </button>
          </div>
        </div>

        {/* Listado de Productos */}
        {isLoadingProducts ? (
          <div className="rounded-2xl border border-[#D4A017]/20 bg-card overflow-hidden">
            <div className="bg-[#12141A] h-10 w-full" />
            <div className="divide-y divide-border/60">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="flex items-center justify-between gap-4 p-4 animate-pulse">
                  <div className="flex items-center gap-3 flex-1">
                    <div className="w-14 h-14 rounded-xl bg-muted shrink-0" />
                    <div className="space-y-2 flex-1 max-w-md">
                      <div className="h-3 w-24 rounded bg-muted" />
                      <div className="h-4 w-3/4 rounded bg-muted" />
                    </div>
                  </div>
                  <div className="h-6 w-20 rounded bg-muted hidden sm:block" />
                  <div className="h-9 w-28 rounded-xl bg-[#D4A017]/20" />
                </div>
              ))}
            </div>
          </div>
        ) : paginatedProducts.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card p-10 text-center space-y-3">
            <Icons.package className="w-10 h-10 text-muted-foreground mx-auto" />
            <h2 className="font-bebas text-2xl tracking-wider">
              No encontramos productos con esos filtros
            </h2>
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setSelectedCategory('all');
                setSelectedBrand('all');
              }}
              className="px-4 py-2 rounded-xl bg-[#D4A017] text-[#111216] text-xs font-black cursor-pointer"
            >
              Restablecer filtros
            </button>
          </div>
        ) : viewMode === 'table' ? (
          <div className="rounded-2xl border border-[#D4A017]/25 bg-card overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#12141A] text-zinc-300 text-[11px] uppercase tracking-wider border-b border-[#D4A017]/30">
                    <th className="py-3 pl-4 pr-3 font-bold">Producto / SKU</th>
                    <th className="py-3 px-3 font-bold">Stock</th>
                    <th className="py-3 px-3 font-bold">Tarifa Mayorista</th>
                    <th className="py-3 px-3 font-bold text-center">Mínimo</th>
                    <th className="py-3 px-3 font-bold">Cantidad</th>
                    <th className="py-3 pl-3 pr-4 font-bold text-right">Subtotal / Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedProducts.map((product) => (
                    <WholesaleTableRow
                      key={product.id}
                      product={product}
                      onQuickView={setQuickViewProduct}
                      onAdd={handleAddWholesale}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {paginatedProducts.map((product) => (
              <WholesaleGridCard
                key={product.id}
                product={product}
                onQuickView={setQuickViewProduct}
                onAdd={handleAddWholesale}
              />
            ))}
          </div>
        )}

        {/* Paginación */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-2">
            <p className="text-xs text-muted-foreground">
              Página <strong>{currentPage}</strong> de <strong>{totalPages}</strong> (
              {filteredProducts.length} productos)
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
      </main>

      {/* Reutilización de Carrito, Modal de Éxito y Vista Rápida */}
      <CartDrawer />
      <OrderSuccessModal />
      <ProductQuickView
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
      />
    </div>
  );
}
