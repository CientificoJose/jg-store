'use client';

import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useUser } from '@clerk/nextjs';
import { useAuthPromptStore } from '@/hooks/use-auth-prompt-store';
import { StoreProduct, ProductVariant } from '@/types/store';
import { formatPrice, JG_STORE_WHATSAPP_NUMBER } from '@/lib/whatsapp';
import { useCartStore } from '@/hooks/use-cart-store';
import { STORE_VISIBILITY } from '@/config/visibility.config';
import { Icons } from '@/components/icons';
import { toast } from 'sonner';

interface WeeklyFeaturedSpotlightProps {
  product: StoreProduct | null;
}

export function WeeklyFeaturedSpotlight({ product }: WeeklyFeaturedSpotlightProps) {
  const { isSignedIn } = useUser();
  const openAuthPrompt = useAuthPromptStore((s) => s.openAuthPrompt);
  const { addItem, setOpen } = useCartStore();
  const variants = product?.product_variants || [];

  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | undefined>(
    variants.length > 0 ? variants[0] : undefined
  );
  const [quantity, setQuantity] = useState<number>(1);

  useEffect(() => {
    const nextVariants = product?.product_variants || [];
    setSelectedVariant(nextVariants.length > 0 ? nextVariants[0] : undefined);
    setQuantity(1);
  }, [product?.id]);

  if (!product) return null;

  const isOutOfStock = product.stock <= 0;
  const qualifiesForWholesale =
    STORE_VISIBILITY.showWholesalePrices && quantity >= product.min_wholesale_qty;
  const activeUnitPrice = qualifiesForWholesale
    ? product.wholesale_price
    : product.retail_price;

  const displayImage = selectedVariant?.image_url || product.image_url;
  const displayDescription =
    product.description && product.description.trim() !== product.name.trim()
      ? product.description
      : `Artículo seleccionado de ${product.category_name || 'nuestro catálogo'}${
          product.brand ? ` • Marca ${product.brand}` : ''
        }. Calidad garantizada con stock inmediato para entrega y envíos a todo el país.`;

  const handleDecrease = () => {
    if (quantity > 1) setQuantity((q) => q - 1);
  };

  const handleIncrease = () => {
    if (quantity < product.stock) {
      setQuantity((q) => q + 1);
    } else {
      toast.info(`Stock máximo alcanzado (${product.stock} unidades)`);
    }
  };

  const handleAddToCart = () => {
    if (isOutOfStock) return;
    const res = addItem(product, quantity, selectedVariant);
    if (res.success) {
      const variantDesc = selectedVariant?.attribute_color
        ? ` (Color: ${selectedVariant.attribute_color})`
        : '';
      toast.success('Producto agregado al carrito', {
        description: `${quantity}x ${product.name}${variantDesc}`
      });
      setOpen(true);
    } else {
      toast.error(res.message || 'No se pudo agregar al carrito');
    }
  };

  const handleWhatsAppQuote = () => {
    if (!isSignedIn) {
      openAuthPrompt({
        title: 'Inicia sesión para cotizar por WhatsApp',
        description:
          'Para solicitar una cotización por WhatsApp necesitas iniciar sesión con tu cuenta.'
      });
      return;
    }

    const colorText = selectedVariant?.attribute_color
      ? ` - Color: ${selectedVariant.attribute_color}`
      : '';
    const skuText = selectedVariant?.variant_sku || product.sku;
    const msg = `¡Hola JG Store! Quiero cotizar el *Producto Destacado de la Semana*:\n• *${product.name}*${colorText}\n• Código/SKU: ${skuText}\n• Cantidad: ${quantity} ${product.unit || 'unidad'}(s)\n• Precio web: ${formatPrice(activeUnitPrice)}`;
    const url = `https://wa.me/${JG_STORE_WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
  };

  return (
    <section
      aria-label="Producto Destacado de la Semana"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 font-gotham"
    >
      <div className="relative rounded-2xl md:rounded-3xl border border-[#D4A017]/50 bg-card shadow-xl shadow-[#D4A017]/10 overflow-visible">
        {/* Etiqueta Superior Centrada */}
        <div className="flex justify-center -mt-3.5 relative z-10">
          <span className="inline-flex items-center gap-1.5 px-4 py-1 rounded-full bg-gradient-to-r from-[#D4A017] via-[#E5B82E] to-[#D4A017] text-black text-[11px] sm:text-xs font-extrabold uppercase tracking-wider shadow-md">
            <Icons.sparkles className="w-3.5 h-3.5" />
            <span>Producto Destacado de la Semana</span>
          </span>
        </div>

        <div className="p-5 sm:p-7 lg:p-9 grid grid-cols-1 md:grid-cols-12 gap-6 lg:gap-10 items-center">
          {/* Columna Izquierda: Foto Grande */}
          <div className="md:col-span-5">
            <Link
              href={`/producto/${product.id}`}
              className="group relative block aspect-square w-full max-w-[380px] mx-auto rounded-2xl bg-white p-4 border border-border/60 overflow-hidden shadow-sm"
            >
              <Image
                src={displayImage}
                alt={product.name}
                fill
                sizes="(max-width: 768px) 100vw, 400px"
                className="object-contain p-3 group-hover:scale-105 transition-transform duration-300"
              />
              {!isOutOfStock && (
                <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-emerald-600/95 text-white text-[11px] font-semibold shadow-xs">
                  {STORE_VISIBILITY.showExactStockNumbers
                    ? `${product.stock} en stock`
                    : 'En stock'}
                </span>
              )}
            </Link>
          </div>

          {/* Columna Derecha: Info, Descripción, Colores, Precio y Botones */}
          <div className="md:col-span-7 flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[#E63946]/15 text-[#E63946] border border-[#E63946]/30">
                {product.category_name || 'Destacado'}
              </span>
              {product.sku && (
                <span className="text-[11px] font-mono text-[#6C757D]">
                  SKU: {selectedVariant?.variant_sku || product.sku}
                </span>
              )}
            </div>

            <div>
              <Link href={`/producto/${product.id}`} className="hover:text-[#E63946] transition-colors">
                <h3 className="text-2xl sm:text-3xl lg:text-4xl font-bebas tracking-wide text-foreground leading-tight">
                  {product.name}
                </h3>
              </Link>
              <p className="text-xs sm:text-sm text-[#6C757D] mt-2 leading-relaxed line-clamp-3">
                {displayDescription}
              </p>
            </div>

            {/* Selector de Colores / Variantes */}
            {variants.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-foreground/80 block">
                  Color / Variante:{' '}
                  <strong className="text-foreground">
                    {selectedVariant?.attribute_color || 'Estándar'}
                  </strong>
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {variants.map((v) => {
                    const isSelected = selectedVariant?.id === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedVariant(v)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                          isSelected
                            ? 'border-[#D4A017] bg-[#D4A017]/15 text-foreground ring-1 ring-[#D4A017]'
                            : 'border-border bg-background/60 text-[#6C757D] hover:border-foreground/40 hover:text-foreground'
                        }`}
                      >
                        {v.attribute_color || v.variant_sku}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Precio */}
            <div className="pt-1">
              <div className="flex items-baseline gap-2.5 flex-wrap">
                <span className="text-3xl sm:text-4xl font-extrabold text-foreground tracking-tight">
                  {formatPrice(activeUnitPrice)}
                </span>
                <span className="text-xs font-semibold text-[#6C757D] uppercase">ARS</span>
                {qualifiesForWholesale && (
                  <span className="px-2 py-0.5 rounded-md bg-[#D4A017]/20 text-[#D4A017] text-[11px] font-bold">
                    Tarifa Mayorista Aplicada
                  </span>
                )}
              </div>
              {STORE_VISIBILITY.showWholesalePrices && !qualifiesForWholesale && product.min_wholesale_qty > 1 && (
                <p className="text-[11px] text-[#6C757D] mt-0.5">
                  Llevando {product.min_wholesale_qty}+ unidades pagás{' '}
                  <strong className="text-[#D4A017]">{formatPrice(product.wholesale_price)}</strong> c/u
                </p>
              )}
            </div>

            {/* Cantidad + Acciones */}
            <div className="pt-2 flex flex-wrap items-center gap-3">
              {/* Selector de Cantidad */}
              <div className="inline-flex items-center rounded-xl border border-border bg-background h-11 px-1">
                <button
                  type="button"
                  onClick={handleDecrease}
                  disabled={quantity <= 1 || isOutOfStock}
                  aria-label="Disminuir cantidad"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-foreground hover:bg-muted disabled:opacity-40 cursor-pointer"
                >
                  <Icons.minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-9 text-center text-sm font-bold text-foreground">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={handleIncrease}
                  disabled={quantity >= product.stock || isOutOfStock}
                  aria-label="Aumentar cantidad"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-foreground hover:bg-muted disabled:opacity-40 cursor-pointer"
                >
                  <Icons.add className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Agregar al Carrito */}
              <button
                type="button"
                onClick={handleAddToCart}
                disabled={isOutOfStock}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#E63946] hover:bg-[#d62839] disabled:opacity-50 text-white font-semibold text-xs sm:text-sm shadow-lg shadow-[#E63946]/30 transition-all cursor-pointer"
              >
                <Icons.cart className="w-4 h-4" />
                <span>{isOutOfStock ? 'Agotado' : 'Agregar al Carrito'}</span>
              </button>

              {/* Cotizar por WhatsApp */}
              <button
                type="button"
                onClick={handleWhatsAppQuote}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white font-semibold text-xs sm:text-sm shadow-lg shadow-[#25D366]/25 transition-all cursor-pointer"
              >
                <Icons.whatsapp className="w-4 h-4 fill-current" />
                <span>Cotizar por WhatsApp</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
