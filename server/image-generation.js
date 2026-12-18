const DEFAULT_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const MAX_PROMPT = 1800;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

function enabled(value) { return String(value || '').trim().toLowerCase() === 'true'; }

export function getImageGenerationStatus(env = process.env) {
  const freeOnly = env.AI_FREE_TIER_ONLY === undefined || enabled(env.AI_FREE_TIER_ONLY);
  const accountId = String(env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const token = String(env.CLOUDFLARE_API_TOKEN || '').trim();
  const freeConfirmed = enabled(env.CLOUDFLARE_FREE_PLAN_CONFIRMED);
  // Image generation is available automatically on an explicitly confirmed Cloudflare Free plan.
  // Only a deliberate DISABLED=true setting acts as an emergency kill switch; a stale
  // legacy CLOUDFLARE_IMAGE_GENERATION_ENABLED=false value cannot silently block it.
  const imageEnabled = !enabled(env.CLOUDFLARE_IMAGE_GENERATION_DISABLED);
  const model = String(env.CLOUDFLARE_IMAGE_MODEL || DEFAULT_MODEL).trim();
  const validModel = /^@cf\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/.test(model);
  const configured = Boolean(freeOnly && accountId && token && freeConfirmed && imageEnabled && validModel);
  let reason = '';
  if (!freeOnly) reason = 'MedPath free-tier-only policy is not enabled.';
  else if (!accountId || !token) reason = 'The existing Cloudflare server credentials are not configured.';
  else if (!freeConfirmed) reason = 'The administrator has not confirmed the Cloudflare free-plan setting.';
  else if (!imageEnabled) reason = 'Photorealistic image generation has been disabled by the administrator.';
  else if (!validModel) reason = 'The configured Cloudflare image model identifier is invalid.';
  return { configured, enabled: imageEnabled, model, reason };
}

export async function generatePhotorealisticImage({ prompt, programme, level, topic }, env = process.env, fetchImpl = fetch) {
  const status = getImageGenerationStatus(env);
  if (!status.configured) throw Object.assign(new Error(status.reason || 'Photorealistic image generation is not configured.'), { status: 503, code: 'image_generation_not_configured' });
  const cleanPrompt = String(prompt || topic || '').trim().slice(0, MAX_PROMPT);
  if (cleanPrompt.length < 2) throw Object.assign(new Error('Describe the scientific illustration you need.'), { status: 400 });
  const accountId = encodeURIComponent(String(env.CLOUDFLARE_ACCOUNT_ID).trim());
  // Cloudflare's model identifier is a slash-delimited path (for example,
  // @cf/black-forest-labs/flux-1-schnell). Preserve its slashes and @cf prefix.
  const modelPath = status.model.split('/').map(part => encodeURIComponent(part).replace(/%40/gi, '@')).join('/');
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${modelPath}`;
  const scientificPrompt = [
    'Create an image whose primary subject is EXACTLY the requested scientific topic; do not substitute a generic related object or a broad anatomical overview.',
    'Match the requested structure, process, viewpoint and level of detail. If the prompt asks for a pathway, mechanism or system, depict that pathway or mechanism as the central subject rather than an unrelated whole-organ portrait.',
    'Photorealistic scientific textbook illustration with anatomically plausible proportions and a clear, uncluttered composition.',
    'NO text, NO labels, NO letters, NO numbers, NO arrows, NO watermark, NO captions.',
    'Do not invent visible labels or annotations. Do not add unrelated structures merely to make the image look more impressive. Preserve plausible biological form.',
    `Programme: ${String(programme || 'general science').slice(0, 80)}.`,
    `Academic level: ${String(level || 'undergraduate').slice(0, 30)}.`,
    `Subject: ${cleanPrompt}.`,
    'Use a clean neutral background, clear lighting, high detail and a scientifically restrained textbook-illustration style.'
  ].join(' ');
  const configuredSteps = Number(env.CLOUDFLARE_IMAGE_STEPS || 4);
  const steps = Number.isFinite(configuredSteps) ? Math.max(4, Math.min(8, configuredSteps)) : 4;
  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${String(env.CLOUDFLARE_API_TOKEN).trim()}`, 'Content-Type': 'application/json' },
    // FLUX.1-schnell accepts `prompt` and `steps`; unsupported generic image fields are omitted.
    body: JSON.stringify({ prompt: scientificPrompt, steps }),
    signal: AbortSignal.timeout(60000)
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 300);
    throw Object.assign(new Error(`Cloudflare image generation failed (HTTP ${response.status}). ${detail}`), { status: response.status === 429 ? 429 : 502 });
  }
  const contentType = String(response.headers.get('content-type') || '').toLowerCase();
  let bytes;
  if (contentType.includes('application/json')) {
    const data = await response.json();
    const raw = data?.result?.image || data?.result?.image_b64 || data?.image;
    if (typeof raw !== 'string' || !raw) throw Object.assign(new Error('The image provider returned no image data.'), { status: 502 });
    bytes = Buffer.from(raw, 'base64');
  } else {
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw Object.assign(new Error('The generated image was empty or exceeded MedPath’s image-size limit.'), { status: 502 });
  // FLUX.1-schnell currently returns JPEG data in its base64 result. Detect the
  // actual format instead of labelling JPEG bytes as PNG (which breaks previews/vision).
  let mimeType = '';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) mimeType = 'image/jpeg';
  else if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) mimeType = 'image/png';
  else if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') mimeType = 'image/webp';
  if (!mimeType) throw Object.assign(new Error('The image provider returned an unsupported or invalid image format.'), { status: 502 });
  return { mimeType, imageBase64: bytes.toString('base64'), model: status.model, bytes: bytes.length };
}
