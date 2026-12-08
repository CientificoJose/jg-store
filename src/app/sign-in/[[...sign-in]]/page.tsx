import { Metadata } from 'next';
import { redirect } from 'next/navigation';
import SignInViewPage from '@/features/auth/components/sign-in-view';

export const metadata: Metadata = {
  title: 'Iniciar Sesión | JG-STORE',
  description: 'Inicia sesión en tu cuenta de JG-STORE Polirubro.'
};

export default async function Page({
  params
}: {
  params: Promise<{ 'sign-in'?: string[] }>;
}) {
  const resolved = await params;
  if (resolved?.['sign-in']?.includes('tasks')) {
    redirect('/');
  }
  return <SignInViewPage />;
}
