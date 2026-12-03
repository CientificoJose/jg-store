import { NextRequest, NextResponse } from 'next/server';
import { updateStoreProductsStock } from '@/lib/store-service';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const { ids, codigos, stock, selectAll, filters } = body;
    const targetIds = ids || codigos;

    if (stock === undefined || stock === null || isNaN(Number(stock))) {
      return NextResponse.json(
        { error: 'Se requiere un valor numérico válido para el stock' },
        { status: 400 }
      );
    }

    if (!selectAll && (!targetIds || !Array.isArray(targetIds) || targetIds.length === 0)) {
      return NextResponse.json(
        { error: 'Se requiere una lista de IDs de productos o el modo selectAll' },
        { status: 400 }
      );
    }

    const safeStock = Math.max(0, Math.round(Number(stock)));

    const result = await updateStoreProductsStock({
      ids: targetIds,
      stock: safeStock,
      selectAll: Boolean(selectAll),
      filters
    });

    const { logActivity } = await import('@/lib/activity-logger');
    await logActivity({
      section: 'products_prices',
      action: 'stock_updated_manual',
      title: `Stock actualizado manualmente a ${safeStock} unid. en ${result.count} producto(s)`,
      details: { stock: safeStock, updated_count: result.count, selectAll: Boolean(selectAll), ids: targetIds?.slice(0, 20) }
    });

    return NextResponse.json({
      success: true,
      updated_count: result.count,
      message: `Stock actualizado a ${safeStock} en ${result.count} productos`
    });
  } catch (error: any) {
    console.error('Error en /api/products/stock:', error);
    return NextResponse.json(
      { error: error?.message || 'Error interno al actualizar stock' },
      { status: 500 }
    );
  }
}
