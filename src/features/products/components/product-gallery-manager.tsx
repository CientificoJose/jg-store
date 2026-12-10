'use client';

import React, { useState, useRef } from 'react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Icons } from '@/components/icons';
import { toast } from 'sonner';

type AngleKey = 'rear' | 'closeup' | 'three_quarter';

interface ProductGalleryManagerProps {
  productId?: string;
  productName: string;
  images: string[];
  onChange: (nextImages: string[]) => void;
}

const SHOW_AI_IMAGE_GENERATOR = false;

const ANGLE_BUTTONS: Array<{ key: AngleKey; label: string }> = [
  { key: 'rear', label: '2. Vista Trasera' },
  { key: 'closeup', label: '3. De Cerca' },
  { key: 'three_quarter', label: '4. Ángulo 3/4' }
];

export function ProductGalleryManager({
  productId,
  productName,
  images,
  onChange
}: ProductGalleryManagerProps) {
  const [newUrlInput, setNewUrlInput] = useState('');
  const [customInstruction, setCustomInstruction] = useState('');
  const [generatingKey, setGeneratingKey] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const mainImage = images[0] || '';

  const handleAddUrl = () => {
    const trimmed = newUrlInput.trim();
    if (!trimmed) return;
    if (images.includes(trimmed)) {
      toast.info('Esa imagen ya está en la galería.');
      return;
    }
    onChange([...images, trimmed]);
    setNewUrlInput('');
    toast.success('Imagen agregada a la galería');
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('productId', productId || 'draft');

      const res = await fetch('/api/products/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'No se pudo subir la imagen');
      }
      onChange([...images, data.url]);
      toast.success('Imagen subida y agregada a la galería');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error subiendo imagen');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleGenerateAngles = async (angles: AngleKey[], labelKey: string) => {
    if (!mainImage) {
      toast.error('Primero ingresa o sube una imagen principal de referencia.');
      return;
    }
    setGeneratingKey(labelKey);
    try {
      const res = await fetch('/api/products/ai-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: productId || 'draft',
          productName,
          referenceImageUrl: mainImage,
          angles,
          customInstruction: customInstruction.trim() || undefined,
          autoSave: Boolean(productId)
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'No se pudieron generar las imágenes con Gemini');
      }

      if (Array.isArray(data.images) && data.images.length > 0) {
        onChange(data.images);
      } else {
        const newUrls = (data.generated || []).map((g: { url: string }) => g.url);
        onChange(Array.from(new Set([...images, ...newUrls])));
      }

      const count = data.generated?.length || 0;
      toast.success(
        productId
          ? `Se generaron y guardaron ${count} imagen(es) con IA`
          : `Se generaron ${count} imagen(es) con IA (recuerda guardar el producto)`
      );
      if (Array.isArray(data.errors) && data.errors.length > 0) {
        toast.warning(`Algunos ángulos fallaron: ${data.errors.join(' | ')}`);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Error generando imágenes con IA');
    } finally {
      setGeneratingKey(null);
    }
  };

  const handleRemove = (index: number) => {
    if (images.length <= 1) {
      toast.warning('El producto debe conservar al menos 1 imagen principal.');
      return;
    }
    const next = images.filter((_, idx) => idx !== index);
    onChange(next);
  };

  const handleMakePrimary = (index: number) => {
    if (index === 0) return;
    const target = images[index];
    const next = [target, ...images.filter((_, idx) => idx !== index)];
    onChange(next);
    toast.success('Imagen establecida como portada principal (#1)');
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= images.length) return;
    const next = [...images];
    [next[index], next[targetIdx]] = [next[targetIdx], next[index]];
    onChange(next);
  };

  return (
    <div className='rounded-2xl border border-border/80 bg-muted/20 p-4 sm:p-5 space-y-4'>
      <div className='flex flex-col sm:flex-row sm:items-center justify-between gap-3'>
        <div>
          <h3 className='text-sm font-bold text-foreground flex items-center gap-2'>
            <Icons.sparkles className='w-4 h-4 text-[#D4A017]' />
            <span>Galería de Imágenes del Producto</span>
          </h3>
          <p className='text-xs text-muted-foreground mt-0.5'>
            La imagen #1 es la portada principal. Puedes subir fotos, pegar URLs, reordenar o eliminar imágenes.
          </p>
        </div>

        {SHOW_AI_IMAGE_GENERATOR && (
          <Button
            type='button'
            disabled={Boolean(generatingKey) || !mainImage}
            onClick={() => handleGenerateAngles(['rear', 'closeup', 'three_quarter'], 'all')}
            className='bg-gradient-to-r from-[#E63946] to-[#D4A017] hover:opacity-95 text-white font-bold text-xs shadow-md cursor-pointer shrink-0'
          >
            {generatingKey === 'all' ? (
              <>
                <Icons.refresh className='w-4 h-4 mr-1.5 animate-spin' />
                <span>Generando 3 ángulos...</span>
              </>
            ) : (
              <>
                <Icons.sparkles className='w-4 h-4 mr-1.5' />
                <span>Generar 3 ángulos con IA</span>
              </>
            )}
          </Button>
        )}
      </div>

      {/* Botones por ángulo individual + instrucción opcional */}
      {SHOW_AI_IMAGE_GENERATOR && (
        <div className='grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center'>
          <div className='lg:col-span-6 flex flex-wrap gap-2'>
            {ANGLE_BUTTONS.map((btn) => (
              <Button
                key={btn.key}
                type='button'
                variant='outline'
                size='sm'
                disabled={Boolean(generatingKey) || !mainImage}
                onClick={() => handleGenerateAngles([btn.key], btn.key)}
                className='text-xs cursor-pointer'
              >
                {generatingKey === btn.key ? (
                  <Icons.refresh className='w-3.5 h-3.5 mr-1 animate-spin' />
                ) : (
                  <Icons.sparkles className='w-3.5 h-3.5 mr-1 text-[#D4A017]' />
                )}
                {btn.label}
              </Button>
            ))}
          </div>
          <div className='lg:col-span-6'>
            <Input
              value={customInstruction}
              onChange={(e) => setCustomInstruction(e.target.value)}
              placeholder='Indicación opcional para la IA (ej: mostrar cierre metálico, fondo blanco)...'
              className='h-8 text-xs bg-background'
            />
          </div>
        </div>
      )}

      {/* Cuadrícula de imágenes actuales */}
      {images.length > 0 && (
        <div className='grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3'>
          {images.map((imgUrl, idx) => (
            <div
              key={`${imgUrl}-${idx}`}
              className={`group relative rounded-xl border bg-card overflow-hidden flex flex-col ${
                idx === 0 ? 'border-[#E63946] ring-1 ring-[#E63946]/30' : 'border-border'
              }`}
            >
              <div className='relative aspect-square bg-white'>
                <Image
                  src={imgUrl}
                  alt={`Producto imagen ${idx + 1}`}
                  fill
                  className='object-contain p-1.5'
                  unoptimized
                />
                <span
                  className={`absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold shadow-xs ${
                    idx === 0
                      ? 'bg-[#E63946] text-white'
                      : 'bg-black/70 text-white'
                  }`}
                >
                  {idx === 0 ? '#1 Portada' : `#${idx + 1}`}
                </span>
              </div>

              <div className='p-1.5 flex items-center justify-between gap-1 bg-muted/40 border-t border-border/60'>
                <div className='flex items-center gap-0.5'>
                  <button
                    type='button'
                    onClick={() => handleMove(idx, -1)}
                    disabled={idx === 0}
                    title='Mover antes'
                    className='p-1 rounded hover:bg-muted disabled:opacity-30 cursor-pointer text-xs'
                  >
                    <Icons.chevronLeft className='w-3.5 h-3.5' />
                  </button>
                  <button
                    type='button'
                    onClick={() => handleMove(idx, 1)}
                    disabled={idx === images.length - 1}
                    title='Mover después'
                    className='p-1 rounded hover:bg-muted disabled:opacity-30 cursor-pointer text-xs'
                  >
                    <Icons.chevronRight className='w-3.5 h-3.5' />
                  </button>
                </div>

                {idx !== 0 && (
                  <button
                    type='button'
                    onClick={() => handleMakePrimary(idx)}
                    className='px-1.5 py-0.5 rounded text-[10px] font-semibold bg-background border border-border hover:border-[#E63946] hover:text-[#E63946] cursor-pointer'
                  >
                    Portada
                  </button>
                )}

                <button
                  type='button'
                  onClick={() => handleRemove(idx)}
                  title='Quitar imagen'
                  className='p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer'
                >
                  <Icons.trash className='w-3.5 h-3.5' />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Agregar imagen manualmente (archivo o URL) */}
      <div className='flex flex-col sm:flex-row gap-2 pt-1'>
        <input
          ref={fileInputRef}
          type='file'
          accept='image/jpeg,image/png,image/webp'
          onChange={handleUploadFile}
          className='hidden'
        />
        <Button
          type='button'
          variant='outline'
          size='sm'
          disabled={isUploading}
          onClick={() => fileInputRef.current?.click()}
          className='text-xs cursor-pointer shrink-0'
        >
          {isUploading ? (
            <Icons.refresh className='w-3.5 h-3.5 mr-1.5 animate-spin' />
          ) : (
            <Icons.add className='w-3.5 h-3.5 mr-1.5' />
          )}
          Subir desde PC
        </Button>

        <div className='flex-1 flex gap-2'>
          <Input
            value={newUrlInput}
            onChange={(e) => setNewUrlInput(e.target.value)}
            placeholder='O pega una URL de imagen para agregar a la galería (https://...)'
            className='h-8 text-xs bg-background'
          />
          <Button
            type='button'
            variant='secondary'
            size='sm'
            onClick={handleAddUrl}
            className='text-xs cursor-pointer shrink-0'
          >
            Agregar URL
          </Button>
        </div>
      </div>
    </div>
  );
}
