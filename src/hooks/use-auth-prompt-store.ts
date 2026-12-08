'use client';

import { create } from 'zustand';

interface AuthPromptState {
  isOpen: boolean;
  title: string;
  description: string;
  openAuthPrompt: (options?: { title?: string; description?: string }) => void;
  closeAuthPrompt: () => void;
}

const DEFAULT_TITLE = 'Inicia sesión para comprar o cotizar';
const DEFAULT_DESCRIPTION =
  'Para realizar compras o solicitar cotizaciones por WhatsApp necesitas iniciar sesión con tu cuenta.';

export const useAuthPromptStore = create<AuthPromptState>((set) => ({
  isOpen: false,
  title: DEFAULT_TITLE,
  description: DEFAULT_DESCRIPTION,
  openAuthPrompt: (options) =>
    set({
      isOpen: true,
      title: options?.title || DEFAULT_TITLE,
      description: options?.description || DEFAULT_DESCRIPTION
    }),
  closeAuthPrompt: () => set({ isOpen: false })
}));
