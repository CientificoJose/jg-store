'use client';

import React from 'react';
import Link from 'next/link';
import { useAuthPromptStore } from '@/hooks/use-auth-prompt-store';

/**
 * Global modal shown whenever an unauthenticated visitor attempts to buy
 * or request a WhatsApp quote from any storefront entry point.
 */
export function AuthRequiredModal() {
  const { isOpen, title, description, closeAuthPrompt } = useAuthPromptStore();

  if (!isOpen) return null;

  return (
    <div
      role='dialog'
      aria-modal='true'
      className='fixed inset-0 z-[70] flex items-center justify-center p-4 font-gotham animate-in fade-in duration-150'
    >
      <button
        type='button'
        aria-label='Cerrar aviso'
        onClick={closeAuthPrompt}
        className='fixed inset-0 bg-black/70 backdrop-blur-sm cursor-default'
      />
      <div className='relative z-10 w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-2xl space-y-4 text-center'>
        <div className='mx-auto w-12 h-12 rounded-2xl bg-[#E63946]/15 border border-[#E63946]/30 text-[#E63946] flex items-center justify-center'>
          <span className='text-xl font-bold'>🔒</span>
        </div>
        <h3 className='text-2xl font-bebas tracking-wide text-foreground'>{title}</h3>
        <p className='text-xs sm:text-sm text-muted-foreground leading-relaxed'>
          {description}
        </p>
        <div className='pt-2 flex flex-col sm:flex-row items-center justify-center gap-2.5'>
          <Link
            href='/sign-in'
            onClick={closeAuthPrompt}
            className='w-full sm:w-auto px-6 py-2.5 rounded-xl bg-[#E63946] hover:bg-[#d62839] text-white font-semibold text-xs sm:text-sm shadow-md shadow-[#E63946]/25 transition-all'
          >
            Iniciar sesión
          </Link>
          <button
            type='button'
            onClick={closeAuthPrompt}
            className='w-full sm:w-auto px-5 py-2.5 rounded-xl border border-border bg-background hover:bg-muted text-foreground font-semibold text-xs sm:text-sm transition-all cursor-pointer'
          >
            Seguir viendo
          </button>
        </div>
      </div>
    </div>
  );
}
