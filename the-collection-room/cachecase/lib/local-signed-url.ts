// Development-only fix for private image URLs signed by a LOCAL Supabase stack.
//
// `supabase functions serve` runs Edge Functions with SUPABASE_URL fixed to
// the Docker-internal gateway (http://kong:8000) and won't let --env-file
// override it, so every signed Storage URL they return starts with that
// origin. Only this Mac can resolve it (via /etc/hosts), and a physical
// iPhone can't. This helper swaps that origin for the gateway the app itself
// talks to (EXPO_PUBLIC_SUPABASE_URL, e.g. http://192.168.x.x:54321), which is
// the same Kong.
//
// Only the origin changes. The path and query, including the signed token
// and its expiry, are kept exactly as they are, so Storage still checks the
// same token against the same object, and authorization and expiry are
// unchanged. It does nothing unless all three conditions hold:
//   - it's a development build (callers pass __DEV__)
//   - the URL starts with exactly http://kong:8000/
//   - the app's own Supabase URL is plain http on a loopback or private-LAN
//     host
// A production URL (https://<ref>.supabase.co/...) can never match.

const LOCAL_FUNCTIONS_ORIGIN = 'http://kong:8000';

function isLoopbackOrPrivateHost(hostname: string): boolean {
  if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** The app's Supabase origin, if it's a local-network development gateway. */
export function localGatewayOrigin(appSupabaseUrl: string | undefined): string | null {
  if (!appSupabaseUrl) return null;
  let parsed: URL;
  try {
    parsed = new URL(appSupabaseUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' || !isLoopbackOrPrivateHost(parsed.hostname)) return null;
  return parsed.origin;
}

/**
 * Makes a locally signed URL reachable from the device. It returns `url`
 * unchanged in every case except a development build talking to a local
 * gateway.
 */
export function reachableLocalSignedUrl(url: string, appSupabaseUrl: string | undefined, isDev: boolean): string {
  if (!isDev || !url.startsWith(`${LOCAL_FUNCTIONS_ORIGIN}/`)) return url;
  const origin = localGatewayOrigin(appSupabaseUrl);
  if (!origin) return url;
  return origin + url.slice(LOCAL_FUNCTIONS_ORIGIN.length);
}
