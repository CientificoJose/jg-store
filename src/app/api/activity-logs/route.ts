import { NextRequest, NextResponse } from 'next/server';
import { logActivity, ActivitySection } from '@/lib/activity-logger';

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
    const { searchParams } = new URL(request.url);
    const section = searchParams.get('section');
    const search = searchParams.get('search')?.trim().toLowerCase() || '';
    const limit = Math.min(200, Math.max(10, Number(searchParams.get('limit') || 100)));

    let url = `${SUPABASE_URL}/rest/v1/activity_logs?select=*&order=created_at.desc&limit=${limit}`;
    if (section && section !== 'all') {
      url += `&section=eq.${encodeURIComponent(section)}`;
    }

    const res = await fetch(url, {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`
      },
      cache: 'no-store'
    });

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json({ error: errText, logs: [] }, { status: res.status });
    }

    let logs = await res.json();
    if (search && Array.isArray(logs)) {
      logs = logs.filter((l: any) => {
        const hay = `${l.title || ''} ${l.action || ''} ${l.actor || ''} ${JSON.stringify(l.details || {})}`.toLowerCase();
        return hay.includes(search);
      });
    }

    return NextResponse.json({ logs: Array.isArray(logs) ? logs : [] });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Error consultando historial', logs: [] }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (!body.section || !body.action || !body.title) {
      return NextResponse.json({ error: 'section, action y title son requeridos' }, { status: 400 });
    }
    await logActivity({
      section: body.section as ActivitySection,
      action: body.action,
      title: body.title,
      actor: body.actor,
      details: body.details
    });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Error guardando registro' }, { status: 500 });
  }
}
