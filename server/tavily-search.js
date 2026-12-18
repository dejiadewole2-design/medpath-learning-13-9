const TAVILY_ENDPOINT = 'https://api.tavily.com/search';

export function getTavilyStatus(env = process.env) {
  const apiKeyPresent = Boolean(String(env.TAVILY_API_KEY || '').trim());
  const freeTierConfirmed = String(env.TAVILY_FREE_TIER_CONFIRMED || '').trim().toLowerCase() === 'true';
  return {
    provider: 'Tavily Search API',
    configured: apiKeyPresent && freeTierConfirmed,
    apiKeyPresent,
    freeTierConfirmed,
    imageSearchSupported: true,
    reason: !apiKeyPresent ? 'TAVILY_API_KEY is missing.' : !freeTierConfirmed ? 'TAVILY_FREE_TIER_CONFIRMED must be true before requests are sent.' : ''
  };
}

function safeHttpsUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

export async function searchTavilyImages({ query, limit = 8, env = process.env, fetchImpl = fetch, timeoutMs = 20000 } = {}) {
  const status = getTavilyStatus(env);
  if (!status.configured) {
    const error = new Error(status.reason || 'Tavily is not configured.');
    error.code = 'TAVILY_NOT_CONFIGURED';
    error.status = 503;
    throw error;
  }
  const cleanQuery = String(query || '').trim().slice(0, 300);
  if (cleanQuery.length < 2) {
    const error = new Error('Enter a more specific image search query.');
    error.code = 'TAVILY_INVALID_QUERY';
    error.status = 400;
    throw error;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(TAVILY_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: String(env.TAVILY_API_KEY).trim(),
        query: cleanQuery,
        search_depth: 'basic',
        max_results: Math.max(1, Math.min(10, Number(limit) || 8)),
        include_answer: false,
        include_raw_content: false,
        include_images: true
      }),
      signal: controller.signal
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(String(data.detail || data.message || data.error || `Tavily returned HTTP ${response.status}.`).slice(0, 400));
      error.status = response.status;
      error.code = 'TAVILY_UPSTREAM_ERROR';
      throw error;
    }
    const images = (Array.isArray(data.images) ? data.images : []).map((item, index) => {
      const url = safeHttpsUrl(typeof item === 'string' ? item : item?.url);
      if (!url) return null;
      const description = String(typeof item === 'object' ? item?.description || '' : '').replace(/\s+/g, ' ').trim().slice(0, 500);
      return {
        repository: 'Tavily Live Image Search',
        title: description || `Medical image result ${index + 1}`,
        description: description || 'Image discovered through Tavily live web search. Open the original image/source to verify context.',
        thumbnailUrl: url,
        sourceUrl: url,
        license: 'Not verified — check the original source before reuse',
        licenseUrl: '',
        attribution: 'Original creator/source must be checked before reuse',
        imageSearchProvider: 'Tavily'
      };
    }).filter(Boolean);
    const sources = (Array.isArray(data.results) ? data.results : []).map(item => ({
      title: String(item?.title || 'Web source').slice(0, 240),
      url: safeHttpsUrl(item?.url),
      description: String(item?.content || '').replace(/\s+/g, ' ').trim().slice(0, 500)
    })).filter(item => item.url).slice(0, 10);
    return { images: images.slice(0, Math.max(1, Math.min(10, Number(limit) || 8))), sources, responseTime: Number(data.response_time) || null };
  } catch (error) {
    if (error?.name === 'AbortError' || error?.name === 'TimeoutError') {
      const timeout = new Error('Tavily image search timed out. Please retry.');
      timeout.status = 504;
      timeout.code = 'TAVILY_TIMEOUT';
      throw timeout;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
