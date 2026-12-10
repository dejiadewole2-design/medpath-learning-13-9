const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export function getAIConfiguration() {
  const provider = (process.env.AI_PROVIDER || 'gemini').toLowerCase();
  const primaryModel = process.env.AI_MODEL || DEFAULT_GEMINI_MODEL;
  const fallbackEnabled = Boolean(process.env.AI_FALLBACK_MODEL);

  return {
    configured: Boolean(process.env.AI_API_KEY),
    provider,
    primaryModel,
    fallbackEnabled,
    freeTierOnlyMode: true
  };
}

function getModels() {
  const primary = process.env.AI_MODEL || DEFAULT_GEMINI_MODEL;
  const fallback = process.env.AI_FALLBACK_MODEL;

  return [...new Set([primary, fallback].filter(Boolean))];
}

function extractText(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const text = parts.map(part => part.text || '').join('').trim();

  if (!text) {
    throw new Error(
      data?.promptFeedback?.blockReason
        ? `Gemini blocked the request: ${data.promptFeedback.blockReason}`
        : 'The AI provider returned an empty response.'
    );
  }

  return text;
}

function toGeminiContents(messages) {
  return messages
    .filter(message => message.role !== 'system')
    .map(message => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(message.content ?? message.text ?? '') }]
    }));
}

async function requestGemini(model, messages, options = {}) {
  const key = process.env.AI_API_KEY;
  if (!key) throw new Error('AI_API_KEY is not configured.');

  const systemText = messages
    .filter(message => message.role === 'system')
    .map(message => String(message.content ?? message.text ?? ''))
    .join('\n\n');

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options.timeout || 75000
  );

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: toGeminiContents(messages),
          ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
          generationConfig: {
            temperature: options.temperature ?? 0.4,
            maxOutputTokens: options.maxTokens ?? 4096
          }
        })
      }
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        data?.error?.message || `Gemini API returned HTTP ${response.status}.`
      );
    }

    return {
      text: extractText(data),
      model
    };
  } finally {
    clearTimeout(timer);
  }
}

async function requestOpenAICompatible(messages, options = {}) {
  const key = process.env.AI_API_KEY;
  const base = (process.env.AI_BASE_URL || 'https://api.openai.com/v1')
    .replace(/\/+$/, '');

  if (!key) throw new Error('AI_API_KEY is not configured.');

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options.timeout || 75000
  );

  try {
    const response = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: process.env.AI_MODEL,
        messages,
        temperature: options.temperature ?? 0.4,
        max_tokens: options.maxTokens ?? 4096
      })
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data?.error?.message || `AI API returned HTTP ${response.status}.`);
    }

    const text = data?.choices?.[0]?.message?.content;

    if (!text) throw new Error('The AI provider returned an empty response.');

    return { text, model: process.env.AI_MODEL };
  } finally {
    clearTimeout(timer);
  }
}

export async function generateAIText(messages, options = {}) {
  const provider = (process.env.AI_PROVIDER || 'gemini').toLowerCase();

  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error('At least one AI message is required.');
  }

  if (!process.env.AI_API_KEY) {
    throw new Error('AI_API_KEY is not configured.');
  }

  if (provider === 'gemini') {
    let lastError;

    for (const model of getModels()) {
      try {
        return await requestGemini(model, messages, options);
      } catch (error) {
        lastError = error;
      }
    }

    throw lastError || new Error('Gemini AI is unavailable.');
  }

  if (provider === 'openai-compatible') {
    return requestOpenAICompatible(messages, options);
  }

  throw new Error(`Unsupported AI provider: ${provider}`);
}

export async function transcribeGeminiAudio({
  audioBase64,
  mimeType,
  prompt,
  language = 'auto',
  timeout = 90000
}) {
  if (!process.env.AI_API_KEY) {
    throw new Error('AI_API_KEY is not configured.');
  }

  if (!audioBase64 || !mimeType) {
    throw new Error('Audio data and MIME type are required.');
  }

  if ((process.env.AI_PROVIDER || 'gemini').toLowerCase() !== 'gemini') {
    throw new Error('Audio transcription currently requires the Gemini provider.');
  }

  let lastError;

  for (const model of getModels()) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.AI_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{
              role: 'user',
              parts: [
                { text: `${prompt || 'Transcribe this audio accurately.'}\nLanguage: ${language}. Preserve the complete meaning and do not summarise.` },
                {
                  inlineData: {
                    mimeType,
                    data: audioBase64
                  }
                }
              ]
            }],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 8192
            }
          })
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data?.error?.message || `Gemini transcription returned HTTP ${response.status}.`);
      }

      return {
        transcript: extractText(data),
        model
      };
    } catch (error) {
      lastError = error;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || new Error('Gemini audio transcription failed.');
}
