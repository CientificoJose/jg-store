import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { uploadBufferToSupabaseStorage } from '@/lib/supabase-storage';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const isAdminCookie = request.cookies.get('jg_admin_verified')?.value === 'true';
    const { userId } = await auth();
    if (!userId && !isAdminCookie) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const productId = String(formData.get('productId') || 'product').replace(/[^a-zA-Z0-9_-]/g, '_');

    if (!file) {
      return NextResponse.json({ error: 'No se recibió ningún archivo' }, { status: 400 });
    }

    if (!file.type.startsWith('image/')) {
      return NextResponse.json({ error: 'El archivo debe ser una imagen válida' }, { status: 400 });
    }

    if (file.size > 8 * 1024 * 1024) {
      return NextResponse.json({ error: 'La imagen no debe superar los 8MB' }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const fileName = `manual-${productId}-${Date.now()}.${ext}`;
    const publicUrl = await uploadBufferToSupabaseStorage(arrayBuffer, fileName, file.type);

    if (!publicUrl) {
      return NextResponse.json(
        { error: 'Error al subir la imagen a Supabase Storage' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, url: publicUrl });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error inesperado al subir imagen';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
