import test from 'node:test';
import assert from 'node:assert/strict';
import { getTavilyStatus, searchTavilyImages } from './tavily-search.js';

const configured = { TAVILY_API_KEY: 'test-secret', TAVILY_FREE_TIER_CONFIRMED: 'true' };

test('Tavily status never exposes the API key and requires both server settings', () => {
  const missing = getTavilyStatus({});
  assert.equal(missing.configured, false);
  assert.equal(missing.apiKeyPresent, false);
  assert.equal(missing.freeTierConfirmed, false);
  assert.equal(JSON.stringify(missing).includes('test-secret'), false);
  assert.equal(getTavilyStatus(configured).configured, true);
  assert.equal(getTavilyStatus({ ...configured, TAVILY_FREE_TIER_CONFIRMED: 'false' }).configured, false);
});

test('Tavily image search requests image results and safely normalizes HTTPS results', async () => {
  let request;
  const result = await searchTavilyImages({
    query: 'human heart anatomy medical diagram', limit: 4, env: configured,
    fetchImpl: async (url, options) => {
      request = { url, body: JSON.parse(options.body) };
      return new Response(JSON.stringify({
        images: [
          { url: 'https://images.example/heart.png', description: 'Human heart anatomy' },
          { url: 'javascript:alert(1)', description: 'unsafe' },
          'https://images.example/valves.jpg'
        ],
        results: [{ title: 'Heart anatomy reference', url: 'https://example.edu/heart', content: 'Anatomy overview' }],
        response_time: 0.42
      }), { status: 200 });
    }
  });
  assert.equal(request.url, 'https://api.tavily.com/search');
  assert.equal(request.body.include_images, true);
  assert.equal(request.body.search_depth, 'basic');
  assert.equal(request.body.max_results, 4);
  assert.equal(request.body.api_key, 'test-secret');
  assert.equal(result.images.length, 2);
  assert.equal(result.images[0].repository, 'Tavily Live Image Search');
  assert.equal(result.images[0].license.startsWith('Not verified'), true);
  assert.equal(result.images[1].thumbnailUrl, 'https://images.example/valves.jpg');
  assert.equal(result.sources[0].url, 'https://example.edu/heart');
});

test('Tavily image search refuses to call upstream when free-tier confirmation is absent', async () => {
  let called = false;
  await assert.rejects(() => searchTavilyImages({ query: 'heart anatomy', env: { TAVILY_API_KEY: 'key' }, fetchImpl: async () => { called = true; } }), /TAVILY_FREE_TIER_CONFIRMED/);
  assert.equal(called, false);
});

test('Tavily upstream errors are surfaced with safe status metadata', async () => {
  await assert.rejects(
    () => searchTavilyImages({ query: 'brain anatomy', env: configured, fetchImpl: async () => new Response(JSON.stringify({ detail: 'Invalid API key' }), { status: 401 }) }),
    error => error.status === 401 && error.code === 'TAVILY_UPSTREAM_ERROR' && /Invalid API key/.test(error.message)
  );
});
