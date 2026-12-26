import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';

// Protegemos las rutas administrativas del dashboard y el portal mayorista (por ahora solo admins)
const isProtectedRoute = createRouteMatcher([
  '/dashboard(.*)',
  '/mayorista(.*)'
]);

export const proxy = clerkMiddleware(async (auth, req) => {
  // 0. Evitar que Clerk redirija a tareas de organización (/sign-in/tasks/... o /sign-up/tasks/...)
  if (
    req.nextUrl.pathname.startsWith('/sign-in/tasks') ||
    req.nextUrl.pathname.startsWith('/sign-up/tasks')
  ) {
    return Response.redirect(new URL('/', req.url));
  }

  // 1. Verificación por cookie de administrador verificado en Clerk
  const isVerified = req.cookies.get('jg_admin_verified')?.value === 'true';
  if (isVerified) {
    return;
  }

  // 2. Verificación con Clerk en rutas administrativas protegidas
  if (isProtectedRoute(req)) {
    try {
      await auth.protect();
    } catch {
      return Response.redirect(new URL('/admin', req.url));
    }
  }
});

export default proxy;

export const config = {
  matcher: [
    // Omitir archivos estáticos y rutas internas de Next.js
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    // Ejecutar siempre para rutas API
    '/(api|trpc)(.*)'
  ]
};
