import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

// True when the .env file (or Vercel environment variables) are filled in.
export const isConfigured =
  typeof url === 'string' && url.startsWith('https://') && typeof key === 'string' && key.length > 20;

export const supabase = isConfigured
  ? createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;
