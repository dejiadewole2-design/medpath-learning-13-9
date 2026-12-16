const TRANSIENT_STATUSES = new Set([408, 409, 425, 429, 500, 502, 503, 504]);
const PROVIDERS = ['cloudflare', 'groq', 'gemini'];
const DEFAULT_MODELS = {
  cloudflare: '@cf/zai-org/glm-4.7-flash',
  groq: 'openai/gpt-oss-20b',
  gemini: 'gemini-3.5-flash-lite'
};

function truthy(value) { return String(value || '').trim().toLowerCase() === 'true'; }
function splitList(value) { return String(value || '').split(',').map(x => x.trim()).filter(Boolean); }
function modelList(primary, fallbacks) {
  const values = [...new Set([primary, ...splitList(fallbacks)].map(x => String(x || '').trim()).filter(Boolean))];
  return values;
}
function roleKey(feature) {
  return `AI_${String(feature || 'tutor').toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_PROVIDERS`;
}
function providerOrder(feature, env) {
  const roleSpecific = splitList(env[roleKey(feature)]);
  const configured = roleSpecific.length ? roleSpecific : splitList(env.AI_PROVIDER_ORDER);
  const legacy = String(env.AI_PROVIDER || 'gemini').toLowerCase();
  const list = configured.length ? configured : [legacy];
  return [...new Set(list.map(x => x.toLowerCase()).filter(x => PROVIDERS.includes(x)))];
}

function providerConfiguration(provider, env = process.env, capability = 'text') {
  const freeOnly = env.AI_FREE_TIER_ONLY === undefined ? true : truthy(env.AI_FREE_TIER_ONLY);
  if (!freeOnly) return { provider, configured: false, reason: 'Paid routing is disabled by MedPath policy.' };
  if (provider === 'cloudflare') {
    const accountId = String(env.CLOUDFLARE_ACCOUNT_ID || '').trim();
    const apiKey = String(env.CLOUDFLARE_API_TOKEN || '').trim();
    const confirmed = truthy(env.CLOUDFLARE_FREE_PLAN_CONFIRMED);
    return {
      provider, configured: Boolean(accountId && apiKey && confirmed),
      reason: !accountId || !apiKey ? 'Cloudflare account ID or API token is missing.' : !confirmed ? 'Cloudflare Free plan has not been confirmed by the administrator.' : '',
      accountId, apiKey,
      models: capability === 'vision' ? modelList(env.CLOUDFLARE_VISION_MODEL || '@cf/qwen/qwen3.8-27b', env.CLOUDFLARE_VISION_FALLBACK_MODELS) : modelList(env.CLOUDFLARE_AI_MODEL || DEFAULT_MODELS.cloudflare, env.CLOUDFLARE_FALLBACK_MODELS)
    };
  }
  if (provider === 'groq') {
    const apiKey = String(env.GROQ_API_KEY || '').trim();
    const confirmed = truthy(env.GROQ_FREE_PLAN_CONFIRMED);
    return {
      provider, configured: Boolean(apiKey && confirmed),
      reason: !apiKey ? 'Groq API key is missing.' : !confirmed ? 'Groq Free plan has not been confirmed by the administrator.' : '',
      apiKey,
      models: capability === 'vision' ? modelList(env.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b', env.GROQ_VISION_FALLBACK_MODELS) : modelList(env.GROQ_MODEL || DEFAULT_MODELS.groq, env.GROQ_FALLBACK_MODELS)
    };
  }
  if (provider === 'gemini') {
    const apiKey = String(env.GEMINI_API_KEY || env.AI_API_KEY || '').trim();
    const confirmed = truthy(env.GEMINI_USE_COMPLIANCE_CONFIRMED);
    return {
      provider, configured: Boolean(apiKey && confirmed),
      reason: !apiKey ? 'Gemini API key is missing.' : !confirmed ? 'Gemini eligibility and terms have not been confirmed for this student application.' : '',
      apiKey,
      models: capability === 'vision' ? modelList(env.GEMINI_VISION_MODEL || env.GEMINI_MODEL || env.AI_MODEL || DEFAULT_MODELS.gemini, env.GEMINI_VISION_FALLBACK_MODELS) : modelList(env.GEMINI_MODEL || env.AI_MODEL || DEFAULT_MODELS.gemini, env.GEMINI_FALLBACK_MODELS || env.AI_FALLBACK_MODELS)
    };
  }
  return { provider, configured: false, reason: 'Unsupported AI provider.' };
}

function buildProviderCandidates(feature, env = process.env, capability = 'text') {
  return providerOrder(feature, env).map(name => providerConfiguration(name, env, capability)).filter(config => config.configured);
}

function providerError(data, response, model, provider) {
  const message = data?.error?.message || data?.message || data?.errors?.[0]?.message || `AI provider returned HTTP ${response.status}.`;
  const error = new Error(String(message).slice(0, 600));
  error.status = response.status;
  error.providerCode = data?.error?.status || data?.error?.code || data?.errors?.[0]?.code || '';
  error.model = model;
  error.provider = provider;
  error.retryable = TRANSIENT_STATUSES.has(response.status);
  return error;
}

async function fetchWithTimeout(url, options, timeout) {
  return fetch(url, { ...options, signal: AbortSignal.timeout(timeout) });
}

function geminiParts(messages) {
  return messages.filter(m => m.role !== 'system').map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: Array.isArray(m.content) ? m.content.map(p => {
      if (p.type === 'text') return { text: String(p.text || '') };
      const url = p.image_url?.url || '';
      const match = url.match(/^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/);
      return match ? { inline_data: { mime_type: match[1], data: match[2] } } : { text: '[Unsupported attachment omitted]' };
    }) : [{ text: String(m.content || '') }]
  }));
}

function hasNonTextAttachments(messages) {
  return messages.some(message => Array.isArray(message.content) && message.content.some(part => part?.type !== 'text'));
}
function hasPdfAttachments(messages) {
  return messages.some(message => Array.isArray(message.content) && message.content.some(part => String(part?.image_url?.url||'').startsWith('data:application/pdf;')));
}

async function callGemini(config, model, messages, options, timeout) {
  const system = messages.find(m => m.role === 'system')?.content || '';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
  const response = await fetchWithTimeout(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents: geminiParts(messages),
      generationConfig: { temperature: options.temperature, maxOutputTokens: options.maxTokens, ...(options.jsonMode ? { responseMimeType: 'application/json' } : {}) }
    })
  }, timeout);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw providerError(data, response, model, 'gemini');
  const answer = (data.candidates?.[0]?.content?.parts || []).map(part => part.text || '').join('');
  if (!answer.trim()) throw Object.assign(new Error('The Gemini provider returned an empty answer.'), { status: 502, retryable: true, model, provider: 'gemini' });
  return { text: answer, model, provider: 'gemini' };
}

async function callDirectChatCompletions(provider, config, model, messages, options, timeout) {
  const base = provider === 'groq'
    ? 'https://api.groq.com/openai/v1'
    : `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(config.accountId)}/ai/v1`;
  const response = await fetchWithTimeout(base + '/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model, messages, temperature: options.temperature, max_tokens: options.maxTokens,
      ...(options.jsonMode ? { response_format: { type: 'json_object' } } : {})
    })
  }, timeout);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw providerError(data, response, model, provider);
  const rawAnswer = data.choices?.[0]?.message?.content;
  const answer = typeof rawAnswer === 'string' ? rawAnswer : Array.isArray(rawAnswer) ? rawAnswer.map(part => part?.text || '').join('') : '';
  if (typeof answer !== 'string' || !answer.trim()) throw Object.assign(new Error(`The ${provider} provider returned an empty answer.`), { status: 502, retryable: true, model, provider });
  return { text: answer, model: data.model || model, provider };
}

/**
 * Multi-provider, server-side AI routing. Only direct provider APIs are supported;
 * no local gateway, student-side runtime, or silent paid-provider fallback is used.
 */
export async function generateAIText(messages, options = {}, env = process.env) {
  const freeOnly = env.AI_FREE_TIER_ONLY === undefined ? true : truthy(env.AI_FREE_TIER_ONLY);
  if (!freeOnly) throw Object.assign(new Error('Paid AI routing is disabled by MedPath. Keep AI_FREE_TIER_ONLY=true.'), { status: 503 });
  const feature = options.feature || 'tutor';
  const attachments = hasNonTextAttachments(messages);
  const routingFeature = attachments ? 'vision' : feature;
  let candidates = buildProviderCandidates(routingFeature, env, attachments ? 'vision' : 'text');
  if (attachments && hasPdfAttachments(messages)) candidates = candidates.filter(provider => provider.provider === 'gemini');
  if (!candidates.length) {
    const configuredOrder = providerOrder(routingFeature, env);
    const reason = configuredOrder.map(name => providerConfiguration(name, env).reason).filter(Boolean).join(' ');
    throw Object.assign(new Error(reason || 'No approved free-tier AI provider is configured for this MedPath task. Configure an eligible provider on the server.'), { status: 503 });
  }
  const { temperature = 0.3, maxTokens = 3000, jsonMode = false, timeout = 75000 } = options;
  const failures = [];
  for (const config of candidates) {
    for (const model of config.models) {
      let quotaDenied = false;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          if (typeof options.beforeProviderCall === 'function') {
            const quota = await options.beforeProviderCall(config.provider, model);
            if (quota === false || quota?.allowed === false) {
              quotaDenied = true;
              failures.push({ provider: config.provider, model, status: 429, message: 'MedPath daily free-provider allowance has been reached.' });
              break;
            }
          }
          const callOptions = { temperature, maxTokens, jsonMode };
          const result = config.provider === 'gemini'
            ? await callGemini(config, model, messages, callOptions, timeout)
            : await callDirectChatCompletions(config.provider, config, model, messages, callOptions, timeout);
          if (typeof options.validateResponse === 'function') {
            try { result.validated = await options.validateResponse(result.text, { provider: config.provider, model }); }
            catch (validationError) {
              validationError.status = 502;
              validationError.retryable = true;
              validationError.validationError = true;
              throw validationError;
            }
          }
          return result;
        } catch (error) {
          failures.push({ provider: config.provider, model, status: Number(error?.status) || 0, message: String(error?.message || 'Provider request failed').slice(0, 180) });
          const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
          const retryable = timedOut || error?.retryable || TRANSIENT_STATUSES.has(Number(error?.status));
          if (retryable && attempt === 0 && Number(error?.status) !== 429) {
            await new Promise(resolve => setTimeout(resolve, 300));
            continue;
          }
          break;
        }
      }
      if (quotaDenied) break;
    }
  }
  const last = failures[failures.length - 1];
  const error = new Error(last?.message || 'All approved free-tier AI providers are temporarily unavailable. Your request has not been routed to a paid provider.');
  error.status = last?.status || 503;
  error.failures = failures;
  throw error;
}

export function getAIConfiguration(env = process.env) {
  const features = ['tutor', 'question-generation', 'academic-research', 'professional-exams', 'diagrams', 'vision', 'voice'];
  const providerStatuses = PROVIDERS.map(name => {
    const config = providerConfiguration(name, env);
    const visionConfig=providerConfiguration(name,env,'vision');
    return { provider: name, configured: config.configured, reason: config.reason || '', models: config.models || [], visionModels:visionConfig.models||[] };
  });
  const tutorOrder = providerOrder('tutor', env);
  const available = tutorOrder.map(name => providerStatuses.find(item => item.provider === name)).filter(item => item?.configured);
  const featureRoutes = Object.fromEntries(features.map(feature => [feature, providerOrder(feature, env).filter(name => providerConfiguration(name, env).configured)]));
  const primary = available[0] || null;
  return {
    configured: providerStatuses.some(item => item.configured),
    provider: primary?.provider || 'none',
    primaryProvider: primary?.provider || null,
    primaryModel: primary?.models?.[0] || null,
    fallbackModels: primary?.models?.slice(1) || [],
    fallbackEnabled: available.length > 1 || Boolean(primary?.models?.length > 1),
    providerOrder: tutorOrder,
    providers: providerStatuses,
    featureRoutes,
    freeTierOnlyMode: env.AI_FREE_TIER_ONLY === undefined ? true : truthy(env.AI_FREE_TIER_ONLY),
    gatewayConfigured: false,
    gatewayActive: false,
    multiProviderRouting: Object.values(featureRoutes).some(route => route.length > 1),
    features: {
      tutor: featureRoutes.tutor.length > 0,
      mcq: featureRoutes['question-generation'].length > 0,
      theory: featureRoutes['question-generation'].length > 0,
      academicResearch: featureRoutes['academic-research'].length > 0,
      professionalExams: featureRoutes['professional-exams'].length > 0,
      diagrams: featureRoutes.diagrams.length > 0,
      vision: featureRoutes.vision.length > 0,
      voice: featureRoutes.voice.length > 0,
      audio: featureRoutes.voice.includes('groq') || featureRoutes.voice.includes('gemini'),
      documentImages: featureRoutes.vision.includes('gemini')
    }
  };
}

/** Gemini multimodal audio transcription remains restricted to a confirmed eligible account. */
export async function transcribeGeminiAudio({ audioBase64, mimeType, prompt, language = 'auto', timeout = 90000, beforeProviderCall }, env = process.env) {
  const config = providerConfiguration('gemini', env);
  if (!config.configured) throw Object.assign(new Error(config.reason || 'Gemini transcription is not configured.'), { status: 503 });
  let lastError;
  for (const model of config.models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (typeof beforeProviderCall === 'function') { const quota = await beforeProviderCall('gemini', model); if (quota === false || quota?.allowed === false) throw Object.assign(new Error('MedPath daily Gemini free-provider allowance has been reached.'), { status: 429, provider: 'gemini', model }); }
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
        const response = await fetchWithTimeout(url, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: `${prompt} Spoken language preference: ${language}.` }, { inline_data: { mime_type: mimeType.split(';')[0], data: audioBase64 } }] }], generationConfig: { temperature: 0.1, maxOutputTokens: 5000 } })
        }, timeout);
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw providerError(data, response, model, 'gemini');
        const transcript = (data.candidates?.[0]?.content?.parts || []).map(part => part.text || '').join('').trim();
        if (!transcript) throw Object.assign(new Error('No speech was recognised. Try recording closer to the microphone.'), { status: 502, retryable: true, model });
        return { transcript, model, provider: 'gemini' };
      } catch (error) {
        lastError = error;
        const retryable = error?.name === 'TimeoutError' || error?.name === 'AbortError' || error?.retryable || TRANSIENT_STATUSES.has(Number(error?.status));
        if (!retryable || attempt === 1) break;
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    }
  }
  throw lastError || new Error('Gemini audio transcription is temporarily unavailable.');
}

/** Groq Whisper transcription using its direct API and a confirmed free-tier account. */
export async function transcribeGroqAudio({ audioBase64, mimeType, prompt = '', language = 'auto', timeout = 90000, beforeProviderCall }, env = process.env) {
  const config = providerConfiguration('groq', env);
  if (!config.configured) throw Object.assign(new Error(config.reason || 'Groq transcription is not configured.'), { status: 503 });
  const model = String(env.GROQ_TRANSCRIPTION_MODEL || 'whisper-large-v3-turbo');
  if (typeof beforeProviderCall === 'function') { const quota = await beforeProviderCall('groq', model); if (quota === false || quota?.allowed === false) throw Object.assign(new Error('MedPath daily Groq free-provider allowance has been reached.'), { status: 429, provider: 'groq', model }); }
  const bytes = Buffer.from(String(audioBase64 || ''), 'base64');
  if (!bytes.length) throw Object.assign(new Error('Audio payload is empty.'), { status: 400 });
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: String(mimeType || 'audio/webm').split(';')[0] }), 'medpath-audio');
  form.append('model', model);
  form.append('response_format', 'json');
  if (prompt) form.append('prompt', String(prompt).slice(0, 800));
  if (language && language !== 'auto') form.append('language', language);
  const response = await fetchWithTimeout('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${config.apiKey}` }, body: form }, timeout);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw providerError(data, response, model, 'groq');
  const transcript = String(data.text || '').trim();
  if (!transcript) throw Object.assign(new Error('Groq did not recognise speech in this recording.'), { status: 502, retryable: true, provider: 'groq', model });
  return { transcript, model, provider: 'groq' };
}

export async function transcribeAI({ audioBase64, mimeType, prompt, language = 'auto', timeout = 90000, beforeProviderCall }, env = process.env) {
  const order = providerOrder('voice', env).filter(name => ['groq', 'gemini'].includes(name));
  const failures = [];
  for (const provider of order) {
    try {
      if (provider === 'groq') return await transcribeGroqAudio({ audioBase64, mimeType, prompt, language, timeout, beforeProviderCall }, env);
      return await transcribeGeminiAudio({ audioBase64, mimeType, prompt, language, timeout, beforeProviderCall }, env);
    } catch (error) { failures.push(error); }
  }
  throw failures[failures.length - 1] || Object.assign(new Error('No approved free-tier voice provider is configured.'), { status: 503 });
}
