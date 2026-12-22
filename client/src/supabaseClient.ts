import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function getBrowserSupabase(url: string | null, anonKey: string | null): SupabaseClient | null {
  if (!url || !anonKey) return null;
  const key = `${url}|${anonKey}`;
  if (!cachedClient || cachedKey !== key) {
    cachedClient = createClient(url, anonKey);
    cachedKey = key;
  }
  return cachedClient;
}
