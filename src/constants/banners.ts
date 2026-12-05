import { CarouselSlide } from '@/types/banner';

export const FALLBACK_SLIDES: CarouselSlide[] = [
  {
    id: 'slide-1',
    tag: '🇦🇷 DISTRIBUIDORA POLIRRUBRO • BUENOS AIRES',
    tagColor: '#E63946',
    title: 'COMPRÁ AL MAYOR',
    titleAccent: 'DESDE $ 50.000 ARS',
    subtitle:
      'Desbloqueá tarifas mayoristas en toda tu compra al alcanzar el monto global de $ 50.000 o comprando por bulto cerrado. Despachos a todo el país.',
    image:
      'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=1600&auto=format&fit=crop&q=80',
    primaryActionLabel: 'Explorar Catálogo',
    primaryActionType: 'explore',
    categorySlug: '',
    secondaryActionLabel: 'Activar Modo Mayorista',
    secondaryActionType: 'wholesale',
    features: ['Factura A con CUIT', 'Despacho por Expresos', 'Mínimo Mayorista $ 50.000'],
    isActive: true,
    displayOrder: 1
  },
  {
    id: 'slide-2',
    tag: '✨ TENDENCIAS & TEMPORADA BAZAR',
    tagColor: '#D4A017',
    title: 'AROMATIZACIÓN, BAZAR',
    titleAccent: '& DECORACIÓN',
    subtitle:
      'Difusores varillas 250ml, velas aromáticas, vasos térmicos de acero y organizadores giratorios 360° con hasta 25% OFF llevando por docena.',
    image:
      'https://images.unsplash.com/photo-1608571423902-eed4a5ad8108?w=1600&auto=format&fit=crop&q=80',
    primaryActionLabel: 'Ver Aromatización & Velas',
    primaryActionType: 'category',
    categorySlug: 'aromatizacion-velas',
    secondaryActionLabel: 'Cotizar por WhatsApp',
    secondaryActionType: 'whatsapp',
    features: ['Hasta 25% OFF por Bulto', 'Fragancias Importadas', 'Stock Inmediato'],
    isActive: true,
    displayOrder: 2
  },
  {
    id: 'slide-3',
    tag: '🎧 GADGETS & TECNOLOGÍA SMART',
    tagColor: '#FF85A2',
    title: 'AURICULARES & GADGETS',
    titleAccent: 'SMART DIGITAL',
    subtitle:
      'Auriculares inalámbricos Bluetooth JG Sound, termos digitales con pantalla LED touch y accesorios de última generación con garantía asegurada.',
    image:
      'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=1600&auto=format&fit=crop&q=80',
    primaryActionLabel: 'Ver Bazar & Gadgets',
    primaryActionType: 'category',
    categorySlug: 'bazar-cocina',
    secondaryActionLabel: 'Consultar Stock por WhatsApp',
    secondaryActionType: 'whatsapp',
    features: ['Sonido de Alta Fidelidad', 'Display Digital LED', 'Garantía Oficial JG'],
    isActive: true,
    displayOrder: 3
  },
  {
    id: 'slide-4',
    tag: '💳 MEDIOS DE PAGO NACIONALES',
    tagColor: '#25D366',
    title: '10% DE DESCUENTO EN',
    titleAccent: 'TRANSFERENCIAS CBU / ALIAS',
    subtitle:
      'Aboná por CBU, CVU o Alias y obtené 10% OFF directo en tu orden. También podés pagar en cuotas con Mercado Pago y todas las tarjetas.',
    image:
      'https://images.unsplash.com/photo-1559526324-4b87b5e36e44?w=1600&auto=format&fit=crop&q=80',
    primaryActionLabel: 'Comprar con 10% OFF',
    primaryActionType: 'explore',
    categorySlug: '',
    secondaryActionLabel: 'Hablar con un Asesor',
    secondaryActionType: 'whatsapp',
    features: ['10% OFF Inmediato', 'Mercado Pago en Cuotas', 'Factura A y B AFIP'],
    isActive: true,
    displayOrder: 4
  }
];
