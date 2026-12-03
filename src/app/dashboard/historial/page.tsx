import PageContainer from '@/components/layout/page-container';
import { HistorialView } from '@/features/historial/components/historial-view';

export const metadata = {
  title: 'Historial y Control de Stock | JG Store Admin'
};

export default function HistorialPage() {
  return (
    <PageContainer>
      <HistorialView />
    </PageContainer>
  );
}
