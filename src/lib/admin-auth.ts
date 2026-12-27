export const APPROVED_ADMIN_EMAILS = [
  'davidalejandrogoncaxd@gmail.com',
  'davidalejandrogoncaxd1@gmail.com',
  'qijoos3niievsik@gmail.com',
  'admin@jgstore.com.ar',
  'juannymael95@gmail.com'
];

export function isApprovedAdminUser(
  user:
    | {
        publicMetadata?: Record<string, unknown> | null;
        primaryEmailAddress?: { emailAddress?: string | null } | null;
      }
    | null
    | undefined
): boolean {
  if (!user) return false;
  const email = user.primaryEmailAddress?.emailAddress?.toLowerCase() || '';
  return Boolean(
    user.publicMetadata?.role === 'admin' ||
      user.publicMetadata?.approved === true ||
      APPROVED_ADMIN_EMAILS.includes(email)
  );
}

export function hasAdminVerifiedCookie(): boolean {
  if (typeof document === 'undefined') return false;
  return document.cookie
    .split(';')
    .some((c) => c.trim() === 'jg_admin_verified=true');
}
