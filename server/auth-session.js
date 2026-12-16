// Normalize Supabase GoTrue auth responses. Refresh tokens are opaque: validate presence, never length.
export function normalizeAuthPayload(data = {}) {
  const source = data && typeof data === 'object' ? data : {};
  const raw = source.session && typeof source.session === 'object' ? source.session : source;
  const access_token = raw.access_token ?? raw.accessToken ?? '';
  const refresh_token = raw.refresh_token ?? raw.refreshToken ?? '';
  const expires_in = Number(raw.expires_in ?? raw.expiresIn ?? 0) || undefined;
  let expires_at = Number(raw.expires_at ?? raw.expiresAt ?? 0) || undefined;
  if (!expires_at && expires_in) expires_at = Math.floor(Date.now() / 1000) + expires_in;
  if (expires_at && expires_at > 1e12) expires_at = Math.floor(expires_at / 1000);
  const session = {
    access_token: typeof access_token === 'string' ? access_token.trim() : '',
    refresh_token: typeof refresh_token === 'string' ? refresh_token.trim() : '',
    token_type: raw.token_type || raw.tokenType || 'bearer',
    ...(expires_in ? { expires_in } : {}),
    ...(expires_at ? { expires_at } : {})
  };
  return { user: source.user || raw.user || null, session };
}
