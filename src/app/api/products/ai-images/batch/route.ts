import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { fetchStoreProductsWithMeta } from '@/lib/store-service';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const isAdminCookie = request.cookies.get('jg_admin_verified')?.value === 'true';
    const { userId } = await auth();
    if (!userId && !isAdminCookie) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const sp = request.nextUrl.searchParams;
    const category = sp.get('category') || undefined;
    const subcategory = sp.get('subcategory') || undefined;
    const sub_subcategory = sp.get('sub_subcategory') || undefined;
    const search = sp.get('search') || undefined;
    const onlyMissing = sp.get('onlyMissing') !== 'false';

    const { products } = await fetchStoreProductsWithMeta({
      category,
      subcategory,
      sub_subcategory,
      search
    });

    const eligible = products
      .filter((p) => {
        if (!p.image_url || !p.image_url.trim()) return false;
        if (!onlyMissing) return true;
        const uniqueImages = new Set(
          [p.image_url, ...(Array.isArray(p.images) ? p.images : [])].filter(Boolean)
        );
        return uniqueImages.size < 4;
      })
      .map((p) => ({
        id: p.id,
        name: p.name,
        image_url: p.image_url
      }));

    return NextResponse.json({
      success: true,
      totalMatched: products.length,
      totalEligible: eligible.length,
      items: eligible
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error listando productos para lote IA';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
