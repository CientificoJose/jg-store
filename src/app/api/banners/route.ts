import { NextRequest, NextResponse } from 'next/server';
import { BannerDbRow, CarouselSlide, mapDbRowToSlide, mapSlideToDbRow } from '@/types/banner';
import { FALLBACK_SLIDES } from '@/constants/banners';

export const dynamic = 'force-dynamic';

const rawUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  (process.env.SUPABASE_HOST ? `https://${process.env.SUPABASE_HOST}` : 'https://jg-store-bd.press-cloud.com');
const SUPABASE_URL = rawUrl.startsWith('http://') && rawUrl.includes('press-cloud.com')
  ? rawUrl.replace('http://', 'https://')
  : rawUrl;

const SUPABASE_KEY =
  process.env.SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpYXQiOjE3ODkwNTU2NzQsImV4cCI6MTg5MzQ1NjAwMCwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlzcyI6InN1cGFiYXNlIn0.P5JT7GeyL83BMSwCLkSCqIY9TIo2VGxv86tlYwXXZ2A';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const includeAll = searchParams.get('all') === 'true';

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/banners?order=display_order.asc`, {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`
      },
      cache: 'no-store'
    });

    if (!res.ok) {
      console.warn('Supabase banners query failed, using fallback slides:', res.status);
      return NextResponse.json(
        includeAll ? FALLBACK_SLIDES : FALLBACK_SLIDES.filter((s) => s.isActive !== false)
      );
    }

    const rows: BannerDbRow[] = await res.json();
    if (!rows || rows.length === 0) {
      return NextResponse.json(
        includeAll ? FALLBACK_SLIDES : FALLBACK_SLIDES.filter((s) => s.isActive !== false)
      );
    }

    const slides = rows.map(mapDbRowToSlide);
    const result = includeAll ? slides : slides.filter((s) => s.isActive);
    return NextResponse.json(result);
  } catch (error) {
    console.error('Error fetching banners:', error);
    return NextResponse.json(
      includeAll ? FALLBACK_SLIDES : FALLBACK_SLIDES.filter((s) => s.isActive !== false)
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    // Caso 1: Restablecer valores predeterminados
    if (body.action === 'reset') {
      // Eliminar actuales y volver a insertar semillas
      await fetch(`${SUPABASE_URL}/rest/v1/banners`, {
        method: 'DELETE',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`
        }
      });

      const seedRows = FALLBACK_SLIDES.map(mapSlideToDbRow);
      await fetch(`${SUPABASE_URL}/rest/v1/banners`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates'
        },
        body: JSON.stringify(seedRows)
      });

      return NextResponse.json({ success: true, message: 'Banners restablecidos a valores por defecto' });
    }

    // Caso 2: Reordenar múltiples slides
    if (Array.isArray(body)) {
      const dbRows = body.map((slide, index) => {
        const item = mapSlideToDbRow({
          ...slide,
          displayOrder: index + 1
        });
        return item;
      });

      const res = await fetch(`${SUPABASE_URL}/rest/v1/banners`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates'
        },
        body: JSON.stringify(dbRows)
      });

      if (!res.ok) {
        throw new Error(`Failed to reorder banners: ${await res.text()}`);
      }

      return NextResponse.json({ success: true, count: dbRows.length });
    }

    // Caso 3: Guardar o actualizar un slide individual
    const rawSlide = body as CarouselSlide;
    const titleRequired =
      !rawSlide.hideOverlay && (rawSlide.overlayConfig?.showTitle ?? true);
    if (!rawSlide.image || (titleRequired && !rawSlide.title?.trim())) {
      return NextResponse.json(
        { error: titleRequired ? 'El título y la imagen del banner son obligatorios.' : 'La imagen del banner es obligatoria.' },
        { status: 400 }
      );
    }

    const slideToSave: CarouselSlide = {
      ...rawSlide,
      id: rawSlide.id || `slide-${Date.now()}`,
      title: rawSlide.title?.trim() || 'Banner Promocional',
      isActive: rawSlide.isActive !== false,
      displayOrder: Number(rawSlide.displayOrder) || 1,
      hideOverlay: rawSlide.hideOverlay === true,
      overlayConfig: rawSlide.overlayConfig || null,
      imageFit: rawSlide.imageFit === 'contain' ? 'contain' : 'cover',
      imageScale: typeof rawSlide.imageScale === 'number' ? rawSlide.imageScale : 100,
      imagePosX: typeof rawSlide.imagePosX === 'number' ? rawSlide.imagePosX : 50,
      imagePosY: typeof rawSlide.imagePosY === 'number' ? rawSlide.imagePosY : 50,
      features: Array.isArray(rawSlide.features)
        ? rawSlide.features.filter(Boolean)
        : []
    };

    const dbRow = mapSlideToDbRow(slideToSave);

    const res = await fetch(`${SUPABASE_URL}/rest/v1/banners`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation'
      },
      body: JSON.stringify(dbRow)
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('Error saving banner to Supabase:', errText);
      return NextResponse.json(
        { error: 'Error al persistir el banner en la base de datos' },
        { status: 500 }
      );
    }

    const { logActivity } = await import('@/lib/activity-logger');
    await logActivity({
      section: 'images_banners',
      action: 'banner_saved',
      title: `Banner guardado: "${slideToSave.title}"`,
      details: {
        id: slideToSave.id,
        title: slideToSave.title,
        isActive: slideToSave.isActive,
        image: slideToSave.image
      }
    });

    return NextResponse.json({
      success: true,
      banner: slideToSave,
      message: `Banner "${slideToSave.title}" guardado exitosamente.`
    });
  } catch (error: any) {
    console.error('Error in POST /api/banners:', error);
    return NextResponse.json(
      { error: error?.message || 'Error inesperado al procesar el banner' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');

  if (!id) {
    return NextResponse.json({ error: 'ID de banner no proporcionado' }, { status: 400 });
  }

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/banners?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`
      }
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('Error deleting banner in Supabase:', errText);
      return NextResponse.json(
        { error: 'No se pudo eliminar el banner de la base de datos' },
        { status: 500 }
      );
    }

    const { logActivity } = await import('@/lib/activity-logger');
    await logActivity({
      section: 'images_banners',
      action: 'banner_deleted',
      title: `Banner eliminado (ID: ${id})`,
      details: { id }
    });

    return NextResponse.json({ success: true, id, message: 'Banner eliminado exitosamente' });
  } catch (error: any) {
    console.error('Error deleting banner:', error);
    return NextResponse.json(
      { error: error?.message || 'Error inesperado al eliminar el banner' },
      { status: 500 }
    );
  }
}
