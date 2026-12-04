import { currentUser } from '@clerk/nextjs/server';

export type ActivitySection =
  | 'access_auth'
  | 'manual_note'
  | 'scraping_stock'
  | 'products_prices'
  | 'images_banners'
  | 'store_config';

export interface ActivityLogInput {
  section: ActivitySection;
  action: string;
  title: string;
  actor?: string;
  details?: Record<string, any>;
}

const rawSupabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  process.env.SUPABASE_PUBLIC_URL ||
  (process.env.SUPABASE_HOST
    ? `https://${process.env.SUPABASE_HOST}`
    : 'https://jg-store-bd.press-cloud.com');

const SUPABASE_URL = rawSupabaseUrl.replace(/^http:\/\//i, 'https://');

const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpYXQiOjE3ODkwNTU2NzQsImV4cCI6MTg5MzQ1NjAwMCwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlzcyI6InN1cGFiYXNlIn0.P5JT7GeyL83BMSwCLkSCqIY9TIo2VGxv86tlYwXXZ2A';

/**
 * Obtiene el nombre y correo del usuario autenticado en Clerk si no se indicó un actor específico.
 */
async function resolveActorName(explicitActor?: string): Promise<string> {
  if (explicitActor && explicitActor.trim() && explicitActor !== 'Panel Admin') {
    return explicitActor.trim();
  }

  try {
    const user = await currentUser();
    if (user) {
      const email = user.primaryEmailAddress?.emailAddress || '';
      const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
      if (fullName && email) return `${fullName} (${email})`;
      if (fullName) return fullName;
      if (email) return email;
      return user.id;
    }
  } catch {
    // Si se ejecuta fuera de un contexto de request con sesión Clerk, usar fallback
  }

  return explicitActor || 'Panel Admin';
}

/**
 * Registra un evento de auditoría en public.activity_logs sin interrumpir la operación principal si falla.
 */
export async function logActivity(entry: ActivityLogInput): Promise<void> {
  try {
    const resolvedActor = await resolveActorName(entry.actor);
    await fetch(`${SUPABASE_URL}/rest/v1/activity_logs`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        section: entry.section,
        action: entry.action,
        title: entry.title,
        actor: resolvedActor,
        details: entry.details || {}
      })
    });
  } catch (err) {
    console.warn('[ActivityLogger] No se pudo guardar registro:', err);
  }
}
