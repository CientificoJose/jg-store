'use client';

import { useEffect } from 'react';
import { useUser } from '@clerk/nextjs';

export function SessionActivityTracker() {
  const { isLoaded, isSignedIn, user } = useUser();

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !user) return;

    const storageKey = `jg_bitacora_session_${user.id}`;
    try {
      if (sessionStorage.getItem(storageKey)) return;
      sessionStorage.setItem(storageKey, new Date().toISOString());
    } catch {
      return;
    }

    const email = user.primaryEmailAddress?.emailAddress || '';
    const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
    const actor = fullName && email ? `${fullName} (${email})` : fullName || email || user.id;

    fetch('/api/activity-logs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        section: 'access_auth',
        action: 'dashboard_login',
        title: `Inicio de sesión en el panel administrativo`,
        actor,
        details: {
          user_id: user.id,
          email,
          ruta_inicial: window.location.pathname
        }
      })
    }).catch(() => {});
  }, [isLoaded, isSignedIn, user]);

  return null;
}
