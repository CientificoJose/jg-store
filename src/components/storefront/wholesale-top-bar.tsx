'use client';

import React from 'react';
import Link from 'next/link';
import { Icons } from '@/components/icons';
import { useWholesaleAccess } from '@/hooks/use-wholesale-access';

/**
 * Apartado superior en la pantalla principal (/) que aparece únicamente
 * cuando el usuario conectado es un cliente mayorista habilitado (o en vista previa local).
 */
export function WholesaleTopBar() {
  const {
    isLoaded,
    hasWholesaleAccess,
    isLocalPreview,
    isApprovedWholesale,
    userName,
    disableLocalPreview
  } = useWholesaleAccess();

  if (!isLoaded || !hasWholesaleAccess) {
    return null;
  }

  return (
    <div className="w-full bg-gradient-to-r from-[#111216] via-[#1B1812] to-[#111216] border-b border-[#D4A017]/40 text-white font-gotham">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#D4A017] text-[#111216] text-[11px] font-black uppercase tracking-wider shrink-0 shadow-sm shadow-[#D4A017]/30">
            <Icons.pro className="w-3.5 h-3.5" />
            Mayorista VIP
          </span>
          <p className="text-xs sm:text-sm text-zinc-200 truncate">
            {userName ? (
              <>
                Hola <span className="font-bold text-[#F5C542]">{userName}</span>, tenés acceso a{' '}
              </>
            ) : (
              <>Tenés acceso habilitado a </>
            )}
            <span className="font-semibold text-white">
              tarifas por bulto y tabla de pedido rápido
            </span>
            {isLocalPreview && !isApprovedWholesale && (
              <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30 font-semibold">
                Prueba local
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isLocalPreview && !isApprovedWholesale && (
            <button
              type="button"
              onClick={disableLocalPreview}
              className="text-[11px] text-zinc-400 hover:text-white underline underline-offset-2 cursor-pointer px-1.5 py-1"
              title="Salir de la vista previa mayorista"
            >
              Ocultar prueba
            </button>
          )}
          <Link
            href="/mayorista"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#D4A017] to-[#E5B83B] hover:from-[#E5B83B] hover:to-[#F0C954] text-[#111216] text-xs font-black tracking-wide shadow-md shadow-[#D4A017]/25 transition-all"
          >
            <span>Ir al Portal Mayorista</span>
            <Icons.arrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
