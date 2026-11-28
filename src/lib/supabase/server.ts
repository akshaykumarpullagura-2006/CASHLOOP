import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export async function createServerSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY');
  }

  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Called from a Server Component; proxy.ts handles cookie refresh.
        }
      },
    },
  });
}

export function isConfiguredOwner(user: { id: string; email?: string | null }): boolean {
  const ownerId = process.env.OWNER_USER_ID?.trim();
  const ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();

  if (ownerId && user.id !== ownerId) {
    return false;
  }
  if (ownerEmail && (user.email ?? '').toLowerCase() !== ownerEmail) {
    return false;
  }
  // At least one owner identifier must be configured in production
  if (!ownerId && !ownerEmail) {
    return false;
  }
  return true;
}

export async function requireOwnerSession() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new Error('UNAUTHORIZED');
  }

  if (!isConfiguredOwner(user)) {
    throw new Error('FORBIDDEN_NOT_OWNER');
  }

  return { supabase, user };
}
