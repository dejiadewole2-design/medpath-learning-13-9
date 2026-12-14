import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { validateGradebook, calculateAcademicSummary } from './gradebook-core.js';
import { generateAIText as callAIProvider, getAIConfiguration, transcribeGeminiAudio } from './ai-service.js';
import { normalizeAuthPayload } from './auth-session.js';

const app = express();
// Render terminates TLS and forwards requests through one trusted proxy hop.
// Configure this before rate-limit middleware reads X-Forwarded-For.
app.set('trust proxy', Number.isInteger(Number(process.env.TRUST_PROXY_HOPS)) && Number(process.env.TRUST_PROXY_HOPS) >= 0 ? Number(process.env.TRUST_PROXY_HOPS) : 1);
const port = Number(process.env.PORT || 8787);
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin(origin, cb) { if (!origin || origin === 'null' || allowedOrigins.includes(origin)) return cb(null, true); return cb(new Error('Origin not allowed')); }, methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'], allowedHeaders: ['Content-Type','Authorization'] }));
app.use(express.json({ limit: '14mb' }));
app.use(express.urlencoded({ extended: false, limit: '10kb' }));
app.use('/api/', rateLimit({ windowMs: 60_000, limit: 40, standardHeaders: 'draft-7', legacyHeaders: false }));

const required = ['SUPABASE_URL','SUPABASE_ANON_KEY'];
const missing = required.filter(k => !process.env[k]);
const supabase = process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY
  ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } }) : null;

app.get('/api/health', (_req, res) => { const ai=getAIConfiguration(); res.json({ service: 'MedPath Learning Network API', status: 'healthy', version: '13.9.29', authConfigured: Boolean(supabase), aiConfigured: ai.configured, aiProvider: ai.provider, aiModel: ai.primaryModel, aiFallbackEnabled: ai.fallbackEnabled, aiFreeTierOnlyMode: ai.freeTierOnlyMode, cloudSyncConfigured: Boolean(supabase), gradebookCloudConfigured: Boolean(supabase), timestamp: new Date().toISOString() }); });

// Supabase Auth proxy: credentials travel only over HTTPS to this API and Supabase.
// The desktop/web client receives short-lived access and refresh tokens, never provider secrets.
const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 12, standardHeaders: 'draft-7', legacyHeaders: false });
const authBody = z.object({ email: z.string().trim().email().max(254), password: z.string().min(8).max(128), fullName:z.string().max(100).optional(), institution:z.string().max(120).optional() }).strict();
function authHeaders() { return { apikey: process.env.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }; }
async function supabaseAuthCall(path, body, accessToken='') {
  if (!supabase) throw new Error('Account service is not configured.');
  const headers = authHeaders(); if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const response = await fetch(`${process.env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/${path}`, { method: 'POST', headers, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(20000) });
  let data={}; try { data=await response.json(); } catch {}
  if (!response.ok) { const e = new Error(data.msg || data.message || data.error_description || data.error || 'Authentication request failed.'); e.status=response.status; e.authCode=String(data.error_code||data.code||data.error||'').toLowerCase(); throw e; }
  return data;
}
app.get('/api/auth/config', (_req,res) => res.json({ configured:Boolean(supabase), methods:['email-password','password-recovery'], secureTransportRequired:true }));
app.post('/api/auth/signup', authLimiter, async (req,res) => {
  const parsed=authBody.safeParse(req.body); if(!parsed.success) return res.status(400).json({error:'Enter a valid email and a password of at least 8 characters.'});
  try { const data=await supabaseAuthCall('signup',{email:parsed.data.email,password:parsed.data.password,data:{full_name:String(req.body.fullName||'').slice(0,100),institution:String(req.body.institution||'').slice(0,120)}}); return res.status(201).json({user:data.user||null,session:data.session||null,confirmationRequired:!data.session}); }
  catch(e){return res.status(e.status===400||e.status===422?400:503).json({error:e.message||'Account creation failed.'});}
});
app.post('/api/auth/login', authLimiter, async (req, res) => {
  const parsed = authBody.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Enter a valid email and password.'
    });
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password
    });

    if (error) {
      return res.status(
        error.status === 400 || error.status === 401 ? 401 : 503
      ).json({
        error: error.message || 'Sign-in failed.'
      });
    }

    const user = data?.user;
    let session = data?.session;

    if (user && session?.refresh_token) {
      const { data: refreshData, error: refreshError } =
        await supabase.auth.refreshSession({
          refresh_token: session.refresh_token
        });

      const refreshedSession = refreshData?.session;

      console.info('[AUTH-REFRESH-PROBE]', JSON.stringify({
        success: !refreshError && !!refreshedSession,
        errorCode: refreshError?.code || null,
        errorStatus: refreshError?.status || null,
        hasAccessToken: !!refreshedSession?.access_token,
        hasRefreshToken: !!refreshedSession?.refresh_token,
        refreshTokenLength: refreshedSession?.refresh_token?.length || 0
      }));

      if (!refreshError && refreshedSession) {
        session = refreshedSession;
      }
    }

    console.info('[AUTH-SDK-DIAGNOSTIC]', JSON.stringify({
      hasUser: !!user,
      hasAccessToken: !!session?.access_token,
      hasRefreshToken: !!session?.refresh_token,
      refreshTokenLength: session?.refresh_token?.length || 0
    }));

    if (
      !user ||
      !session?.access_token ||
      !session?.refresh_token ||
      session.refresh_token.length < 20
    ) {
      return res.status(502).json({
        code: 'incomplete_auth_response',
        error: 'Supabase did not return a complete sign-in session.'
      });
    }

    return res.set('Cache-Control', 'no-store').json({
      user,
      session
    });

  } catch (e) {
    console.error('[AUTH-SDK-ERROR]', e.message);

    return res.status(503).json({
      error: 'The account service could not complete sign-in. Please retry.'
    });
  }
});
app.post('/api/auth/refresh', authLimiter, async (req,res) => {
  const token=String(req.body?.refresh_token||''); if(token.length<20||token.length>4096)return res.status(400).json({error:'A valid refresh token is required.'});
  try { const data=await supabaseAuthCall('token?grant_type=refresh_token',{refresh_token:token}); const normalized=normalizeAuthPayload(data); if(!normalized.session.access_token||normalized.session.refresh_token.length<20)return res.status(502).json({code:'incomplete_auth_response',error:'The account provider returned incomplete renewal data. The previous session has been retained.'}); return res.set('Cache-Control','no-store').json(normalized); }
  catch(e){const code=String(e.authCode||'');const invalid=['invalid_grant','refresh_token_not_found','invalid_refresh_token','refresh_token_already_used'].includes(code);return res.status(invalid?401:503).json({code:invalid?'invalid_refresh_token':'account_service_unavailable',error:invalid?'Your saved sign-in renewal token is no longer valid. Please sign in again.':'The account service could not renew the session right now. Your saved login has been retained.'});}
});
const confirmationResponseHeaders = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  'Pragma': 'no-cache',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive'
};
function confirmationPage(res, ok, message) {
  return res.status(ok ? 200 : 400).set(confirmationResponseHeaders).type('html').send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MedPath email confirmation</title><body style="font-family:system-ui,sans-serif;background:#0b1424;color:#edf3ff;min-height:100vh;display:grid;place-items:center;margin:0"><main style="max-width:520px;margin:24px;padding:28px;background:#14233a;border:1px solid #304765;border-radius:16px"><h1>${ok ? 'Email confirmed' : 'Confirmation could not be completed'}</h1><p>${message}</p><p>You can now return to MedPath Learning and sign in. You may close this page.</p></main></body></html>`);
}
async function verifyEmailToken(tokenHash, type) {
  if (!supabase) throw new Error('Account service is not configured.');
  const response = await fetch(`${process.env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/verify`, {
    method: 'POST', headers: authHeaders(), body: JSON.stringify({ token_hash: tokenHash, type }),
    signal: AbortSignal.timeout(20000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.msg || data.message || 'The confirmation link is invalid or has expired.');
  return data;
}
async function handleEmailConfirmation(req, res) {
  const tokenHash = String(req.method === 'GET' ? req.query.token_hash || '' : req.body?.token_hash || '').trim();
  const type = String(req.method === 'GET' ? req.query.type || 'email' : req.body?.type || 'email').trim();
  if (tokenHash.length < 20 || tokenHash.length > 4096 || !['email','signup'].includes(type))
    return confirmationPage(res, false, 'The confirmation link is incomplete or invalid. Request a new confirmation email from MedPath.');
  try {
    await verifyEmailToken(tokenHash, type);
    return confirmationPage(res, true, 'Your email address has been confirmed successfully.');
  } catch {
    return confirmationPage(res, false, 'This confirmation link may have expired or already been used. Return to MedPath and request another confirmation email if necessary.');
  }
}
app.get('/auth/confirm', handleEmailConfirmation);
app.post('/auth/confirm', handleEmailConfirmation);
app.post('/api/auth/resend-confirmation', authLimiter, async (req, res) => {
  const email = z.string().trim().email().max(254).safeParse(req.body?.email);
  if (!email.success) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (!supabase) return res.status(503).json({ error: 'Account service is not configured.' });
  try {
    await supabaseAuthCall('resend', { type: 'signup', email: email.data });
    return res.json({ sent: true, message: 'If this address has an unconfirmed account, a new confirmation email has been sent.' });
  } catch {
    return res.status(503).json({ error: 'A confirmation email could not be sent right now. Try again later.' });
  }
});

app.post('/api/auth/recover', authLimiter, async (req,res) => {
  const email=z.string().trim().email().max(254).safeParse(req.body?.email); if(!email.success)return res.status(400).json({error:'Enter a valid email address.'});
  try { const data=await supabaseAuthCall('recover',{email:email.data,gotrue_meta_security:{}}); return res.json({sent:true,message:'If this email belongs to an account, password recovery instructions have been sent.'}); }
  catch(e){return res.status(400).json({error:e.message||'Password recovery could not be started.'});}
});
app.post('/api/auth/logout', async (req,res) => {
  const token=String((req.headers.authorization||'').replace(/^Bearer\s+/i,'')); if(!token)return res.json({signedOut:true});
  try { await supabaseAuthCall('logout',{},token); } catch {}
  return res.json({signedOut:true});
});

async function requireUser(req, res, next) {
  try {
    if (!supabase) return res.status(503).json({ error: 'Account service is not configured.' });
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ error: 'Sign-in required.' });
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) return res.status(401).json({ error: 'Session is invalid or expired. Please sign in again.' });
    req.user = data.user; next();
  } catch { res.status(401).json({ error: 'Could not verify account session.' }); }
}

app.get('/api/auth/me', requireUser, (req,res) => res.json({user:{id:req.user.id,email:req.user.email,created_at:req.user.created_at,user_metadata:req.user.user_metadata||{}}}));
app.put('/api/auth/password', requireUser, async(req,res)=>{const parsed=z.string().min(8).max(128).safeParse(req.body?.newPassword);if(!parsed.success)return res.status(400).json({error:'New password must contain at least 8 characters.'});try{const token=(req.headers.authorization||'').replace(/^Bearer\s+/i,'');const response=await fetch(`${process.env.SUPABASE_URL.replace(/\/$/,'')}/auth/v1/user`,{method:'PUT',headers:{...authHeaders(),Authorization:`Bearer ${token}`},body:JSON.stringify({password:parsed.data}),signal:AbortSignal.timeout(20000)});const data=await response.json().catch(()=>({}));if(!response.ok)return res.status(400).json({error:data.msg||data.message||'Password update failed.'});return res.json({updated:true,user:{id:data.id,email:data.email}});}catch{return res.status(503).json({error:'Password update service is unavailable.'});}});

async function generateAIText(messages, options = {}) {
  const result = await callAIProvider(messages, options);
  return result.text;
}

// Per-account daily usage protection. Supabase persists quotas across Render restarts;
// an in-memory fallback keeps the API usable before the optional 13.9.15 SQL migration.
const localAiUsage = new Map();
const AI_DAILY_LIMIT = Math.max(1, Math.min(80, Number(process.env.AI_DAILY_LIMIT || 80) || 80));
const AI_FEATURE_LIMITS = { tutor: 40, mcq: 20, theory: 20, voice: 20, audio: 10, web: 10 };
function utcDayKey() { return new Date().toISOString().slice(0,10); }
function localQuota(userId, feature) {
  const key = `${userId}:${utcDayKey()}`;
  let row = localAiUsage.get(key);
  if (!row) { row = { used: 0, features: {} }; localAiUsage.set(key, row); }
  const featureUsed = Number(row.features[feature] || 0);
  const featureLimit = AI_FEATURE_LIMITS[feature] || 20;
  if (row.used >= AI_DAILY_LIMIT || featureUsed >= featureLimit) return { allowed:false, used:row.used, dailyLimit:AI_DAILY_LIMIT, featureUsed, featureLimit, resetAt:new Date(Date.UTC(new Date().getUTCFullYear(),new Date().getUTCMonth(),new Date().getUTCDate()+1)).toISOString(), source:'memory' };
  row.used += 1; row.features[feature] = featureUsed + 1;
  if (localAiUsage.size > 10000) for (const k of localAiUsage.keys()) if (!k.endsWith(`:${utcDayKey()}`)) localAiUsage.delete(k);
  return { allowed:true, used:row.used, dailyLimit:AI_DAILY_LIMIT, remaining:Math.max(0,AI_DAILY_LIMIT-row.used), featureUsed:featureUsed+1, featureLimit, featureRemaining:Math.max(0,featureLimit-featureUsed-1), resetAt:new Date(Date.UTC(new Date().getUTCFullYear(),new Date().getUTCMonth(),new Date().getUTCDate()+1)).toISOString(), source:'memory' };
}
function aiQuota(feature) {
  return async (req,res,next) => {
    try {
      let quota = null;
      try {
        const db = userDb(req);
        const { data, error } = await db.rpc('consume_medpath_ai_quota', { p_feature:feature, p_daily_limit:AI_DAILY_LIMIT, p_feature_limit:AI_FEATURE_LIMITS[feature] || 20 });
        if (!error && data && typeof data === 'object') quota = { ...data, source:'supabase' };
      } catch {}
      if (!quota) quota = localQuota(req.user.id, feature);
      res.setHeader('X-MedPath-AI-Quota-Source', quota.source || 'unknown');
      if (Number.isFinite(Number(quota.remaining))) res.setHeader('X-MedPath-AI-Quota-Remaining', String(quota.remaining));
      if (!quota.allowed) return res.status(429).json({ error:'Your free AI request allowance for today has been reached. Your local notes and saved question banks remain available. Try again after the daily reset.', quota });
      req.aiQuota = quota;
      return next();
    } catch { return res.status(503).json({ error:'AI usage protection is temporarily unavailable. Please retry shortly.' }); }
  };
}

app.get('/api/ai/status', requireUser, (_req,res) => {
  const ai=getAIConfiguration();
  return res.json({ ...ai, dailyLimit:AI_DAILY_LIMIT, featureLimits:AI_FEATURE_LIMITS, features:{ tutor:true, mcq:true, theory:true, voice:true, audio:ai.provider==='gemini', documentImages:ai.provider==='gemini', cloudUsageTracking:Boolean(supabase) }, note:'AI availability and quotas depend on the provider free tier. No prompt, response, audio or attachment is stored by the AI usage counter.' });
});
app.get('/api/ai/usage', requireUser, async (req,res) => {
  try {
    const db=userDb(req); const {data,error}=await db.rpc('get_medpath_ai_usage');
    if (!error && data) return res.json({ ...data, dailyLimit:AI_DAILY_LIMIT, featureLimits:AI_FEATURE_LIMITS, source:'supabase' });
  } catch {}
  const row=localAiUsage.get(`${req.user.id}:${utcDayKey()}`) || {used:0,features:{}};
  return res.json({ used:row.used, features:row.features, date:utcDayKey(), dailyLimit:AI_DAILY_LIMIT, featureLimits:AI_FEATURE_LIMITS, source:'memory', note:'Apply the 13.9.15 SQL migration to keep daily usage counts across API restarts.' });
});

const schema = z.object({
  course: z.string().trim().min(2).max(24),
  section: z.string().trim().min(2).max(120),
  difficulty: z.enum(['Easy','Medium','Hard','Mixed']),
  count: z.number().int().min(1).max(5),
  instructions: z.string().trim().max(1000).optional().default(''),
  programme: z.string().trim().max(100).optional().default('Medicine & Surgery'),
  level: z.string().trim().max(30).optional().default('100 Level')
}).strict();

app.post('/api/questions/generate', requireUser, aiQuota('mcq'), async (req, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid course, section, difficulty or question count.' });
  if (!process.env.AI_API_KEY) return res.status(503).json({ error: 'Question generation is not configured by the service administrator.' });
  const { course, section, difficulty, count, instructions, programme, level } = parsed.data;
  const base = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.AI_MODEL || 'gpt-4o-mini';
  const prompt = `Create ${count} original university multiple-choice questions for ${programme}, ${level}, course ${course}, academic section ${section}. Difficulty: ${difficulty}. ${instructions}\nReturn ONLY valid JSON: {"questions":[{"question":"...","options":["...","...","...","..."],"answer":"A","explanation":"Detailed step-by-step explanation of the correct answer","whyOptionsWrong":{"A":"...","B":"...","C":"...","D":"..."},"keyConcept":"...","workedSolution":"..."}]}. Exactly four options per question, answer must be A/B/C/D. Explain the underlying principle in student-friendly detail, show every calculation step where relevant, explain why EACH incorrect option is wrong, and identify the concept to revise. Avoid ambiguity, do not invent syllabus facts, stay within the stated academic level and flag assumptions.`;
  try {
    const content = await generateAIText([ { role: 'system', content: 'You are a careful university assessment writer. Produce accurate, unambiguous educational questions.' }, { role: 'user', content: prompt } ],{temperature:0.35,maxTokens:Math.min(8192, 1200 + count * 850),jsonMode:true,timeout:85000});
    const parsedContent = JSON.parse(content || '{}');
    const questions = parsedContent.questions;
    if (!Array.isArray(questions) || questions.length !== count) throw new Error('Unexpected question count');
    const clean = questions.map(q => {
      if (typeof q.question !== 'string' || !Array.isArray(q.options) || q.options.length !== 4 || !['A','B','C','D'].includes(q.answer) || typeof q.explanation !== 'string') throw new Error('Invalid question shape');
      const why = {}; for (const k of ['A','B','C','D']) why[k] = String(q.whyOptionsWrong?.[k] || (k===q.answer ? 'This is the correct option.' : 'Review the explanation and compare this option with the correct principle.')).slice(0,1500);
      return { question: q.question.slice(0,3000), options: q.options.map(x => String(x).slice(0,1000)), answer: q.answer, explanation: q.explanation.slice(0,5000), detailedExplanation: String(q.explanation).slice(0,5000), whyOptionsWrong: why, keyConcept: String(q.keyConcept||section).slice(0,300), workedSolution: String(q.workedSolution||'').slice(0,3000), difficulty, source: 'AI-generated' };
    });
    res.json({ course, section, questions: clean, generatedAt: new Date().toISOString(), reviewRequired: true });
  } catch (err) {
    const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    console.error('[MCQ generation]', err?.message || err);
    const providerBusy = /high demand|overloaded|503|rate.?limit|quota/i.test(String(err?.message||''));
    res.status(timeout ? 504 : providerBusy ? 503 : 502).json({ error: timeout ? 'AI question generation timed out. Try 1ΓÇô5 questions, then increase the batch.' : providerBusy ? 'The AI provider is temporarily busy or its quota is exhausted. Wait briefly and retry.' : (err?.message === 'Unexpected question count' || err?.message === 'Invalid question shape' ? 'The AI returned an incomplete question set. Retry with a smaller batch.' : 'AI question generation failed. Check the backend AI model/key configuration and retry.') });
  }
});


const theoryQuestionSchema = z.object({
  programme: z.string().trim().min(2).max(100),
  level: z.string().trim().min(3).max(30),
  course: z.string().trim().min(2).max(100),
  topic: z.string().trim().min(2).max(160),
  questionType: z.enum(['Long-answer question','Short-answer question','Essay question','Clinical / case-based question']),
  count: z.number().int().min(1).max(5),
  instructions: z.string().trim().max(1000).optional().default('')
}).strict();

app.post('/api/questions/generate-theory', requireUser, aiQuota('theory'), async (req, res) => {
  const parsed = theoryQuestionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid programme, level, course, topic and theoretical question type.' });
  if (!process.env.AI_API_KEY) return res.status(503).json({ error: 'Question generation is not configured by the service administrator.' });
  const { programme, level, course, topic, questionType, count, instructions } = parsed.data;
  const prompt = `Create ${count} original university-level theoretical assessment questions for ${programme}, ${level}, course ${course}, topic ${topic}. Question format: ${questionType}. ${instructions}\nReturn ONLY valid JSON: {"questions":[{"question":"...","modelAnswer":"...","markingGuide":"...","keyPoints":["..."],"difficulty":"Medium"}]}. Questions must be clear, assess understanding rather than trivia, match the selected level and topic, and avoid invented institutional syllabus requirements. Give a complete model answer and a practical marking guide with marks/criteria where appropriate. For clinical/case-based questions use fictional educational cases only.`;
  try {
    const content = await generateAIText([
      { role: 'system', content: 'You are a careful university examiner and educator. Write accurate, fair, unambiguous theoretical assessment questions with reliable model answers and marking guidance.' },
      { role: 'user', content: prompt }
    ], { temperature: 0.35, maxTokens: Math.min(8192, 1600 + count * 1100), jsonMode: true, timeout: 85000 });
    const parsedContent = JSON.parse(content || '{}');
    if (!Array.isArray(parsedContent.questions) || parsedContent.questions.length !== count) throw new Error('Unexpected theory question count');
    const questions = parsedContent.questions.map(q => {
      if (typeof q.question !== 'string' || typeof q.modelAnswer !== 'string' || !q.question.trim() || !q.modelAnswer.trim()) throw new Error('Invalid theory question shape');
      return {
        question: q.question.slice(0, 5000), modelAnswer: q.modelAnswer.slice(0, 12000),
        markingGuide: String(q.markingGuide || '').slice(0, 6000),
        keyPoints: Array.isArray(q.keyPoints) ? q.keyPoints.map(x => String(x).slice(0, 500)).slice(0, 30) : [],
        difficulty: ['Easy','Medium','Hard'].includes(q.difficulty) ? q.difficulty : 'Medium',
        questionType, source: 'AI-generated theoretical question', reviewRequired: true
      };
    });
    res.json({ programme, level, course, topic, questions, generatedAt: new Date().toISOString(), reviewRequired: true });
  } catch (err) {
    const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    console.error('[Theory generation]', err?.message || err);
    const providerBusy = /high demand|overloaded|503|rate.?limit|quota/i.test(String(err?.message||''));
    res.status(timeout ? 504 : providerBusy ? 503 : 502).json({ error: timeout ? 'Theoretical question generation timed out. Try 1ΓÇô3 questions first.' : providerBusy ? 'The AI provider is temporarily busy or its quota is exhausted. Wait briefly and retry.' : (err?.message === 'Unexpected theory question count' || err?.message === 'Invalid theory question shape' ? 'The AI returned an incomplete theory set. Retry with a smaller batch.' : 'AI theoretical question generation failed. Check the backend AI model/key configuration and retry.') });
  }
});


// Web-grounded practice questions. Requires TAVILY_API_KEY in the server environment.
const webQuestionSchema = z.object({
  course: z.string().trim().min(2).max(24),
  section: z.string().trim().min(2).max(120),
  count: z.number().int().min(1).max(20).default(10),
  difficulty: z.enum(['Easy','Medium','Hard','Mixed']).default('Mixed')
}).strict();
app.post('/api/questions/search', requireUser, aiQuota('web'), async (req, res) => {
  const parsed = webQuestionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid course, topic and question count.' });
  if (!process.env.TAVILY_API_KEY) return res.status(503).json({ error: 'Web question search is not configured yet. Add TAVILY_API_KEY to the Render service environment, then redeploy.' });
  if (!process.env.AI_API_KEY) return res.status(503).json({ error: 'Question generation is not configured by the service administrator.' });
  const { course, section, count, difficulty } = parsed.data;
  try {
    const search = await fetch('https://api.tavily.com/search', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: process.env.TAVILY_API_KEY, query: `${course} ${section} introductory university study questions concepts explanations`, search_depth: 'advanced', max_results: 8, include_answer: false, include_raw_content: false }),
      signal: AbortSignal.timeout(25000)
    });
    if (!search.ok) throw new Error('Web search provider unavailable');
    const searchData = await search.json();
    const sources = (searchData.results || []).filter(x => x.url && x.content).slice(0, 8).map(x => ({ title: String(x.title || 'Web source').slice(0, 240), url: String(x.url).slice(0, 1000), content: String(x.content || '').slice(0, 3500) }));
    if (!sources.length) return res.status(404).json({ error: 'No useful web sources were found for this topic. Try a more specific topic name.' });
    const prompt = `Create ${count} original multiple-choice practice questions for ${course}, topic ${section}, introductory university 100-level. Difficulty: ${difficulty}. Use ONLY the factual material in the supplied web search results. Do not copy existing questions verbatim. If the sources do not support a fact, do not invent it. Every question must have exactly four options and one defensible correct answer. Include a clear explanation and attach one or more source URLs from the supplied list to each question. Return ONLY JSON: {"questions":[{"question":"...","options":["...","...","...","..."],"answer":"A","explanation":"...","difficulty":"Medium","sources":[{"title":"...","url":"https://..."}]}]}. Search results: ${JSON.stringify(sources)}`;
    const base = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
    const aiText=await generateAIText([{role:'system',content:'Create accurate educational assessment items grounded only in the supplied source excerpts. Never invent citations or claim sources say things they do not.'},{role:'user',content:prompt}],{temperature:0.2,maxTokens:Math.min(8192, 1200 + count * 850),jsonMode:true,timeout:85000});
    const obj = JSON.parse(aiText || '{}');
    if (!Array.isArray(obj.questions) || obj.questions.length !== count) throw new Error('Invalid question set');
    const allowed = new Map(sources.map(x => [x.url, { title: x.title, url: x.url }]));
    const questions = obj.questions.map(q => {
      if (typeof q.question !== 'string' || !Array.isArray(q.options) || q.options.length !== 4 || !['A','B','C','D'].includes(q.answer) || typeof q.explanation !== 'string') throw new Error('Invalid question');
      const refs = (Array.isArray(q.sources) ? q.sources : []).map(x => allowed.get(x.url)).filter(Boolean);
      if (!refs.length) throw new Error('Question missing a valid source');
      return { question: q.question.slice(0, 3000), options: q.options.map(x => String(x).slice(0, 1000)), answer: q.answer, explanation: q.explanation.slice(0, 5000), difficulty: ['Easy','Medium','Hard'].includes(q.difficulty) ? q.difficulty : 'Medium', sources: refs };
    });
    res.json({ course, section, questions, sources: sources.map(({title,url})=>({title,url})), generatedAt: new Date().toISOString(), reviewRequired: true, mode: 'web-grounded-original-questions' });
  } catch (err) {
    const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    res.status(timeout ? 504 : 502).json({ error: timeout ? 'Web search took too long. Try again with a smaller request.' : 'Could not create a valid source-referenced question set. Please retry.' });
  }
});


// Secure AI tutor endpoint used by Free Study and voice-aware tutor interfaces.
// The provider key is read only from server environment variables; it is never sent to the desktop client.
const tutorSchema = z.object({
  message: z.string().trim().min(1).max(20000),
  attachments: z.array(z.object({name:z.string().max(180),mimeType:z.enum(['image/png','image/jpeg','image/webp','image/gif','application/pdf','text/plain']),dataUrl:z.string().max(7_100_000).optional(),text:z.string().max(120000).optional()}).strict()).max(4).optional().default([]),
  systemInstruction: z.string().max(6000).optional().default('You are a careful university study tutor. Be accurate and state uncertainty.'),
  history: z.array(z.object({ role: z.enum(['user','assistant']), content: z.string().max(12000) })).max(20).optional().default([]),
  course: z.string().max(120).optional().default(''), topic: z.string().max(240).optional().default(''),
  programme: z.string().max(120).optional().default(''), level: z.string().max(40).optional().default(''),
  mode: z.enum(['explain','socratic','quiz','clinical','summarise','plan','diagnose']).optional().default('explain'), style:z.string().max(120).optional(),
  language: z.string().max(20).optional().default('en-NG'), originalTranscript: z.string().max(20000).optional(),
  detectMixedLanguages: z.boolean().optional().default(true), studyMode: z.boolean().optional().default(false),
  preserveAllDetails: z.boolean().optional().default(true), doNotTruncate: z.boolean().optional().default(true)
}).strict();
const tutorLimiter = rateLimit({ windowMs: 60_000, limit: 12, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many AI requests. Please wait a minute and try again.' } });
app.post('/api/tutor/chat', requireUser, tutorLimiter, aiQuota('tutor'), async (req, res) => {
  const parsed = tutorSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'The tutor request is invalid or too long. Shorten the request and try again.' });
  if (!process.env.AI_API_KEY) return res.status(503).json({ error: 'The AI tutor is not configured by the service administrator yet.' });
  const v = parsed.data;
  const totalAttachmentChars=v.attachments.reduce((n,a)=>n+(a.dataUrl?.length||a.text?.length||0),0);
  if(totalAttachmentChars>11_200_000)return res.status(413).json({error:'Attachments exceed the 8 MB combined limit.'});
  const providerName=(process.env.AI_PROVIDER||'openai').toLowerCase();
  const imageParts=[];const textParts=[];
  for(const a of v.attachments){if(a.text){textParts.push('\n\n[Attached file: '+a.name+']\n'+a.text);continue;}if(!a.dataUrl||!a.dataUrl.startsWith('data:'+a.mimeType+';base64,'))return res.status(400).json({error:'An attachment could not be validated.'});if(a.mimeType==='application/pdf'&&providerName!=='gemini')return res.status(400).json({error:'PDF understanding is currently supported when the MedPath AI provider is Gemini. You can attach text files or images with other providers.'});if(a.mimeType.startsWith('image/')||a.mimeType==='application/pdf')imageParts.push({type:'image_url',image_url:{url:a.dataUrl}});}
  const base = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const modeGuidance = {
    explain: 'Teach from foundations in small logical chunks. Define terms, explain mechanisms and use worked examples.',
    socratic: 'Guide discovery with one focused question at a time. Do not reveal the full solution before the student attempts it.',
    quiz: 'Ask exactly one question at a time. Wait for the answer; then mark it, explain why each option is right or wrong, and adapt.',
    clinical: 'Use fictional educational cases and transparent reasoning. Never present this as a substitute for supervised clinical decisions.',
    summarise: 'Organise supplied material while preserving all meaningful facts, technical terms, qualifiers and caveats. Do not silently omit content.',
    plan: 'Build a realistic flexible study schedule from the learnerâ€™s stated deadlines, topics and available time. Include active recall, spaced revision, breaks and progress checkpoints. Never invent a deadline or availability.',
    diagnose: 'Distinguish demonstrated knowledge gaps from guesses. Prioritise gaps and propose targeted diagnostic questions. Do not label the learner or overstate conclusions.'
  };
  const messages = [
    { role: 'system', content: v.systemInstruction + '\nSelected mode: ' + v.mode + '. Mode guidance: ' + modeGuidance[v.mode] + '\nEducational context: ' + [v.programme, v.level, v.course, v.topic].filter(Boolean).join(' Â· ') + '. Student input language: ' + v.language + '. Detect code-switching and interpret the full intended meaning. Do not fabricate sources, syllabus claims or official exam content. Preserve student meaning; explain uncertainty. Expand abbreviations on first use. Keep the response complete; if it must be continued, clearly say so rather than ending mid-explanation.' },
    ...v.history.slice(-8).map(m => ({ role: m.role, content: m.content })),
    { role: 'user', content: (imageParts.length?[{type:'text',text:v.message+textParts.join('\n')} ,...imageParts]:v.message+textParts.join('\n')) }
  ];
  try {
    const answer=await generateAIText(messages,{temperature:0.35,maxTokens:5000,timeout:75000});
    return res.json({ answer: answer.slice(0, 30000), configuredModel: getAIConfiguration().primaryModel, modelFallbackAvailable:getAIConfiguration().fallbackEnabled, provider:process.env.AI_PROVIDER||'gemini', generatedAt: new Date().toISOString(), reviewRequired: true });
  } catch (err) {
    const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    return res.status(timeout ? 504 : 502).json({ error: timeout ? 'The AI tutor took too long to respond. Try a shorter request.' : 'Could not reach the AI provider. Please try again.' });
  }
});

// Voice transcription repair and note organisation. Original student text is never overwritten server-side.
const voiceSchema=z.object({text:z.string().trim().min(1).max(24000),language:z.string().max(24).optional().default('auto'),languageMode:z.string().max(80).optional(),task:z.string().max(2000).optional(),preserveOriginal:z.boolean().optional(),preserveMeaning:z.boolean().optional(),preserveMedicalAndScientificTerms:z.boolean().optional(),doNotOmitDetails:z.boolean().optional()}).strict();
async function runVoiceCleanup(req,res,kind){
 const parsed=voiceSchema.safeParse(req.body); if(!parsed.success)return res.status(400).json({error:'Voice text must contain between 1 and 24,000 characters.'});
 const v=parsed.data; const system=kind==='tutor'
 ?'You are a multilingual speech-transcript repair assistant for a university student. Detect the language and code-switching. Infer likely speech recognition errors using context, especially medical, scientific and course terminology. Return a faithful corrected transcript, not a summary. Preserve every meaningful statement, example, qualifier, number, formula and question. Do not omit or shorten. If uncertain, retain the original wording and flag it in a separate uncertainty list. Output JSON with cleanedText and uncertainties.'
 :'You are a careful multilingual university note editor. Correct likely speech recognition errors and grammar, detect code-switching, preserve all meaningful information, technical terms, examples, numbers, formulas and caveats. Organise into readable paragraphs without summarising or deleting details. Return JSON with cleanedText and keyPoints; keyPoints must supplement, not replace, the full corrected text.';
 try{const text=await generateAIText([{role:'system',content:system+' Student language preference: '+v.language+'. Task: '+(v.task||'faithfully repair transcript')},{role:'user',content:v.text}],{temperature:0.1,maxTokens:6000,jsonMode:true,timeout:85000});const data=JSON.parse(text);const cleanedText=String(data.cleanedText||data.transcript||'').trim();if(!cleanedText)return res.status(502).json({error:'The voice service returned no corrected text. Your original transcript remains unchanged.'});return res.json({cleanedText,keyPoints:Array.isArray(data.keyPoints)?data.keyPoints.slice(0,30):[],uncertainties:Array.isArray(data.uncertainties)?data.uncertainties.slice(0,30):[],originalPreserved:true,reviewRequired:true});}
 catch(e){return res.status(e.name==='TimeoutError'?504:502).json({error:e.message||'Voice correction is temporarily unavailable. Your original text remains unchanged.'});}
}
// Secure push-to-talk transcription through the existing Gemini backend. Audio is never stored.
const audioTranscriptionSchema=z.object({audioBase64:z.string().min(100).max(8_500_000),mimeType:z.enum(['audio/webm','audio/webm;codecs=opus','audio/ogg','audio/ogg;codecs=opus','audio/mp4','audio/wav','audio/mpeg']),language:z.string().max(24).optional().default('auto'),kind:z.enum(['tutor','notes'])}).strict();
app.post('/api/tutor/transcribe-audio',requireUser,tutorLimiter,aiQuota('audio'),async(req,res)=>{
 const parsed=audioTranscriptionSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:'Audio is invalid or too large. Record a shorter voice message and try again.'});
 if((process.env.AI_PROVIDER||'').toLowerCase()!=='gemini')return res.status(503).json({error:'Audio transcription currently requires the configured Gemini AI provider.'});
 if(!process.env.AI_API_KEY)return res.status(503).json({error:'AI transcription is not configured.'});
 try{
  const {audioBase64,mimeType,language,kind}=parsed.data;
  const prompt=kind==='notes'?'Transcribe this student dictation accurately and completely. Preserve every meaningful detail, technical term, number, equation, and the speakerâ€™s original language. Do not summarise, omit, or invent. If speech mixes languages, preserve the mixed-language wording. Return only the transcript.':'Transcribe this studentâ€™s spoken message accurately and completely. Preserve the intended meaning, technical and medical terms, numbers, and the original language. Do not summarise, omit, or invent. If speech mixes languages, preserve the mixed-language wording. Return only the transcript.';
  const result=await transcribeGeminiAudio({audioBase64,mimeType,prompt,language:language||'auto',timeout:90000});
  return res.json({transcript:result.transcript,language:language||'auto',model:result.model,temporary:true});
 }catch(e){return res.status(e.status||502).json({error:e.message||'Audio transcription failed. Please try again.'});}
});
app.post('/api/tutor/voice-understand',requireUser,tutorLimiter,aiQuota('voice'),(req,res)=>runVoiceCleanup(req,res,'tutor'));
app.post('/api/tutor/clean-notes',requireUser,tutorLimiter,aiQuota('voice'),(req,res)=>runVoiceCleanup(req,res,'notes'));

// Per-account cloud storage. RLS in supabase/schema.sql is the final access boundary.
const syncSchema = z.object({ bucket: z.enum(['study-data','profile','preferences']), data: z.unknown() }).strict();
function userDb(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession:false, autoRefreshToken:false } });
}
app.get('/api/sync', requireUser, async (req,res) => {
  const bucket = String(req.query.bucket || 'study-data');
  if (!['study-data','profile','preferences'].includes(bucket)) return res.status(400).json({error:'Invalid sync bucket.'});
  try { const db=userDb(req); const {data,error}=await db.from('user_sync_data').select('bucket,payload,updated_at').eq('user_id',req.user.id).eq('bucket',bucket).maybeSingle(); if(error) throw error; return res.json({record:data||null}); }
  catch { return res.status(503).json({error:'Cloud database unavailable. Check that the database schema has been installed.'}); }
});
app.put('/api/sync', requireUser, async (req,res) => {
  const parsed=syncSchema.safeParse(req.body); if(!parsed.success) return res.status(400).json({error:'Invalid sync payload.'});
  const raw=JSON.stringify(parsed.data.data); if(raw.length>1_500_000) return res.status(413).json({error:'This data set is too large to sync in one request.'});
  try { const db=userDb(req); const row={user_id:req.user.id,bucket:parsed.data.bucket,payload:parsed.data.data,updated_at:new Date().toISOString()}; const {data,error}=await db.from('user_sync_data').upsert(row,{onConflict:'user_id,bucket'}).select('bucket,updated_at').single(); if(error) throw error; return res.json({saved:true,record:data}); }
  catch { return res.status(503).json({error:'Cloud save failed. Confirm the Supabase SQL schema and Row Level Security policies are installed.'}); }
});


// Full application cloud sync: one owner-scoped, revisioned snapshot covers profile, programme
// workspaces, courses, notes, planner, revision, study progress, CBT history and local gradebooks.
const appStateSaveSchema=z.object({expectedRevision:z.number().int().min(0).max(2000000000),payload:z.object({schemaVersion:z.number().int().min(1).max(10),records:z.record(z.string().max(200),z.string().max(8_000_000))}).strict()}).strict();
app.get('/api/sync/state',requireUser,async(req,res)=>{
 try{const db=userDb(req);const {data,error}=await db.from('user_app_state').select('payload,revision,updated_at').eq('user_id',req.user.id).maybeSingle();if(error)throw error;return res.json({payload:data?.payload||null,revision:data?.revision||0,updatedAt:data?.updated_at||null});}
 catch{return res.status(503).json({error:'Cloud application storage is unavailable. Apply the 13.9 database migration.'});}
});
app.put('/api/sync/state',requireUser,async(req,res)=>{
 const parsed=appStateSaveSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:'Invalid cloud backup structure.'});
 const bytes=Buffer.byteLength(JSON.stringify(parsed.data.payload),'utf8');if(bytes>5_000_000)return res.status(413).json({error:'The application backup exceeds the 5 MB per-save limit. Export a local backup and remove unusually large items.'});
 try{const db=userDb(req);const {data,error}=await db.rpc('save_user_app_state',{p_payload:parsed.data.payload,p_expected_revision:parsed.data.expectedRevision});if(error){if(String(error.message||'').includes('APP_STATE_REVISION_CONFLICT'))return res.status(409).json({error:'Your cloud backup changed on another device. Download the latest copy before saving.',conflict:true});throw error;}const saved=Array.isArray(data)?data[0]:data;return res.json({saved:true,revision:saved?.revision||parsed.data.expectedRevision+1,updatedAt:saved?.updated_at||new Date().toISOString(),bytes});}
 catch{return res.status(503).json({error:'Cloud save failed. Confirm the 13.9 SQL migration and Supabase configuration.'});}
});

// Secure, per-student academic gradebook cloud storage.
// One versioned snapshot per programme + academic level keeps a save atomic;
// the SQL RPC performs optimistic concurrency control and relies on Supabase RLS.
const gradebookQuerySchema = z.object({
  programmeKey: z.string().trim().min(1).max(64).regex(/^[a-z0-9][a-z0-9_-]*$/i),
  level: z.string().trim().min(1).max(40)
}).strict();
const gradebookSaveSchema = z.object({
  expectedRevision: z.number().int().min(0).max(2_000_000_000),
  gradebook: z.unknown()
}).strict();
app.get('/api/gradebook', requireUser, async (req,res) => {
  const parsed=gradebookQuerySchema.safeParse(req.query);
  if(!parsed.success) return res.status(400).json({error:'Provide a valid programmeKey and academic level.'});
  try {
    const db=userDb(req);
    const {data,error}=await db.from('user_academic_gradebooks')
      .select('programme_key,programme_name,academic_level,payload,revision,updated_at')
      .eq('user_id',req.user.id).eq('programme_key',parsed.data.programmeKey)
      .eq('academic_level',parsed.data.level).maybeSingle();
    if(error) throw error;
    return res.json({gradebook:data?.payload||null,revision:data?.revision||0,updatedAt:data?.updated_at||null,summary:calculateAcademicSummary(data?.payload?.records||[])});
  } catch {
    return res.status(503).json({error:'Gradebook cloud storage is unavailable. Apply the MedPath 13.8 Supabase SQL migration and check your connection.'});
  }
});
app.get('/api/gradebook/summary', requireUser, async (req,res) => {
  const programmeKey=String(req.query.programmeKey||'').trim();
  if(!/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(programmeKey)) return res.status(400).json({error:'Provide a valid programmeKey.'});
  try {
    const db=userDb(req);
    const {data,error}=await db.from('user_academic_gradebooks')
      .select('academic_level,payload,revision,updated_at')
      .eq('user_id',req.user.id).eq('programme_key',programmeKey);
    if(error) throw error;
    const all=(data||[]).flatMap(row=>(row.payload?.records||[]).map(r=>({...r,academicLevel:row.academic_level})));
    return res.json({programmeKey,levels:(data||[]).map(row=>({level:row.academic_level,revision:row.revision,updatedAt:row.updated_at})),summary:calculateAcademicSummary(all)});
  } catch {
    return res.status(503).json({error:'Academic summary is unavailable. Confirm the 13.8 database migration and session.'});
  }
});

app.put('/api/gradebook', requireUser, async (req,res) => {
  const parsed=gradebookSaveSchema.safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:'Invalid gradebook save request.'});
  let clean;
  try { clean=validateGradebook(parsed.data.gradebook); }
  catch(error) { return res.status(422).json({error:error.message||'The gradebook data failed validation.'}); }
  try {
    const db=userDb(req);
    const {data,error}=await db.rpc('save_user_academic_gradebook',{
      p_programme_key:clean.programmeKey,
      p_programme_name:clean.programmeName,
      p_academic_level:clean.level,
      p_payload:{bands:clean.bands,records:clean.records},
      p_expected_revision:parsed.data.expectedRevision
    });
    if(error) {
      if(String(error.message||'').includes('GRADEBOOK_REVISION_CONFLICT')) return res.status(409).json({error:'This gradebook changed on another device. Download the latest copy before saving again.',conflict:true});
      if(String(error.message||'').includes('GRADEBOOK_AUTH_REQUIRED')) return res.status(401).json({error:'Sign in again to save this gradebook.'});
      throw error;
    }
    const saved=Array.isArray(data)?data[0]:data;
    return res.json({saved:true,revision:saved?.revision||parsed.data.expectedRevision+1,updatedAt:saved?.updated_at||new Date().toISOString(),gradebook:{bands:clean.bands,records:clean.records},summary:calculateAcademicSummary(clean.records)});
  } catch {
    return res.status(503).json({error:'Gradebook cloud save failed. Confirm the 13.8 SQL migration is installed and your Supabase session is valid.'});
  }
});

app.listen(port, '0.0.0.0', () => console.log(`MedPath Learning 13.9.29 API listening on ${port}; ${missing.length ? 'Missing configuration: '+missing.join(', ') : 'Supabase configuration present'}; AI provider: ${(process.env.AI_PROVIDER||'gemini')}; free daily limit: ${AI_DAILY_LIMIT}`));
