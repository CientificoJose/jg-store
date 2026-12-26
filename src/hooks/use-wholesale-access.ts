'use client';

import { useState, useEffect, useCallback } from 'react';
import { useUser } from '@clerk/nextjs';

const LOCAL_PREVIEW_KEY = 'jg_wholesale_local_preview';

export interface WholesaleAccessState {
  isLoaded: boolean;
  isSignedIn: boolean;
  isApprovedWholesale: boolean;
  isLocalPreview: boolean;
  hasWholesaleAccess: boolean;
  userName: string | null;
  enableLocalPreview: () => void;
  disableLocalPreview: () => void;
}

/**
 * Hook para verificar si el usuario tiene acceso al Portal Privado Mayorista (/mayorista).
 * - En producción/BD: consulta `customer_profiles.is_wholesale` (o metadata pública de Clerk).
 * - Para pruebas locales: permite activar/desactivar una vista previa local en localStorage
 *   o vía `?mayorista_preview=1`.
 */
export function useWholesaleAccess(): WholesaleAccessState {
  const { isLoaded: isAuthLoaded, isSignedIn, user } = useUser();
  const [isApprovedWholesale, setIsApprovedWholesale] = useState(false);
  const [isProfileLoaded, setIsProfileLoaded] = useState(false);
  const [isLocalPreview, setIsLocalPreview] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('mayorista_preview') === '1') {
        window.localStorage.setItem(LOCAL_PREVIEW_KEY, '1');
      }
      setIsLocalPreview(window.localStorage.getItem(LOCAL_PREVIEW_KEY) === '1');
    } catch {
      setIsLocalPreview(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthLoaded) return;

    if (!isSignedIn || !user) {
      setIsApprovedWholesale(false);
      setIsProfileLoaded(true);
      return;
    }

    // Chequeo rápido por metadata de Clerk si existiera
    const metaWholesale =
      user.publicMetadata?.is_wholesale === true ||
      user.publicMetadata?.role === 'wholesale';

    if (metaWholesale) {
      setIsApprovedWholesale(true);
      setIsProfileLoaded(true);
      return;
    }

    let cancelled = false;
    fetch(`/api/customer-profile?clerk_user_id=${encodeURIComponent(user.id)}`, {
      cache: 'no-store'
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const approved = Boolean(data?.profile?.is_wholesale);
        setIsApprovedWholesale(approved);
        setIsProfileLoaded(true);
      })
      .catch(() => {
        if (!cancelled) {
          setIsApprovedWholesale(false);
          setIsProfileLoaded(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthLoaded, isSignedIn, user]);

  const enableLocalPreview = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCAL_PREVIEW_KEY, '1');
    }
    setIsLocalPreview(true);
  }, []);

  const disableLocalPreview = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(LOCAL_PREVIEW_KEY);
    }
    setIsLocalPreview(false);
  }, []);

  const userName =
    user?.firstName ||
    user?.username ||
    user?.primaryEmailAddress?.emailAddress ||
    null;

  return {
    isLoaded: isAuthLoaded && isProfileLoaded,
    isSignedIn: Boolean(isSignedIn),
    isApprovedWholesale,
    isLocalPreview,
    hasWholesaleAccess: isApprovedWholesale || isLocalPreview,
    userName,
    enableLocalPreview,
    disableLocalPreview
  };
}
