'use client';

import React, { useState, useEffect } from 'react';
import { useUser } from '@clerk/nextjs';
import { Icons } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';

interface CustomerProfile {
  clerk_user_id: string;
  email: string;
  username: string;
  document_number: string;
  locality: string;
  full_name?: string;
}

interface CustomerProfileModalProps {
  forceOpen?: boolean;
  onClose?: () => void;
}

export function CustomerProfileModal({ forceOpen = false, onClose }: CustomerProfileModalProps) {
  const { isLoaded, isSignedIn, user } = useUser();
  const [isOpen, setIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [username, setUsername] = useState('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [locality, setLocality] = useState('');
  const [email, setEmail] = useState('');

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !user) {
      setIsOpen(false);
      return;
    }

    const userEmail = user.primaryEmailAddress?.emailAddress || '';
    const defaultUsername =
      user.username ||
      [user.firstName, user.lastName].filter(Boolean).join('').toLowerCase().replace(/\s+/g, '') ||
      userEmail.split('@')[0] ||
      '';

    setEmail(userEmail);

    fetch(`/api/customer-profile?clerk_user_id=${encodeURIComponent(user.id)}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const p: CustomerProfile | null = data?.profile || null;
        if (p && p.username?.trim() && p.document_number?.trim() && p.locality?.trim()) {
          setUsername(p.username || defaultUsername);
          setDocumentNumber(p.document_number || '');
          setLocality(p.locality || '');
          setEmail(p.email || userEmail);
          if (forceOpen) setIsOpen(true);
        } else {
          setUsername(p?.username || defaultUsername);
          setDocumentNumber(p?.document_number || '');
          setLocality(p?.locality || '');
          setIsOpen(true);
        }
      })
      .catch(() => {});
  }, [isLoaded, isSignedIn, user, forceOpen]);

  useEffect(() => {
    if (forceOpen && isSignedIn) {
      setIsOpen(true);
    }
  }, [forceOpen, isSignedIn]);

  if (!isOpen || !isSignedIn) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDoc = documentNumber.trim();
    if (!username.trim() || !cleanDoc || !locality.trim() || !email.trim()) {
      toast.error('Por favor completa todos los campos obligatorios.');
      return;
    }
    if (cleanDoc.replace(/\D/g, '').length < 6) {
      toast.error('Ingresa un número de documento (DNI / CUIT) válido.');
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch('/api/customer-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clerk_user_id: user?.id,
          full_name: [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim(),
          username: username.trim(),
          document_number: cleanDoc,
          locality: locality.trim(),
          email: email.trim()
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo guardar tu perfil');

      toast.success('¡Cuenta verificada! Ya tienes acceso completo al catálogo.');
      setIsOpen(false);
      if (onClose) onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Error al guardar datos');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md font-gotham animate-in fade-in duration-200">
      <div className="w-full max-w-lg rounded-3xl border border-border/80 bg-card shadow-2xl overflow-hidden">
        {/* Barra superior de acento */}
        <div className="h-1.5 w-full bg-gradient-to-r from-[#E63946] via-[#FF85A2] to-[#D4A017]" />

        <div className="p-6 sm:p-7 space-y-5">
          {/* Cabecera con icono de seguridad */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-[#E63946]/15 border border-[#E63946]/30 text-[#E63946] flex items-center justify-center shrink-0">
                <Icons.shieldCheck className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-xl sm:text-2xl font-bebas tracking-wide text-foreground">
                    Verificación de Cuenta de Cliente
                  </h2>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 text-[10px] font-bold uppercase tracking-wider">
                    Sesión Segura
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                  Completa tus datos una única vez para habilitar el catálogo completo, cotizaciones y envíos.
                </p>
              </div>
            </div>

            {onClose && (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onClose();
                }}
                className="text-muted-foreground hover:text-foreground cursor-pointer p-1"
              >
                <Icons.close className="w-4 h-4" />
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Bloque 1: Correo verificado de Clerk */}
            <div className="p-3.5 rounded-2xl bg-muted/40 border border-border/70 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                  Correo vinculado y verificado
                </span>
                <p className="text-xs sm:text-sm font-semibold text-foreground truncate mt-0.5">
                  {email}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-500 text-[11px] font-bold shrink-0">
                <Icons.check className="w-3 h-3" />
                Verificado
              </span>
            </div>

            {/* Bloque 2: Datos de Identificación y Envío */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Icons.user className="w-3.5 h-3.5 text-[#E63946]" />
                  <span>Nombre de usuario *</span>
                </label>
                <Input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ej: juanperez"
                  className="h-10 text-xs rounded-xl bg-background/60"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Icons.billing className="w-3.5 h-3.5 text-[#D4A017]" />
                  <span>Documento (DNI / CUIT) *</span>
                </label>
                <Input
                  value={documentNumber}
                  onChange={(e) => setDocumentNumber(e.target.value)}
                  placeholder="Ej: 35123456"
                  className="h-10 text-xs rounded-xl bg-background/60 font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <Icons.truck className="w-3.5 h-3.5 text-emerald-500" />
                <span>Localidad / Ciudad *</span>
              </label>
              <Input
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                placeholder="Ej: Córdoba Capital, CABA, Rosario..."
                className="h-10 text-xs rounded-xl bg-background/60"
              />
            </div>

            {/* Pie de seguridad + Botón */}
            <div className="pt-2 space-y-3">
              <Button
                type="submit"
                disabled={isSaving}
                className="w-full h-11 rounded-xl bg-[#E63946] hover:bg-[#d62839] text-white font-bold text-xs sm:text-sm shadow-lg shadow-[#E63946]/25 transition-all cursor-pointer"
              >
                {isSaving ? 'Verificando y guardando...' : 'Confirmar y Acceder al Catálogo'}
              </Button>

              <p className="text-[11px] text-center text-muted-foreground flex items-center justify-center gap-1.5">
                <Icons.shieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Tus datos están protegidos y se usan solo para envíos y facturación.</span>
              </p>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
