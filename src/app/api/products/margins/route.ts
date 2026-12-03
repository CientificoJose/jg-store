import { NextRequest } from 'next/server';
import { updateStoreProductMarginsMassive } from '@/lib/store-service';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const { scope = 'all', category, ids, codigos, retail_margin, wholesale_margin } = body;
    const targetIds = ids || codigos;

    const retailMarginNum = retail_margin !== undefined ? Number(retail_margin) : undefined;
    const wholesaleMarginNum =
      wholesale_margin !== undefined ? Number(wholesale_margin) : undefined;

    if (retailMarginNum === undefined && wholesaleMarginNum === undefined) {
      return Response.json(
        { error: 'Debes especificar al menos un margen a actualizar (detal o mayorista)' },
        { status: 400 }
      );
    }

    if (targetIds && Array.isArray(targetIds) && targetIds.length > 0) {
      const { updateStoreProductsMargins } = await import('@/lib/store-service');
      const result = await updateStoreProductsMargins(
        targetIds,
        retailMarginNum,
        wholesaleMarginNum
      );
      return Response.json(result);
    }

    const result = await updateStoreProductMarginsMassive({
      scope,
      category,
      retailMargin: retailMarginNum,
      wholesaleMargin: wholesaleMarginNum
    });

    const { logActivity } = await import('@/lib/activity-logger');
    await logActivity({
      section: 'products_prices',
      action: 'margins_updated',
      title: `Márgenes actualizados (${scope}${category ? `: ${category}` : ''}): Detal ${retailMarginNum}% / Mayor ${wholesaleMarginNum}%`,
      details: { scope, category, retailMarginNum, wholesaleMarginNum }
    });

    return Response.json(result);
  } catch (error: any) {
    console.error('Error en /api/products/margins:', error);
    return Response.json(
      { error: error?.message || 'Error interno al actualizar márgenes' },
      { status: 500 }
    );
  }
}
