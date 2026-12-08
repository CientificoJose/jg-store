import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@clerk/nextjs/server';
import { logActivity } from '@/lib/activity-logger';

export const dynamic = 'force-dynamic';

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

export async function GET(request: NextRequest) {
  try {
    let clerkUserId: string | null = null;
    try {
      const user = await currentUser();
      if (user) clerkUserId = user.id;
    } catch {}

    if (!clerkUserId) {
      const { searchParams } = new URL(request.url);
      clerkUserId = searchParams.get('clerk_user_id');
    }

    if (!clerkUserId) {
      return NextResponse.json({ profile: null, authenticated: false }, { status: 401 });
    }

    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/customer_profiles?clerk_user_id=eq.${encodeURIComponent(clerkUserId)}&select=*`,
      {
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`
        },
        cache: 'no-store'
      }
    );

    if (!res.ok) {
      return NextResponse.json({ profile: null, authenticated: true });
    }

    const rows = await res.json();
    return NextResponse.json({
      authenticated: true,
      profile: Array.isArray(rows) && rows.length > 0 ? rows[0] : null
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Error consultando perfil' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    let user: Awaited<ReturnType<typeof currentUser>> = null;
    try {
      user = await currentUser();
    } catch {}

    const clerkUserId = user?.id || String(body.clerk_user_id || '').trim();
    if (!clerkUserId) {
      return NextResponse.json({ error: 'Debes iniciar sesión' }, { status: 401 });
    }

    const username = String(body.username || '').trim();
    const document_number = String(body.document_number || '').trim();
    const locality = String(body.locality || '').trim();
    const email =
      String(body.email || '').trim() ||
      user?.primaryEmailAddress?.emailAddress ||
      '';
    const full_name =
      String(body.full_name || '').trim() ||
      [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() ||
      username;

    if (!username || !document_number || !locality || !email) {
      return NextResponse.json(
        { error: 'Completa nombre de usuario, documento, localidad y correo.' },
        { status: 400 }
      );
    }

    const payload = {
      clerk_user_id: clerkUserId,
      email,
      username,
      document_number,
      locality,
      full_name,
      updated_at: new Date().toISOString()
    };

    const res = await fetch(`${SUPABASE_URL}/rest/v1/customer_profiles?on_conflict=clerk_user_id`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation'
      },
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json({ error: errText }, { status: 500 });
    }

    const saved = await res.json();
    const profile = Array.isArray(saved) ? saved[0] : payload;

    await logActivity({
      section: 'access_auth',
      action: 'customer_profile_saved',
      title: `Cliente completó sus datos: ${username} (${email})`,
      actor: `${full_name} (${email})`,
      details: {
        email,
        username,
        document_number,
        locality
      }
    });

    return NextResponse.json({
      success: true,
      profile
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Error guardando perfil' }, { status: 500 });
  }
}
