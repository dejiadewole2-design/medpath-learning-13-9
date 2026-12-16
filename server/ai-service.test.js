import test from 'node:test';
import assert from 'node:assert/strict';
import { generateAIText, getAIConfiguration, transcribeAI, transcribeGroqAudio } from './ai-service.js';

const originalFetch = globalThis.fetch;
const userMessage = [{ role: 'user', content: 'Explain osmosis.' }];
const geminiEnv = { AI_FREE_TIER_ONLY: 'true', AI_PROVIDER_ORDER: 'gemini', GEMINI_USE_COMPLIANCE_CONFIRMED: 'true', GEMINI_API_KEY: 'gemini-test-key', GEMINI_MODEL: 'gemini-test' };
const cloudflareEnv = { AI_FREE_TIER_ONLY: 'true', AI_PROVIDER_ORDER: 'cloudflare', CLOUDFLARE_FREE_PLAN_CONFIRMED: 'true', CLOUDFLARE_ACCOUNT_ID: 'account-123', CLOUDFLARE_API_TOKEN: 'cf-test-token', CLOUDFLARE_AI_MODEL: '@cf/test/model' };
const groqEnv = { AI_FREE_TIER_ONLY: 'true', AI_PROVIDER_ORDER: 'groq', GROQ_FREE_PLAN_CONFIRMED: 'true', GROQ_API_KEY: 'groq-test-key', GROQ_MODEL: 'openai/test-model' };

test('Gemini direct adapter returns generated text when eligibility is explicitly confirmed', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'MedPath AI ready.' }] } }] }), { status: 200 });
  const out = await generateAIText(userMessage, {}, geminiEnv);
  assert.equal(out.text, 'MedPath AI ready.');
  assert.equal(out.model, 'gemini-test');
  assert.equal(out.provider, 'gemini');
});

test('Gemini adapter falls back to an administrator-configured model', async () => {
  let calls = 0;
  globalThis.fetch = async url => {
    calls++;
    if (String(url).includes('primary-model')) return new Response(JSON.stringify({ error: { message: 'model overloaded' } }), { status: 503 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Fallback worked.' }] } }] }), { status: 200 });
  };
  const out = await generateAIText(userMessage, {}, { ...geminiEnv, GEMINI_MODEL: 'primary-model', GEMINI_FALLBACK_MODELS: 'fallback-model' });
  assert.equal(out.text, 'Fallback worked.');
  assert.equal(out.model, 'fallback-model');
  assert.equal(calls, 3);
});

test('Cloudflare Workers AI uses its official account REST endpoint and server-side token', async () => {
  let requestUrl = '', requestHeaders = {}, body = {};
  globalThis.fetch = async (url, options) => {
    requestUrl = String(url); requestHeaders = options.headers; body = JSON.parse(options.body);
    return new Response(JSON.stringify({ model: '@cf/test/model', choices: [{ message: { content: 'Cloudflare response.' } }] }), { status: 200 });
  };
  const out = await generateAIText(userMessage, { feature: 'tutor' }, cloudflareEnv);
  assert.equal(requestUrl, 'https://api.cloudflare.com/client/v4/accounts/account-123/ai/v1/chat/completions');
  assert.equal(requestHeaders.Authorization, 'Bearer cf-test-token');
  assert.equal(body.model, '@cf/test/model');
  assert.equal(out.text, 'Cloudflare response.');
  assert.equal(out.provider, 'cloudflare');
});

test('Groq uses its direct official API endpoint', async () => {
  let requestUrl = '', requestHeaders = {};
  globalThis.fetch = async (url, options) => {
    requestUrl = String(url); requestHeaders = options.headers;
    return new Response(JSON.stringify({ model: 'openai/test-model', choices: [{ message: { content: 'Groq response.' } }] }), { status: 200 });
  };
  const out = await generateAIText(userMessage, {}, groqEnv);
  assert.equal(requestUrl, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(requestHeaders.Authorization, 'Bearer groq-test-key');
  assert.equal(out.text, 'Groq response.');
  assert.equal(out.provider, 'groq');
});

test('automatically fails over from Cloudflare quota exhaustion to Groq without paid routing', async () => {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes('api.cloudflare.com')) return new Response(JSON.stringify({ errors: [{ message: 'daily free allocation exhausted' }] }), { status: 429 });
    return new Response(JSON.stringify({ model: 'openai/test-model', choices: [{ message: { content: 'Groq fallback response.' } }] }), { status: 200 });
  };
  const out = await generateAIText(userMessage, { feature: 'tutor' }, {
    AI_FREE_TIER_ONLY: 'true', AI_TUTOR_PROVIDERS: 'cloudflare,groq',
    CLOUDFLARE_FREE_PLAN_CONFIRMED: 'true', CLOUDFLARE_ACCOUNT_ID: 'account-123', CLOUDFLARE_API_TOKEN: 'cf-token',
    GROQ_FREE_PLAN_CONFIRMED: 'true', GROQ_API_KEY: 'groq-token'
  });
  assert.equal(out.provider, 'groq');
  assert.equal(out.text, 'Groq fallback response.');
  assert.equal(calls.length, 2);
});

test('provider-level model failure retries once, then fails over to the next provider', async () => {
  let cloudCalls = 0, groqCalls = 0;
  globalThis.fetch = async url => {
    if (String(url).includes('api.cloudflare.com')) { cloudCalls++; return new Response(JSON.stringify({ errors: [{ message: 'temporarily unavailable' }] }), { status: 503 }); }
    groqCalls++; return new Response(JSON.stringify({ choices: [{ message: { content: 'Recovered on Groq.' } }] }), { status: 200 });
  };
  const env = { AI_FREE_TIER_ONLY: 'true', AI_TUTOR_PROVIDERS: 'cloudflare,groq', CLOUDFLARE_FREE_PLAN_CONFIRMED: 'true', CLOUDFLARE_ACCOUNT_ID: 'account-123', CLOUDFLARE_API_TOKEN: 'cf-token', GROQ_FREE_PLAN_CONFIRMED: 'true', GROQ_API_KEY: 'groq-token' };
  const out = await generateAIText(userMessage, {}, env);
  assert.equal(out.provider, 'groq');
  assert.equal(cloudCalls, 2);
  assert.equal(groqCalls, 1);
});

test('providers without explicit free-plan confirmation are not called', async () => {
  let calls = 0; globalThis.fetch = async () => { calls++; throw new Error('must not call'); };
  await assert.rejects(() => generateAIText(userMessage, {}, { ...cloudflareEnv, CLOUDFLARE_FREE_PLAN_CONFIRMED: 'false' }), /Free plan has not been confirmed/);
  assert.equal(calls, 0);
});

test('paid routing fails closed even if provider credentials are present', async () => {
  await assert.rejects(() => generateAIText(userMessage, {}, { ...groqEnv, AI_FREE_TIER_ONLY: 'false' }), /Paid AI routing is disabled/);
});

test('Gemini is not used unless the application eligibility/terms check is confirmed', async () => {
  let calls = 0; globalThis.fetch = async () => { calls++; throw new Error('must not call'); };
  await assert.rejects(() => generateAIText(userMessage, {}, { AI_PROVIDER_ORDER: 'gemini', AI_API_KEY: 'legacy-key', AI_FREE_TIER_ONLY: 'true' }), /eligibility and terms have not been confirmed/);
  assert.equal(calls, 0);
});

test('image and PDF messages only route to an eligible Gemini provider', async () => {
  let calls = 0; globalThis.fetch = async () => { calls++; return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Image read.' }] } }] }), { status: 200 }); };
  const messages = [{ role: 'user', content: [{ type: 'text', text: 'Read this diagram.' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,YQ==' } }] }];
  const env = { ...geminiEnv, AI_TUTOR_PROVIDERS: 'cloudflare,gemini', CLOUDFLARE_FREE_PLAN_CONFIRMED: 'true', CLOUDFLARE_ACCOUNT_ID: 'account-123', CLOUDFLARE_API_TOKEN: 'cf-token' };
  const out = await generateAIText(messages, {}, env);
  assert.equal(out.provider, 'gemini');
  assert.equal(calls, 1);
});

test('configuration reports role-specific providers without exposing secrets', () => {
  const env = { ...cloudflareEnv, ...groqEnv, AI_TUTOR_PROVIDERS: 'cloudflare,groq', AI_QUESTION_GENERATION_PROVIDERS: 'groq,cloudflare' };
  const config = getAIConfiguration(env);
  assert.equal(config.configured, true);
  assert.equal(config.primaryProvider, 'cloudflare');
  assert.deepEqual(config.featureRoutes.tutor, ['cloudflare', 'groq']);
  assert.deepEqual(config.featureRoutes['question-generation'], ['groq', 'cloudflare']);
  assert.equal(config.multiProviderRouting, true);
  assert.equal(JSON.stringify(config).includes('cf-test-token'), false);
  assert.equal(JSON.stringify(config).includes('groq-test-key'), false);
});

test('Groq audio transcription uses the official Whisper endpoint and multipart upload', async () => {
  let requestUrl = '', form = null;
  globalThis.fetch = async (url, options) => {
    requestUrl = String(url); form = options.body;
    return new Response(JSON.stringify({ text: 'The femur is the longest bone.' }), { status: 200 });
  };
  const out = await transcribeGroqAudio({ audioBase64: Buffer.from('sample audio').toString('base64'), mimeType: 'audio/webm', prompt: 'Transcribe', language: 'en' }, groqEnv);
  assert.equal(requestUrl, 'https://api.groq.com/openai/v1/audio/transcriptions');
  assert.equal(form.get('model'), 'whisper-large-v3-turbo');
  assert.equal(out.transcript, 'The femur is the longest bone.');
  assert.equal(out.provider, 'groq');
});

test('voice routing falls back to Gemini when Groq transcription fails', async () => {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes('api.groq.com')) return new Response(JSON.stringify({ error: { message: 'temporarily unavailable' } }), { status: 503 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Audio transcript.' }] } }] }), { status: 200 });
  };
  const env = { ...groqEnv, ...geminiEnv, AI_VOICE_PROVIDERS: 'groq,gemini' };
  const out = await transcribeAI({ audioBase64: Buffer.from('audio').toString('base64'), mimeType: 'audio/webm', prompt: 'Transcribe' }, env);
  assert.equal(out.provider, 'gemini');
  assert.equal(out.transcript, 'Audio transcript.');
  assert.equal(calls.length, 2);
});

test.after(() => { globalThis.fetch = originalFetch; });

test('provider quota callback skips an exhausted primary and fails over to an available free provider', async () => {
  const attempts = [];
  globalThis.fetch = async url => {
    if (String(url).includes('api.cloudflare.com')) throw new Error('Cloudflare should not be called after quota denial');
    return new Response(JSON.stringify({ choices: [{ message: { content: 'Groq remains available.' } }] }), { status: 200 });
  };
  const out = await generateAIText(userMessage, { beforeProviderCall: async (provider, model) => { attempts.push({ provider, model }); return provider !== 'cloudflare'; } }, {
    AI_FREE_TIER_ONLY: 'true', AI_TUTOR_PROVIDERS: 'cloudflare,groq',
    CLOUDFLARE_FREE_PLAN_CONFIRMED: 'true', CLOUDFLARE_ACCOUNT_ID: 'account-123', CLOUDFLARE_API_TOKEN: 'cf-token',
    GROQ_FREE_PLAN_CONFIRMED: 'true', GROQ_API_KEY: 'groq-token'
  });
  assert.equal(out.provider, 'groq');
  assert.deepEqual(attempts.map(x => x.provider), ['cloudflare', 'groq']);
});

test('all providers fail closed when the global daily quota callback denies each one', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('provider must not be called'); };
  await assert.rejects(() => generateAIText(userMessage, { beforeProviderCall: async () => ({ allowed: false }) }, {
    AI_FREE_TIER_ONLY: 'true', AI_TUTOR_PROVIDERS: 'cloudflare,groq',
    CLOUDFLARE_FREE_PLAN_CONFIRMED: 'true', CLOUDFLARE_ACCOUNT_ID: 'account-123', CLOUDFLARE_API_TOKEN: 'cf-token',
    GROQ_FREE_PLAN_CONFIRMED: 'true', GROQ_API_KEY: 'groq-token'
  }), /daily free-provider allowance/);
  assert.equal(calls, 0);
});

test('diagram generation has its own programme-independent provider route', () => {
  const config = getAIConfiguration({ ...cloudflareEnv, ...groqEnv, AI_DIAGRAMS_PROVIDERS: 'cloudflare,groq' });
  assert.deepEqual(config.featureRoutes.diagrams, ['cloudflare','groq']);
  assert.equal(config.features.diagrams, true);
});

test('structured-response validation failure automatically fails over to the next free provider', async () => {
  const calls = { cloudflare: 0, groq: 0 };
  globalThis.fetch = async url => {
    if (String(url).includes('api.cloudflare.com')) { calls.cloudflare++; return new Response(JSON.stringify({ choices: [{ message: { content: 'not-json' } }] }), { status: 200 }); }
    calls.groq++; return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true,"source":"groq"}' } }] }), { status: 200 });
  };
  const out = await generateAIText(userMessage, { feature:'tutor', jsonMode:true, validateResponse:text=>{const value=JSON.parse(text);if(value.ok!==true)throw new Error('Structured response failed validation.');return value;} }, {
    AI_FREE_TIER_ONLY:'true', AI_TUTOR_PROVIDERS:'cloudflare,groq',
    CLOUDFLARE_FREE_PLAN_CONFIRMED:'true', CLOUDFLARE_ACCOUNT_ID:'account-123', CLOUDFLARE_API_TOKEN:'cf-token',
    GROQ_FREE_PLAN_CONFIRMED:'true', GROQ_API_KEY:'groq-token'
  });
  assert.equal(out.provider,'groq');
  assert.equal(out.validated.source,'groq');
  assert.equal(calls.cloudflare,2);
  assert.equal(calls.groq,1);
});


test('image attachments fail over across approved free-tier vision providers', async () => {
  const calls={cloudflare:0,groq:0};
  globalThis.fetch=async url=>{
    if(String(url).includes('api.cloudflare.com')){calls.cloudflare++;return new Response(JSON.stringify({errors:[{message:'Vision model temporarily unavailable'}]}),{status:429});}
    calls.groq++;return new Response(JSON.stringify({choices:[{message:{content:'Image interpreted by Groq vision.'}}]}),{status:200});
  };
  const imageMessages=[{role:'user',content:[{type:'text',text:'Describe this study diagram.'},{type:'image_url',image_url:{url:'data:image/png;base64,AAAA'}}]}];
  const out=await generateAIText(imageMessages,{feature:'tutor'},{AI_FREE_TIER_ONLY:'true',AI_VISION_PROVIDERS:'cloudflare,groq',CLOUDFLARE_FREE_PLAN_CONFIRMED:'true',CLOUDFLARE_ACCOUNT_ID:'account-123',CLOUDFLARE_API_TOKEN:'cf-token',CLOUDFLARE_VISION_MODEL:'@cf/qwen/qwen3.8-27b',GROQ_FREE_PLAN_CONFIRMED:'true',GROQ_API_KEY:'groq-token',GROQ_VISION_MODEL:'qwen/qwen3.8-27b'});
  assert.equal(out.provider,'groq');assert.equal(out.model,'qwen/qwen3.8-27b');assert.equal(out.text,'Image interpreted by Groq vision.');assert.equal(calls.cloudflare,1);assert.equal(calls.groq,1);
});

test('PDF attachments remain restricted to an eligible Gemini document provider', async () => {
  const calls={gemini:0,cloudflare:0,groq:0};
  globalThis.fetch=async url=>{const value=String(url);if(value.includes('generativelanguage.googleapis.com')){calls.gemini++;return new Response(JSON.stringify({candidates:[{content:{parts:[{text:'PDF understood.'}]}}]}),{status:200});}if(value.includes('api.cloudflare.com'))calls.cloudflare++;else calls.groq++;return new Response('{}',{status:200});};
  const pdfMessages=[{role:'user',content:[{type:'text',text:'Summarise this PDF.'},{type:'image_url',image_url:{url:'data:application/pdf;base64,AAAA'}}]}];
  const out=await generateAIText(pdfMessages,{feature:'tutor'},{AI_FREE_TIER_ONLY:'true',AI_VISION_PROVIDERS:'cloudflare,groq,gemini',CLOUDFLARE_FREE_PLAN_CONFIRMED:'true',CLOUDFLARE_ACCOUNT_ID:'account-123',CLOUDFLARE_API_TOKEN:'cf-token',GROQ_FREE_PLAN_CONFIRMED:'true',GROQ_API_KEY:'groq-token',GEMINI_USE_COMPLIANCE_CONFIRMED:'true',GEMINI_API_KEY:'gemini-token'});
  assert.equal(out.provider,'gemini');assert.equal(out.text,'PDF understood.');assert.deepEqual(calls,{gemini:1,cloudflare:0,groq:0});
});

test('vision provider route exposes dedicated models and status',()=>{
 const config=getAIConfiguration({...cloudflareEnv,...groqEnv,AI_VISION_PROVIDERS:'groq,cloudflare',GROQ_VISION_MODEL:'qwen/qwen3.8-27b',CLOUDFLARE_VISION_MODEL:'@cf/qwen/qwen3.8-27b'});
 assert.deepEqual(config.featureRoutes.vision,['groq','cloudflare']);assert.equal(config.features.vision,true);assert.deepEqual(config.providers.find(p=>p.provider==='groq').visionModels,['qwen/qwen3.8-27b']);
});
