import { uploadBufferToSupabaseStorage } from '@/lib/supabase-storage';

export type ProductAngleKey = 'rear' | 'closeup' | 'three_quarter';

export interface ProductAngleDefinition {
  key: ProductAngleKey;
  label: string;
  description: string;
  prompt: string;
}

export const PRODUCT_ANGLES: Record<ProductAngleKey, ProductAngleDefinition> = {
  rear: {
    key: 'rear',
    label: 'Vista Trasera',
    description: 'Parte posterior del producto sobre fondo blanco de estudio',
    prompt:
      'Generate a clean studio e-commerce photograph of the EXACT same product shown in the reference image(s), photographed directly from the REAR / BACK view (180 degrees opposite side). Keep the exact same material, color, stitching, straps/hardware, proportions, and design language. Isolated centered on a pure clean white studio background (#FFFFFF) with soft natural studio shadow, no text, no watermarks, no extra props.'
  },
  closeup: {
    key: 'closeup',
    label: 'De Cerca (Detalle)',
    description: 'Plano macro resaltando material, costuras, textura y acabados',
    prompt:
      'Generate a crisp studio macro CLOSE-UP detail photograph of the EXACT same product shown in the reference image(s). Zoom in tightly on the signature textures, stitching, zippers/hardware, surface finish, or logo badge so customers can inspect build quality. Keep the exact same colors and materials, shallow depth of field, commercial studio lighting, no added text or watermarks.'
  },
  three_quarter: {
    key: 'three_quarter',
    label: 'Ángulo 3/4',
    description: 'Perspectiva comercial 3/4 mostrando volumen y lateral',
    prompt:
      'Generate a clean studio e-commerce photograph of the EXACT same product shown in the reference image(s), photographed from a dynamic 3/4 SIDE-FRONT PERSPECTIVE angle showing depth, side profile, and volume clearly. Keep the exact same shape, colors, logo, and details. Isolated centered on a pure clean white studio background (#FFFFFF) with soft natural shadow, no text, no watermarks.'
  }
};

export const DEFAULT_ANGLE_ORDER: ProductAngleKey[] = ['rear', 'closeup', 'three_quarter'];

interface InlineImagePart {
  mimeType: string;
  base64: string;
}

async function resolveImageToBase64(sourceUrlOrDataUri: string): Promise<InlineImagePart> {
  const trimmed = sourceUrlOrDataUri.trim();
  if (trimmed.startsWith('data:')) {
    const match = trimmed.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!match) {
      throw new Error('Formato data URI de imagen de referencia inválido.');
    }
    return { mimeType: match[1], base64: match[2] };
  }

  const res = await fetch(trimmed, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`No se pudo descargar la imagen de referencia (${res.status}).`);
  }
  const contentType = res.headers.get('content-type') || 'image/jpeg';
  const mimeType = contentType.split(';')[0].trim() || 'image/jpeg';
  const arrayBuffer = await res.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString('base64');
  return { mimeType, base64 };
}

export async function generateProductAngleWithGemini(options: {
  productId: string;
  productName?: string;
  angle: ProductAngleKey;
  referenceSources: string[];
  customInstruction?: string;
}): Promise<{ angle: ProductAngleKey; url: string; label: string }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'Falta configurar GEMINI_API_KEY en el servidor (.env.local / variables de entorno) para generar imágenes con IA.'
    );
  }

  const validSources = options.referenceSources.filter((s) => Boolean(s && s.trim()));
  if (validSources.length === 0) {
    throw new Error('Se requiere al menos una imagen de referencia del producto.');
  }

  const resolvedImages = await Promise.all(validSources.slice(0, 3).map(resolveImageToBase64));
  const angleDef = PRODUCT_ANGLES[options.angle];
  const model = process.env.GEMINI_IMAGE_MODEL?.trim() || 'gemini-2.5-flash-image';

  const productContext = options.productName
    ? `Product name: "${options.productName}". `
    : '';
  const extraContext = options.customInstruction?.trim()
    ? ` Additional guidance: ${options.customInstruction.trim()}`
    : '';

  const parts = [
    { text: `${productContext}${angleDef.prompt}${extraContext}` },
    ...resolvedImages.map((img) => ({
      inline_data: {
        mime_type: img.mimeType,
        data: img.base64
      }
    }))
  ];

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        responseModalities: ['IMAGE']
      }
    })
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(
      `Error de Gemini (${response.status}): ${errorText.slice(0, 260) || response.statusText}`
    );
  }

  const json = await response.json();
  const candidateParts = json?.candidates?.[0]?.content?.parts || [];
  const imagePart = candidateParts.find(
    (p: { inlineData?: { data?: string; mimeType?: string }; inline_data?: { data?: string; mime_type?: string } }) =>
      p?.inlineData?.data || p?.inline_data?.data
  );

  const rawData: string | undefined =
    imagePart?.inlineData?.data || imagePart?.inline_data?.data;
  const outMime: string =
    imagePart?.inlineData?.mimeType ||
    imagePart?.inline_data?.mime_type ||
    'image/png';

  if (!rawData) {
    throw new Error(`Gemini no devolvió ninguna imagen para el ángulo "${angleDef.label}".`);
  }

  const ext = outMime.includes('jpeg') || outMime.includes('jpg') ? 'jpg' : outMime.includes('webp') ? 'webp' : 'png';
  const buffer = Buffer.from(rawData, 'base64');
  const safeId = options.productId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `ai-${safeId}-${options.angle}-${Date.now()}.${ext}`;

  const publicUrl = await uploadBufferToSupabaseStorage(buffer, fileName, outMime);
  if (!publicUrl) {
    throw new Error('La imagen se generó, pero falló la subida a Supabase Storage.');
  }

  return {
    angle: options.angle,
    label: angleDef.label,
    url: publicUrl
  };
}
