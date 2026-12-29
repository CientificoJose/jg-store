'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { StoreProduct } from '@/types/store';
import { formatPrice } from '@/lib/whatsapp';
import { useCartStore } from '@/hooks/use-cart-store';
import { useFavoritesStore } from '@/hooks/use-favorites-store';
import { STORE_VISIBILITY } from '@/config/visibility.config';
import { getProductColorSummary } from '@/lib/color-variants';
import { Icons } from '@/components/icons';
import { toast } from 'sonner';

interface ProductCardProps {
  product: StoreProduct;
  onQuickView: (product: StoreProduct) => void;
}

export function ProductCard({ product, onQuickView }: ProductCardProps) {
  const { addItem, wholesaleMode } = useCartStore();
  const { isFavorite, toggleFavorite } = useFavoritesStore();
  const isFav = isFavorite(product.id);
  const [quantity, setQuantity] = useState<number>(
    wholesaleMode ? product.min_wholesale_qty : 1
  );

  const isOutOfStock = product.stock <= 0;
  const isLowStock = product.stock > 0 && product.stock <= 10;
  const colorSummary = getProductColorSummary(product);
  const qualifiesForWholesale = STORE_VISIBILITY.showWholesalePrices && quantity >= product.min_wholesale_qty;
  const discountPercent = Math.round(
    ((product.retail_price - product.wholesale_price) / product.retail_price) * 100
  );

  const currentUnitPrice = qualifiesForWholesale
    ? product.wholesale_price
    : product.retail_price;

  const currentTotal = Number((currentUnitPrice * quantity).toFixed(2));

  const handleDecrease = () => {
    if (quantity > 1) {
      setQuantity((q) => q - 1);
    }
  };

  const handleIncrease = () => {
    if (quantity < product.stock) {
      setQuantity((q) => q + 1);
    } else {
      toast.info(`Stock máximo alcanzado (${product.stock} unidades)`);
    }
  };

  const handleAddToCart = () => {
    const res = addItem(product, quantity);
    if (res.success) {
      toast.success(`Agregado al carrito`, {
        description: STORE_VISIBILITY.showWholesalePrices
          ? `${quantity}x ${product.name} (${qualifiesForWholesale ? 'Precio Mayorista' : 'Precio Detal'})`
          : `${quantity}x ${product.name}`
      });
    } else {
      toast.error(res.message || 'No se pudo agregar al carrito');
    }
  };

  return (
    <div className="group flex flex-col justify-between rounded-2xl bg-card border border-border/80 hover:border-[#E63946]/50 hover:shadow-xl hover:shadow-[#E63946]/10 transition-all duration-300 overflow-hidden font-gotham">
      {/* Contenedor Superior: Imagen y Badges */}
      <div className="relative aspect-square w-full overflow-hidden bg-white dark:bg-card/60 p-2.5">
        <Link
          href={`/producto/${product.id}`}
          className="block w-full h-full relative cursor-pointer"
        >
          <Image
            src={product.image_url}
            alt={product.name}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            className="object-contain group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
          />
        </Link>

        {/* Badges superiores con identidad JG Store */}
        <div className="absolute top-2.5 left-2.5 flex flex-col gap-1.5 z-10 pointer-events-none">
          {isOutOfStock ? (
            <span className="px-2.5 py-1 rounded-md bg-[#6C757D]/95 text-white text-[11px] font-bold tracking-wide shadow-sm font-gotham">
              Sin Stock
            </span>
          ) : isLowStock && STORE_VISIBILITY.showLowStockAlerts ? (
            <span className="px-2.5 py-1 rounded-md bg-[#E63946] text-white text-[11px] font-bold tracking-wide shadow-sm font-gotham">
              Últimas {product.stock} unid.
            </span>
          ) : (
            <span className="px-2.5 py-1 rounded-md bg-emerald-600/90 text-white text-[11px] font-semibold tracking-wide shadow-sm font-gotham">
              {STORE_VISIBILITY.showExactStockNumbers ? `${product.stock} en stock` : 'En stock'}
            </span>
          )}

          {STORE_VISIBILITY.showWholesalePrices && discountPercent > 0 && (
            <span className="px-2 py-0.5 rounded-md bg-[#D4A017] text-white text-[10px] font-black tracking-wider shadow-sm font-gotham uppercase">
              -{discountPercent}% Mayor
            </span>
          )}
        </div>

        {/* Acciones flotantes superiores (Favoritos y Vista Rápida) */}
        <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5 z-10">
          {/* Botón de Favorito */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              const added = toggleFavorite(product.id);
              if (added) {
                toast.success('Guardado en favoritos', {
                  description: product.name
                });
              } else {
                toast.info('Eliminado de favoritos', {
                  description: product.name
                });
              }
            }}
            aria-label={isFav ? "Quitar de favoritos" : "Guardar en favoritos"}
            title={isFav ? "Quitar de favoritos" : "Guardar en favoritos"}
            className={`w-8 h-8 rounded-full backdrop-blur-md flex items-center justify-center transition-all duration-200 shadow-md cursor-pointer ${
              isFav
                ? 'bg-[#E63946] text-white shadow-[#E63946]/30 scale-105'
                : 'bg-background/90 text-[#6C757D] hover:text-[#E63946] hover:bg-background'
            }`}
          >
            <Icons.heart className={`w-4 h-4 transition-transform duration-200 ${isFav ? 'fill-current scale-110' : ''}`} />
          </button>

          {/* Botón de Vista Rápida */}
          <button
            onClick={() => onQuickView(product)}
            aria-label="Ver detalles"
            title="Vista rápida del producto"
            className="w-8 h-8 rounded-full bg-background/90 backdrop-blur-md text-[#6C757D] hover:text-[#E63946] hover:bg-background flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-200 shadow-md cursor-pointer"
          >
            <Icons.search className="w-4 h-4" />
          </button>
        </div>

        {/* Indicador de variantes de color */}
        {colorSummary.hasMultipleColors && (
          <div
            title={
              colorSummary.colors.length > 0
                ? `Colores disponibles: ${colorSummary.colors.join(', ')}`
                : `${colorSummary.count} colores disponibles`
            }
            className="absolute bottom-2.5 right-2.5 z-10 inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-background/90 dark:bg-zinc-900/90 backdrop-blur-md border border-border/80 shadow-sm pointer-events-none"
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

      {/* Contenido Central: Info y Precios */}
      <div className="p-4 flex-1 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between text-xs text-[#6C757D] mb-1">
            <span className="font-semibold text-[#E63946]">
              {product.category_name}
            </span>
            {product.product_variants && product.product_variants.length > 1 && (
              <span className="text-[10px] font-bold text-foreground/80 bg-muted px-1.5 py-0.5 rounded-md flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E63946]" />
                {product.product_variants.length} colores
              </span>
            )}
          </div>

          <h3 className="font-semibold text-sm sm:text-base text-foreground line-clamp-2 leading-snug group-hover:text-[#E63946] transition-colors">
            <Link href={`/producto/${product.id}`} className="hover:text-[#E63946]">
              {product.name}
            </Link>
          </h3>

          <p className="text-xs text-[#6C757D] line-clamp-2 mt-1.5 leading-relaxed">
            {product.description}
          </p>
        </div>

        {/* Bloque de Precios */}
        <div className="mt-4 pt-3 border-t border-border/60">
          {STORE_VISIBILITY.showWholesalePrices ? (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <span className="text-[10px] font-semibold text-[#6C757D] uppercase tracking-wider block">
                    Precio Detal
                  </span>
                  <span className="text-lg font-bold text-foreground font-gotham">
                    {formatPrice(product.retail_price)}
                  </span>
                </div>

                <div className="text-right">
                  <span className="text-[10px] font-bold text-[#D4A017] uppercase tracking-wider block font-gotham">
                    Mayor (desde {product.min_wholesale_qty} unid.)
                  </span>
                  <span className="text-xl font-bold text-[#D4A017] font-bebas tracking-wide">
                    {formatPrice(product.wholesale_price)}
                  </span>
                </div>
              </div>

              {/* Banner de Estado de Tarifa según la cantidad seleccionada */}
              <div className="mt-2.5">
                {qualifiesForWholesale ? (
                  <div className="flex items-center gap-1.5 p-1.5 rounded-lg bg-[#D4A017]/10 border border-[#D4A017]/25 text-[#D4A017] text-[11px] font-semibold">
                    <Icons.tags className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      ¡Tarifa Mayorista aplicada! Ahorras{' '}
                      {formatPrice((product.retail_price - product.wholesale_price) * quantity)}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-[11px] text-[#6C757D] bg-muted/40 p-1.5 rounded-lg">
                    <span>
                      Lleva <strong className="text-[#E63946]">{product.min_wholesale_qty - quantity} más</strong> para precio mayor
                    </span>
                    <span className="text-[#D4A017] font-bold font-bebas text-sm">
                      {formatPrice(product.wholesale_price)} c/u
                    </span>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <span className="text-[10px] font-semibold text-[#6C757D] uppercase tracking-wider block">
                  Precio
                </span>
                <span className="text-xl font-bold text-foreground font-gotham">
                  {formatPrice(product.retail_price)}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Controles Inferiores: Selector de Cantidad y Botón Carrito */}
      <div className="p-4 pt-0">
        <div className="flex items-center gap-2">
          {/* Selector de cantidad */}
          <div className="flex items-center border border-border/80 rounded-xl bg-background overflow-hidden shrink-0">
            <button
              onClick={handleDecrease}
              disabled={isOutOfStock || quantity <= 1}
              className="w-8 h-9 flex items-center justify-center hover:bg-muted text-[#6C757D] hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Icons.minus className="w-3.5 h-3.5" />
            </button>
            <span className="w-9 text-center text-xs font-bold text-foreground">
              {quantity}
            </span>
            <button
              onClick={handleIncrease}
              disabled={isOutOfStock || quantity >= product.stock}
              className="w-8 h-9 flex items-center justify-center hover:bg-muted text-[#6C757D] hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Icons.add className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Botón Agregar con Rojo Pasión */}
          <button
            onClick={handleAddToCart}
            disabled={isOutOfStock}
            className={`flex-1 h-9 rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
              isOutOfStock
                ? 'bg-muted text-[#6C757D] cursor-not-allowed border border-border'
                : 'bg-[#E63946] hover:bg-[#d62839] text-white shadow-sm shadow-[#E63946]/20 active:scale-[0.98]'
            }`}
          >
            <Icons.cart className="w-4 h-4" />
            <span>{isOutOfStock ? 'Sin Stock' : `Agregar • ${formatPrice(currentTotal)}`}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
