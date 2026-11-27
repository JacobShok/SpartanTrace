/** Validates a Supabase URL and public anon/publishable key without trusting secret keys. */
export function parseSupabaseConfig(rawUrl: string, rawKey: string) {
  const url = rawUrl.trim().replace(/\/+$/, '');
  const key = rawKey.trim();

  let validUrl = false;
  try {
    const parsed = new URL(url);
    const isLocalHttp = parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname);
    validUrl = parsed.protocol === 'https:' || isLocalHttp;
  } catch {
    validUrl = false;
  }

  let publicKey = key.startsWith('sb_publishable_');
  if (!publicKey) {
    try {
      const payload = key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      publicKey = JSON.parse(atob(payload)).role === 'anon';
    } catch {
      publicKey = false;
    }
  }

  return {
    url,
    key,
    isConfigured: validUrl && publicKey && !url.includes('your-project'),
  };
}
