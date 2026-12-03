// ============================================================
// Route Handler — Single Product (get + update)
// ============================================================
// See src/app/api/products/route.ts for pattern documentation.
// ============================================================

import {
  getProductById,
  updateProduct,
  deleteProduct
} from '@/features/products/api/service';
import { NextRequest, NextResponse } from 'next/server';
import { logActivity } from '@/lib/activity-logger';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const { id } = await params;
  try {
    const data = await getProductById(id);
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err.message || 'Producto no encontrado' },
      { status: 404 }
    );
  }
}

export async function PUT(request: NextRequest, { params }: Params) {
  const { id } = await params;
  try {
    const body = await request.json();
    const data = await updateProduct(id, body);
    await logActivity({
      section: 'products_prices',
      action: 'product_edited',
      title: `Producto editado: ${body.name || id}`,
      details: {
        product_id: id,
        updated_fields: Object.keys(body || {}),
        retail_price: body.retail_price,
        wholesale_price: body.wholesale_price,
        stock: body.stock
      }
    });
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err.message || 'Error al actualizar producto' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const { id } = await params;
  try {
    const data = await deleteProduct(id);
    await logActivity({
      section: 'products_prices',
      action: 'product_deleted',
      title: `Producto eliminado (ID: ${id})`,
      details: { product_id: id }
    });
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err.message || 'Error al eliminar producto' },
      { status: 500 }
    );
  }
}
