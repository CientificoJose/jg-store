import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import {
  DEFAULT_ANGLE_ORDER,
  generateProductAngleWithGemini,
  type ProductAngleKey
} from '@/lib/ai-product-images';
import { fetchProductById, updateStoreProduct } from '@/lib/store-service';
import { logActivity } from '@/lib/activity-logger';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const VALID_ANGLES = new Set<ProductAngleKey>(['rear', 'closeup', 'three_quarter']);

export async function POST(request: NextRequest) {
  try {
    const isAdminCookie = request.cookies.get('jg_admin_verified')?.value === 'true';
    const { userId } = await auth();
    if (!userId && !isAdminCookie) {
      return NextResponse.json(
        { error: 'No autorizado. Inicia sesión como administrador.' },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const productId = String(body.productId || 'draft').trim();
    const productName = String(body.productName || '').trim() || undefined;
    const referenceImageUrl = String(body.referenceImageUrl || '').trim();
    const extraReferenceImages = Array.isArray(body.extraReferenceImages)
      ? body.extraReferenceImages.map((u: unknown) => String(u || '').trim()).filter(Boolean)
      : [];
    const customInstruction = String(body.customInstruction || '').trim() || undefined;
    const autoSave = body.autoSave !== false;

    const requestedAngles: ProductAngleKey[] = Array.isArray(body.angles)
      ? body.angles.filter((a: unknown): a is ProductAngleKey =>
          VALID_ANGLES.has(a as ProductAngleKey)
        )
      : DEFAULT_ANGLE_ORDER;

    if (requestedAngles.length === 0) {
      return NextResponse.json(
        { error: 'Debes indicar al menos un ángulo válido (rear, closeup, three_quarter).' },
        { status: 400 }
      );
    }

    const referenceSources = [referenceImageUrl, ...extraReferenceImages].filter(Boolean);
    if (referenceSources.length === 0) {
      return NextResponse.json(
        { error: 'El producto necesita una imagen principal de referencia.' },
        { status: 400 }
      );
    }

    const settled = await Promise.allSettled(
      requestedAngles.map((angle) =>
        generateProductAngleWithGemini({
          productId,
          productName,
          angle,
          referenceSources,
          customInstruction
        })
      )
    );

    const generated: Array<{ angle: ProductAngleKey; url: string; label: string }> = [];
    const errors: string[] = [];

    settled.forEach((result, idx) => {
      if (result.status === 'fulfilled') {
        generated.push(result.value);
      } else {
        errors.push(`${requestedAngles[idx]}: ${result.reason?.message || 'Error al generar'}`);
      }
    });

    if (generated.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: errors[0] || 'No se pudo generar ninguna imagen con Gemini.',
          errors
        },
        { status: 500 }
      );
    }

    let updatedGallery: string[] | undefined;

    if (autoSave && productId && productId !== 'draft') {
      const existing = await fetchProductById(productId);
      const baseMain = existing?.image_url || referenceImageUrl;
      const currentGallery = Array.isArray(existing?.images) ? existing.images : [];
      const merged = [baseMain, ...currentGallery, ...generated.map((g) => g.url)].filter(
        Boolean
      );
      updatedGallery = Array.from(new Set(merged));

      await updateStoreProduct(productId, {
        images: updatedGallery
      });

      await logActivity({
        section: 'products_prices',
        action: 'product_ai_images_generated',
        title: `Imágenes IA generadas (${generated.length}) para ${existing?.name || productName || productId}`,
        details: {
          product_id: productId,
          angles: generated.map((g) => g.angle),
          urls: generated.map((g) => g.url)
        }
      });
    }

    return NextResponse.json({
      success: true,
      generated,
      errors: errors.length > 0 ? errors : undefined,
      images: updatedGallery
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error generando imágenes con IA';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
