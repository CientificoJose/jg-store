import { Metadata } from 'next';
import { WholesalePortal } from '@/components/mayorista/wholesale-portal';

export const metadata: Metadata = {
  title: 'Portal Mayorista Privado | JG Store B2B',
  description:
    'Acceso exclusivo para clientes mayoristas habilitados de JG Store. Precios por volumen, bultos y pedidos rápidos.',
  robots: {
    index: false,
    follow: false
  }
};

export default function MayoristaPage() {
  return <WholesalePortal />;
}
