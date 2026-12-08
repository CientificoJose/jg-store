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

    fetch('/api/customer-profile', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const p: CustomerProfile | null = data?.profile || null;
        if (p) {
          setUsername(p.username || defaultUsername);
          setDocumentNumber(p.document_number || '');
          setLocality(p.locality || '');
          setEmail(p.email || userEmail);
          if (forceOpen) setIsOpen(true);
        } else {
          setUsername(defaultUsername);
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
    if (!username.trim() || !documentNumber.trim() || !locality.trim() || !email.trim()) {
      toast.error('Por favor completa todos los campos obligatorios.');
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch('/api/customer-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          document_number: documentNumber.trim(),
          locality: locality.trim(),
          email: email.trim()
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo guardar tu perfil');

      toast.success('¡Tus datos quedaron guardados!');
      setIsOpen(false);
      if (onClose) onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Error al guardar datos');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm font-gotham">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bebas tracking-wide text-foreground">
              Completa tus Datos de Cliente
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Necesitamos estos datos para habilitar tu cuenta, envíos y facturación.
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onClose();
              }}
              className="text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <Icons.close className="w-4 h-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-foreground">Nombre de usuario *</label>
            <Input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Ej: juanperez"
              className="text-xs"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-foreground">Documento (DNI / CUIT) *</label>
            <Input
              value={documentNumber}
              onChange={(e) => setDocumentNumber(e.target.value)}
              placeholder="Ej: 35123456"
              className="text-xs"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-foreground">Localidad / Ciudad *</label>
            <Input
              value={locality}
              onChange={(e) => setLocality(e.target.value)}
              placeholder="Ej: Córdoba Capital / CABA / Rosario"
              className="text-xs"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-foreground">Correo electrónico *</label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tu@correo.com"
              className="text-xs"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <Button
              type="submit"
              disabled={isSaving}
              className="w-full bg-[#E63946] hover:bg-[#d62839] text-white cursor-pointer"
            >
              {isSaving ? 'Guardando...' : 'Guardar y Continuar'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
