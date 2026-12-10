'use client';

import React, { useState, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { productKeys } from '../api/queries';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

interface BulkAiImagesDialogProps {
  scopeLabel: string;
  category?: string | null;
  subcategory?: string | null;
  subSubcategory?: string | null;
  search?: string | null;
}

interface BatchTargetItem {
  id: string;
  name: string;
  image_url: string;
}

export function BulkAiImagesDialog({
  scopeLabel,
  category,
  subcategory,
  subSubcategory,
  search
}: BulkAiImagesDialogProps) {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [onlyMissing, setOnlyMissing] = useState(true);
  const [batchLimit, setBatchLimit] = useState<number>(10);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0, currentName: '', ok: 0, fail: 0 });
  const [lastError, setLastError] = useState<string | null>(null);
  const abortRef = useRef(false);

  const handleStartBatch = async () => {
    setIsRunning(true);
    setLastError(null);
    abortRef.current = false;

    try {
      const qs = new URLSearchParams();
      if (category) qs.set('category', category);
      if (subcategory) qs.set('subcategory', subcategory);
      if (subSubcategory) qs.set('sub_subcategory', subSubcategory);
      if (search) qs.set('search', search);
      qs.set('onlyMissing', String(onlyMissing));

      const listRes = await fetch(`/api/products/ai-images/batch?${qs.toString()}`);
      const listData = await listRes.json();
      if (!listRes.ok || !listData.success) {
        throw new Error(listData.error || 'No se pudo obtener la lista de productos');
      }

      const allItems: BatchTargetItem[] = listData.items || [];
      const queue = batchLimit > 0 ? allItems.slice(0, batchLimit) : allItems;

      if (queue.length === 0) {
        toast.info('No hay productos pendientes de imágenes IA en este filtro.');
        setIsRunning(false);
        return;
      }

      let okCount = 0;
      let failCount = 0;
      setProgress({ current: 0, total: queue.length, currentName: queue[0].name, ok: 0, fail: 0 });

      for (let i = 0; i < queue.length; i++) {
        if (abortRef.current) break;

        const item = queue[i];
        setProgress({
          current: i + 1,
          total: queue.length,
          currentName: item.name,
          ok: okCount,
          fail: failCount
        });

        try {
          const genRes = await fetch('/api/products/ai-images', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              productId: item.id,
              productName: item.name,
              referenceImageUrl: item.image_url,
              angles: ['rear', 'closeup', 'three_quarter'],
              autoSave: true
            })
          });
          const genData = await genRes.json();
          if (!genRes.ok || !genData.success) {
            failCount++;
            setLastError(`${item.name}: ${genData.error || 'Error al generar'}`);
          } else {
            okCount++;
          }
        } catch (err: unknown) {
          failCount++;
          setLastError(
            `${item.name}: ${err instanceof Error ? err.message : 'Error de red'}`
          );
        }

        setProgress({
          current: i + 1,
          total: queue.length,
          currentName: item.name,
          ok: okCount,
          fail: failCount
        });
      }

      await queryClient.invalidateQueries({ queryKey: productKeys.all });

      if (abortRef.current) {
        toast.warning(`Lote detenido. Se completaron ${okCount} producto(s).`);
      } else if (okCount > 0) {
        toast.success(`¡Lote finalizado! ${okCount} producto(s) actualizados con 3 ángulos IA.`);
      } else {
        toast.error('No se pudo generar imágenes para los productos del lote.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error ejecutando lote IA';
      setLastError(msg);
      toast.error(msg);
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <>
      <button
        type='button'
        onClick={() => setIsOpen(true)}
        className='px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted/80 border border-border rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95'
        title='Generar automáticamente Vista Trasera, De Cerca y Ángulo 3/4 con Gemini en lote'
      >
        <Icons.sparkles className='w-3.5 h-3.5 text-[#D4A017]' />
        <span>Fotos IA Masivo</span>
      </button>

      {isOpen && (
        <div
          role='dialog'
          aria-modal='true'
          className='fixed inset-0 z-50 flex items-center justify-center p-4 font-gotham'
        >
          <button
            type='button'
            aria-label='Cerrar modal'
            disabled={isRunning}
            onClick={() => !isRunning && setIsOpen(false)}
            className='fixed inset-0 bg-black/65 backdrop-blur-sm cursor-default'
          />
          <div className='relative z-10 w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4'>
            <div className='flex items-start justify-between gap-3'>
              <div className='flex items-center gap-2.5'>
                <div className='w-9 h-9 rounded-xl bg-[#D4A017]/15 border border-[#D4A017]/30 text-[#D4A017] flex items-center justify-center'>
                  <Icons.sparkles className='w-5 h-5' />
                </div>
                <div>
                  <h3 className='text-base font-bold text-foreground'>
                    Generación Masiva de Fotos IA (Gemini)
                  </h3>
                  <p className='text-xs text-muted-foreground'>
                    Ámbito actual: <strong className='text-foreground'>{scopeLabel}</strong>
                  </p>
                </div>
              </div>
              {!isRunning && (
                <button
                  type='button'
                  onClick={() => setIsOpen(false)}
                  className='text-muted-foreground hover:text-foreground cursor-pointer p-1'
                >
                  <Icons.close className='w-4 h-4' />
                </button>
              )}
            </div>

            <div className='rounded-xl bg-muted/40 border border-border/70 p-3.5 text-xs text-muted-foreground space-y-2'>
              <p>
                Por cada producto se tomará su imagen principal como referencia y se agregarán automáticamente 3 ángulos en Supabase Storage:
              </p>
              <ul className='list-disc pl-4 space-y-0.5 text-foreground font-medium'>
                <li>2. Vista Trasera</li>
                <li>3. De Cerca (Plano detalle)</li>
                <li>4. Ángulo 3/4</li>
              </ul>
            </div>

            <div className='space-y-3'>
              <label className='flex items-center gap-2 text-xs text-foreground cursor-pointer select-none'>
                <input
                  type='checkbox'
                  checked={onlyMissing}
                  disabled={isRunning}
                  onChange={(e) => setOnlyMissing(e.target.checked)}
                  className='rounded border-border'
                />
                <span>Omitir productos que ya tienen 4 o más fotos</span>
              </label>

              <div className='flex items-center justify-between gap-3 text-xs'>
                <span className='font-medium text-muted-foreground'>
                  Cantidad máxima en esta tanda:
                </span>
                <select
                  value={batchLimit}
                  disabled={isRunning}
                  onChange={(e) => setBatchLimit(Number(e.target.value))}
                  className='h-8 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-foreground'
                >
                  <option value={5}>5 productos</option>
                  <option value={10}>10 productos</option>
                  <option value={25}>25 productos</option>
                  <option value={50}>50 productos</option>
                  <option value={0}>Todos los pendientes</option>
                </select>
              </div>
            </div>

            {progress.total > 0 && (
              <div className='space-y-2 pt-1'>
                <div className='flex items-center justify-between text-xs'>
                  <span className='font-semibold text-foreground truncate max-w-[70%]'>
                    {isRunning ? `Procesando: ${progress.currentName}` : 'Proceso finalizado'}
                  </span>
                  <span className='font-bold text-muted-foreground'>
                    {progress.current} / {progress.total}
                  </span>
                </div>
                <div className='w-full h-2.5 rounded-full bg-muted overflow-hidden'>
                  <div
                    className='h-full bg-gradient-to-r from-[#E63946] to-[#D4A017] transition-all duration-300'
                    style={{
                      width: `${Math.round((progress.current / progress.total) * 100)}%`
                    }}
                  />
                </div>
                <div className='flex items-center justify-between text-[11px] text-muted-foreground'>
                  <span className='text-emerald-600 font-semibold'>✓ Exitosos: {progress.ok}</span>
                  {progress.fail > 0 && (
                    <span className='text-destructive font-semibold'>✕ Con error: {progress.fail}</span>
                  )}
                </div>
              </div>
            )}

            {lastError && (
              <p className='text-[11px] text-destructive bg-destructive/10 border border-destructive/20 rounded-lg p-2.5 break-words'>
                {lastError}
              </p>
            )}

            <div className='flex items-center justify-end gap-2 pt-2'>
              {isRunning ? (
                <Button
                  type='button'
                  variant='destructive'
                  size='sm'
                  onClick={() => {
                    abortRef.current = true;
                  }}
                  className='cursor-pointer text-xs'
                >
                  Detener lote
                </Button>
              ) : (
                <>
                  <Button
                    type='button'
                    variant='outline'
                    size='sm'
                    onClick={() => setIsOpen(false)}
                    className='cursor-pointer text-xs'
                  >
                    Cerrar
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    onClick={handleStartBatch}
                    className='bg-gradient-to-r from-[#E63946] to-[#D4A017] text-white font-bold cursor-pointer text-xs'
                  >
                    <Icons.sparkles className='w-3.5 h-3.5 mr-1.5' />
                    Iniciar generación masiva
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
