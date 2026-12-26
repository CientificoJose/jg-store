import { Metadata } from 'next';
import { WholesalePortalV2 } from '@/components/mayorista/wholesale-portal-v2';

export const metadata: Metadata = {
  title: 'Portal Mayorista V2 (Estilo Tienda) | JG Store B2B',
  description:
    'Segunda versión del Portal Mayorista JG Store con diseño convencional de tienda y paleta dorada B2B.',
  robots: {
    index: false,
    follow: false
  }
};

export default function MayoristaV2Page() {
  return <WholesalePortalV2 />;
}
