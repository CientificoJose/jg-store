'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useUser, useClerk } from '@clerk/nextjs';
import { Logo } from '@/components/brand/logo';
import { Icons } from '@/components/icons';
import { useCartStore } from '@/hooks/use-cart-store';
import { useFavoritesStore } from '@/hooks/use-favorites-store';
import { formatPrice } from '@/lib/whatsapp';
import { PRODUCT_CATEGORIES } from '@/constants/categories';
import { useStoreConfigStore } from '@/hooks/use-store-config-store';
import { useCategories } from '@/hooks/use-categories';
import { STORE_VISIBILITY } from '@/config/visibility.config';
import { isApprovedAdminUser } from '@/lib/admin-auth';

interface StoreHeaderProps {
  searchQuery: string;
  onSearchChange: (val: string) => void;
  onSelectCategory: (categorySlug: string, subcategorySlug?: string) => void;
  selectedCategory?: string;
  selectedSubcategory?: string;
  onResetHome?: () => void;
}

export function StoreHeader({
  searchQuery,
  onSearchChange,
  onSelectCategory,
  selectedCategory = 'all',
  selectedSubcategory = 'all',
  onResetHome
}: StoreHeaderProps) {
  const router = useRouter();
  const { isSignedIn, user } = useUser();
  const { signOut } = useClerk();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      if (typeof document !== 'undefined') {
        document.cookie = 'jg_admin_verified=; path=/; max-age=0; SameSite=Lax';
        document.cookie = 'jg_admin_session=; path=/; max-age=0; SameSite=Lax';
      }
      try {
        sessionStorage.removeItem('jg_tab_session_active');
      } catch {}
      await signOut({ redirectUrl: '/' });
    } catch {
      if (typeof window !== 'undefined') {
        window.location.href = '/';
      }
    } finally {
      setIsSigningOut(false);
    }
  };
  const { setOpen, getSummary, wholesaleMode, toggleWholesaleMode } = useCartStore();
  const showWholesaleHeaderToggle = useStoreConfigStore(
    (s) => s.landing?.showWholesaleHeaderToggle ?? false
  );
  const { favoriteIds } = useFavoritesStore();
  const favoriteCount = favoriteIds.length;
  const [isCategoryMenuOpen, setIsCategoryMenuOpen] = useState(false);
  const [isWholesalePickerOpen, setIsWholesalePickerOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const { theme, setTheme, resolvedTheme } = useTheme();
  const summary = getSummary();

  const { categories: dynamicCategories } = useCategories();
  const availableCategories =
    dynamicCategories && dynamicCategories.length > 0
      ? dynamicCategories
      : PRODUCT_CATEGORIES;

  const activeCategory = availableCategories.find((c) => c.slug === selectedCategory);
  const activeSubcategory = activeCategory?.subcategories?.find(
    (s) => s.slug === selectedSubcategory
  );

  const sortedCategories = React.useMemo(() => {
    const lib = availableCategories.find((c) => c.slug === 'libreria');
    const rest = availableCategories.filter((c) => c.slug !== 'libreria');
    return lib ? [lib, ...rest] : availableCategories;
  }, [availableCategories]);

  const [hoveredCategorySlug, setHoveredCategorySlug] = useState<string>(() => {
    if (selectedCategory && selectedCategory !== 'all') return selectedCategory;
    return 'libreria';
  });

  useEffect(() => {
    if (selectedCategory && selectedCategory !== 'all') {
      setHoveredCategorySlug(selectedCategory);
    } else if (sortedCategories.length > 0) {
      if (!sortedCategories.some((c) => c.slug === hoveredCategorySlug)) {
        setHoveredCategorySlug(sortedCategories[0].slug);
      }
    }
  }, [selectedCategory, sortedCategories, hoveredCategorySlug]);

  const hoveredCategory =
    availableCategories.find((c) => c.slug === hoveredCategorySlug) ||
    sortedCategories[0];

  const isFilterActive = Boolean(
    (selectedCategory && selectedCategory !== 'all') ||
    (selectedSubcategory && selectedSubcategory !== 'all')
  );

  const buttonLabel = activeSubcategory
    ? activeSubcategory.name
    : activeCategory
    ? activeCategory.name
    : 'Categorías';

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted && (resolvedTheme === 'dark' || theme === 'dark');
  const safeFavoriteCount = mounted ? favoriteCount : 0;
  const safeTotalItems = mounted ? summary.total_items : 0;
  const safeSubtotal = mounted ? summary.subtotal : 0;

  // Estado local del buscador para disparar la búsqueda únicamente al presionar Enter o enviar
  const [localSearch, setLocalSearch] = useState(searchQuery);

  useEffect(() => {
    setLocalSearch(searchQuery);
  }, [searchQuery]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchChange(localSearch.trim());
  };

  const handleClearSearch = () => {
    setLocalSearch('');
    onSearchChange('');
  };

  const handleLogoClick = () => {
    setLocalSearch('');
    if (onResetHome) {
      onResetHome();
    } else {
      onSearchChange('');
      onSelectCategory('all');
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  return (
    <header className="sticky top-0 z-40 w-full bg-background/90 backdrop-blur-md border-b border-border/80 transition-all font-gotham">

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-3 sm:gap-4">
          
          {/* Logo de la Marca */}
          <div className="shrink-0 flex items-center gap-3">
            <Logo size="md" onClick={handleLogoClick} />
          </div>

          {/* Menú de Categorías (Dropdown) y Buscador */}
          <div className="flex-1 max-w-xl hidden md:flex items-center gap-2">
            {/* Botón selector de las 24 categorías */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsCategoryMenuOpen((v) => !v)}
                className={`h-10 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  isFilterActive
                    ? 'border-[#E63946] bg-[#E63946]/10 text-[#E63946]'
                    : 'border-border/80 bg-card hover:bg-muted text-foreground'
                }`}
              >
                <Icons.layout className="w-3.5 h-3.5 text-[#E63946]" />
                <span className="max-w-[140px] truncate">{buttonLabel}</span>
                <Icons.chevronDown
                  className={`w-3.5 h-3.5 text-[#6C757D] transition-transform duration-200 ${
                    isCategoryMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isCategoryMenuOpen && (
                <div
                  onMouseLeave={() => setIsCategoryMenuOpen(false)}
                  className="absolute left-0 top-full mt-2 w-72 sm:w-80 max-w-[calc(100vw-2rem)] max-h-[75vh] flex flex-col rounded-2xl bg-card border border-border/80 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-150 overflow-hidden"
                >
                  <div className="p-3 border-b border-border/60 flex items-center justify-between bg-muted/20 shrink-0">
                    <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                      Categorías
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCategory('all', 'all');
                        setIsCategoryMenuOpen(false);
                      }}
                      className="text-[11px] font-semibold text-[#E63946] hover:underline cursor-pointer"
                    >
                      Ver todo
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
                    {/* Opción Todos los Departamentos */}
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCategory('all', 'all');
                        setIsCategoryMenuOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                        !isFilterActive
                          ? 'bg-[#E63946] text-white shadow-xs'
                          : 'hover:bg-muted text-foreground'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <Icons.layout className="w-3.5 h-3.5" />
                        <span>Todos los Departamentos</span>
                      </span>
                      <Icons.chevronRight className="w-3.5 h-3.5 opacity-60" />
                    </button>

                    <div className="h-px bg-border/50 my-1" />

                    {sortedCategories.map((cat) => {
                      const isHovered = hoveredCategorySlug === cat.slug;
                      const isSelected = selectedCategory === cat.slug;
                      const IconComponent =
                        (Icons as Record<string, React.ComponentType<{ className?: string }>>)[cat.icon] ||
                        Icons.product;

                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onMouseEnter={() => setHoveredCategorySlug(cat.slug)}
                          onClick={() => {
                            onSelectCategory(cat.slug, 'all');
                            setIsCategoryMenuOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-[#E63946]/10 text-[#E63946] font-bold'
                              : isHovered
                              ? 'bg-muted/70 text-foreground font-semibold'
                              : 'hover:bg-muted/70 text-foreground'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <IconComponent
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isHovered || isSelected
                                  ? 'text-[#E63946]'
                                  : 'text-muted-foreground'
                              }`}
                            />
                            <span className="truncate">{cat.name}</span>
                          </span>

                          <Icons.chevronRight
                            className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                              isHovered || isSelected
                                ? 'translate-x-0.5 text-[#E63946]'
                                : 'text-muted-foreground/40'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Input de Búsqueda con disparador en Enter */}
            <form onSubmit={handleSearchSubmit} className="relative flex-1">
              <button
                type="submit"
                title="Buscar (Presiona Enter)"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6C757D] hover:text-[#E63946] transition-colors cursor-pointer"
              >
                <Icons.search className="w-4 h-4" />
              </button>
              <input
                type="text"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder={
                  activeCategory
                    ? `Buscar en ${activeCategory.name}...`
                    : 'Buscar productos...'
                }
                className="w-full h-10 pl-9 pr-8 rounded-xl border border-border/80 bg-card focus:bg-background text-xs sm:text-sm text-foreground focus:ring-2 focus:ring-[#E63946]/20 focus:border-[#E63946] transition-all outline-none"
              />
              {localSearch && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  title="Borrar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6C757D] hover:text-foreground cursor-pointer p-0.5"
                >
                  <Icons.close className="w-3.5 h-3.5" />
                </button>
              )}
            </form>
          </div>

          {/* Acciones del Lado Derecho */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Botón Modo Nocturno / Diurno */}
            <button
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              title={isDark ? 'Cambiar a Modo Diurno (Fondo blanco)' : 'Cambiar a Modo Nocturno'}
              aria-label="Alternar tema diurno y nocturno"
              className="h-10 px-3 rounded-xl border border-border/80 bg-card hover:bg-muted text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs text-foreground group"
            >
              {isDark ? (
                <>
                  <Icons.sun className="w-4 h-4 text-[#D4A017] group-hover:rotate-45 transition-transform duration-300" />
                  <span className="hidden sm:inline text-xs font-medium text-foreground">Diurno</span>
                </>
              ) : (
                <>
                  <Icons.moon className="w-4 h-4 text-[#6C757D] group-hover:-rotate-12 transition-transform duration-300" />
                  <span className="hidden sm:inline text-xs font-medium text-foreground">Nocturno</span>
                </>
              )}
            </button>

            {/* Acceso directo al Portal Mayorista (solo visible para admins con sesión activa) */}
            {mounted && isSignedIn && isApprovedAdminUser(user) && (
              <button
                type="button"
                onClick={() => setIsWholesalePickerOpen(true)}
                title="Elegir versión del Portal Mayorista B2B (Beta)"
                aria-label="Ir al Portal Mayorista"
                className="h-10 px-3 rounded-xl border border-[#D4A017]/50 bg-[#D4A017]/15 hover:bg-[#D4A017] text-[#B8860B] dark:text-[#F5C542] hover:text-[#111216] text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
              >
                <Icons.pro className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline font-bebas text-sm tracking-wider">MAYORISTA</span>
              </button>
            )}

            {/* Toggle Modo Mayorista */}
            {STORE_VISIBILITY.showWholesalePrices && showWholesaleHeaderToggle && (
              <button
                onClick={toggleWholesaleMode}
                title="Alternar vista de precios al mayor"
                className={`hidden sm:flex items-center gap-1.5 h-10 px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                  wholesaleMode
                    ? 'bg-[#D4A017]/15 border-[#D4A017]/40 text-[#D4A017] shadow-sm shadow-[#D4A017]/20'
                    : 'bg-card hover:bg-muted border-border text-[#6C757D] hover:text-foreground'
                }`}
              >
                <Icons.tags className="w-3.5 h-3.5" />
                <span>{wholesaleMode ? 'Mayorista' : 'Detal'}</span>
              </button>
            )}

            {/* Botón Iniciar Sesión / Usuario */}
            {mounted && (
              isSignedIn ? (
                <div className="flex items-center gap-1.5">
                  <span className="hidden lg:inline-flex items-center gap-1.5 h-10 px-3 rounded-xl border border-border bg-card text-xs font-semibold text-foreground">
                    <Icons.user className="w-3.5 h-3.5 text-[#E63946]" />
                    <span className="max-w-[110px] truncate">
                      {user?.firstName || user?.username || 'Mi Cuenta'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    disabled={isSigningOut}
                    title="Cerrar sesión"
                    className="h-10 px-2.5 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold text-[#6C757D] hover:text-foreground transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isSigningOut ? 'Saliendo...' : 'Salir'}
                  </button>
                </div>
              ) : (
                <Link
                  href="/sign-in"
                  className="h-10 px-3 rounded-xl border border-[#E63946]/40 bg-[#E63946]/10 hover:bg-[#E63946] text-[#E63946] hover:text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <Icons.user className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Iniciar sesión</span>
                </Link>
              )
            )}

            {/* Botón Mis Favoritos */}
            <Link
              href="/favoritos"
              title="Ver mi lista de productos favoritos"
              aria-label="Ver productos favoritos"
              className={`h-10 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs ${
                safeFavoriteCount > 0
                  ? 'bg-card hover:bg-muted border-[#FF85A2]/60 text-[#E63946]'
                  : 'bg-card hover:bg-muted border-border text-[#6C757D] hover:text-foreground'
              }`}
            >
              <Icons.heart className={`w-3.5 h-3.5 ${safeFavoriteCount > 0 ? 'fill-current text-[#E63946]' : ''}`} />
              <span className="hidden sm:inline">Favoritos</span>
              {safeFavoriteCount > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-[#E63946] text-white">
                  {safeFavoriteCount}
                </span>
              )}
            </Link>


            {/* Botón del Carrito con Rojo Pasión y Dorado */}
            <button
              onClick={() => setOpen(true)}
              aria-label="Abrir carrito"
              className="relative h-10 px-3 sm:px-4 rounded-xl bg-[#E63946] hover:bg-[#d62839] text-white font-semibold text-xs sm:text-sm flex items-center gap-2 shadow-md shadow-[#E63946]/25 transition-all cursor-pointer"
            >
              <Icons.cart className="w-4 h-4" />
              <span className="hidden sm:inline font-bebas text-base tracking-wider">
                {safeSubtotal > 0 ? formatPrice(safeSubtotal) : 'CARRITO'}
              </span>

              {safeTotalItems > 0 && (
                <span className="w-5 h-5 rounded-full bg-[#D4A017] text-white text-[11px] font-black flex items-center justify-center animate-bounce shadow-sm">
                  {safeTotalItems}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Buscador móvil con disparador en Enter */}
        <div className="pb-3 md:hidden">
          <form onSubmit={handleSearchSubmit} className="relative w-full">
            <button
              type="submit"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6C757D] hover:text-[#E63946]"
            >
              <Icons.search className="w-4 h-4" />
            </button>
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder={
                activeCategory
                  ? `Buscar en ${activeCategory.name}...`
                  : 'Buscar productos...'
              }
              className="w-full h-9 pl-9 pr-8 rounded-xl border border-border bg-card text-xs text-foreground focus:ring-2 focus:ring-[#E63946]/20 focus:border-[#E63946] outline-none"
            />
            {localSearch && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6C757D] p-0.5"
              >
                <Icons.close className="w-3.5 h-3.5" />
              </button>
            )}
          </form>
        </div>
      </div>

      {/* Modal Selector de Versión Beta Mayorista (en Portal sobre document.body para evitar el backdrop-blur del header) */}
      {mounted &&
        isWholesalePickerOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150 font-gotham"
            onClick={() => setIsWholesalePickerOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-3xl border border-[#D4A017]/40 bg-[#12141A] text-white p-6 shadow-2xl shadow-[#D4A017]/15 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#D4A017]/20 border border-[#D4A017]/40 text-[#F5C542] text-[10px] font-black uppercase tracking-widest mb-2">
                    <Icons.pro className="w-3 h-3" />
                    Versiones Beta B2B
                  </span>
                  <h3 className="font-bebas text-2xl tracking-wider text-white">
                    ¿A QUÉ VERSIÓN MAYORISTA QUERÉS ENTRAR?
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Elegí una de las dos versiones disponibles para probar y comparar.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsWholesalePickerOpen(false)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                  aria-label="Cerrar"
                >
                  <Icons.close className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    router.push('/mayorista');
                    setTimeout(() => setIsWholesalePickerOpen(false), 150);
                  }}
                  className="w-full text-left group rounded-2xl border border-[#D4A017]/35 bg-white/[0.04] hover:bg-[#D4A017]/15 hover:border-[#D4A017] p-4 flex items-center justify-between gap-3 transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-[#D4A017] text-[#111216] flex items-center justify-center shrink-0">
                      <Icons.forms className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-bebas text-lg tracking-wider text-[#F5C542]">
                        VERSIÓN 1 — LISTA RÁPIDA B2B
                      </p>
                      <p className="text-[11px] text-zinc-300">
                        Tabla ágil de reposición por bulto + selector rápido y grilla.
                      </p>
                    </div>
                  </div>
                  <Icons.arrowRight className="w-4 h-4 text-[#D4A017] shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    router.push('/mayorista-v2');
                    setTimeout(() => setIsWholesalePickerOpen(false), 150);
                  }}
                  className="w-full text-left group rounded-2xl border border-[#D4A017]/35 bg-white/[0.04] hover:bg-[#D4A017]/15 hover:border-[#D4A017] p-4 flex items-center justify-between gap-3 transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                      <Icons.store className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-bebas text-lg tracking-wider text-white group-hover:text-[#F5C542]">
                        VERSIÓN 2 — ESTILO TIENDA CLÁSICA
                      </p>
                      <p className="text-[11px] text-zinc-300">
                        Vitrina circular de rubros, barra lateral y tarjetas B2B.
                      </p>
                    </div>
                  </div>
                  <Icons.arrowRight className="w-4 h-4 text-[#D4A017] shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </header>
  );
}
