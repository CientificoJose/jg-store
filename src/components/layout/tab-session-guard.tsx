'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useClerk, useUser } from '@clerk/nextjs';

const TAB_SESSION_KEY = 'jg_tab_session_active';

/**
 * Ensures Clerk sessions only persist for the lifetime of the current browser tab.
 * When the user closes the tab/browser and returns later, sessionStorage is empty,
 * so any leftover persistent Clerk session is signed out automatically.
 */
export function TabSessionGuard() {
  const pathname = usePathname();
  const { isLoaded, isSignedIn } = useUser();
  const { signOut } = useClerk();
  const isSigningOutRef = useRef(false);

  const isAuthRoute =
    pathname?.startsWith('/sign-in') ||
    pathname?.startsWith('/sign-up') ||
    pathname?.startsWith('/admin') ||
    pathname?.startsWith('/auth');

  // Mark this tab as having an active auth flow whenever visiting an auth route
  useEffect(() => {
    if (!isAuthRoute) return;
    try {
      sessionStorage.setItem(TAB_SESSION_KEY, '1');
    } catch {
      // Ignore storage access errors in restricted contexts
    }
  }, [isAuthRoute]);

  // If Clerk reports an active session in a fresh tab (no sessionStorage flag), sign out
  useEffect(() => {
    if (!isLoaded || !isSignedIn || isAuthRoute || isSigningOutRef.current) return;

    let hasTabSession = false;
    try {
      hasTabSession = sessionStorage.getItem(TAB_SESSION_KEY) === '1';
    } catch {
      hasTabSession = true;
    }

    if (hasTabSession) return;

    isSigningOutRef.current = true;

    if (typeof document !== 'undefined') {
      document.cookie = 'jg_admin_verified=; path=/; max-age=0; SameSite=Lax';
      document.cookie = 'jg_admin_session=; path=/; max-age=0; SameSite=Lax';
    }

    signOut()
      .catch(() => {})
      .finally(() => {
        if (pathname?.startsWith('/dashboard') && typeof window !== 'undefined') {
          window.location.replace('/admin');
        } else {
          isSigningOutRef.current = false;
        }
      });
  }, [isLoaded, isSignedIn, isAuthRoute, pathname, signOut]);

  return null;
}
