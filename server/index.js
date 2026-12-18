import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { buildProgrammeSystemContext, resolveProgrammeProfile } from './programme-profiles.js';
import { validateGradebook, calculateAcademicSummary } from './gradebook-core.js';
import { generateAIText as callAIProvider, getAIConfiguration, transcribeAI } from './ai-service.js';
import { normalizeAuthPayload } from './auth-session.js';
import curriculumRegistry from '../programme-curriculum.js';
import professionalExamConfig from '../professional-exam-config.js';
import diagramRenderer from '../diagram-renderer.js';
import { generatePhotorealisticImage, getImageGenerationStatus } from './image-generation.js';
import { validateImageAnnotations } from './image-annotations.js';
import { getTavilyStatus, searchTavilyImages } from './tavily-search.js';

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

app.get('/api/health', (_req, res) => { const ai=getAIConfiguration(); const tavily=getTavilyStatus(); res.json({ service: 'MedPath Learning Network API', status: 'healthy', version: '14.3.11', photorealisticImageGeneration: getImageGenerationStatus(), authConfigured: Boolean(supabase), aiConfigured: ai.configured, aiProvider: ai.provider, aiModel: ai.primaryModel, aiFallbackEnabled: ai.fallbackEnabled, aiProviders: ai.providers, aiFeatureRoutes: ai.featureRoutes, aiFreeTierOnlyMode: ai.freeTierOnlyMode, researchSearch: { ...tavily, apiKeyPresent: tavily.apiKeyPresent }, visualRoutes: { generateDiagram: true, generateImage: true, imageStatus: true, annotateImage: true, searchImages: true }, cloudSyncConfigured: Boolean(supabase), gradebookCloudConfigured: Boolean(supabase), timestamp: new Date().toISOString() }); });

// Supabase Auth proxy: credentials travel only over HTTPS to this API and Supabase.
// The desktop/web client receives short-lived access and refresh tokens, never provider secrets.
const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 12, standardHeaders: 'draft-7', legacyHeaders: false });
const refreshLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false });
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
app.post('/api/auth/login', authLimiter, async (req,res) => {
  const parsed=authBody.safeParse(req.body); if(!parsed.success) return res.status(400).json({error:'Enter a valid email and password.'});
  try {
    const data=await supabaseAuthCall('token?grant_type=password',parsed.data);
    const normalized=normalizeAuthPayload(data);
    if(!normalized.user || !normalized.session.access_token || !normalized.session.refresh_token.trim()) {
      // Never return an apparently successful but non-persistent login response.
      return res.status(502).json({code:'incomplete_auth_response',error:'The account provider did not return a complete sign-in session. No new session was saved; please retry shortly.'});
    }
    return res.set('Cache-Control','no-store').json(normalized);
  } catch(e){return res.status(e.status===400||e.status===401?401:503).json({error:e.message||'Sign-in failed.'});}
});
app.post('/api/auth/refresh', refreshLimiter, async (req,res) => {
  const token=String(req.body?.refresh_token||'').trim(); if(!token||token.length>4096)return res.status(400).json({error:'A valid refresh token is required.'});
  try { const data=await supabaseAuthCall('token?grant_type=refresh_token',{refresh_token:token}); const normalized=normalizeAuthPayload(data); if(!normalized.session.access_token||!normalized.session.refresh_token.trim())return res.status(502).json({code:'incomplete_auth_response',error:'The account provider returned incomplete renewal data. The previous session has been retained.'}); return res.set('Cache-Control','no-store').json(normalized); }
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

async function generateAIText(messages, options = {}, req = null) {
  const providerOptions = req ? { ...options, beforeProviderCall: (provider, model) => consumeProviderQuota(req, provider, model) } : options;
  const result = await callAIProvider(messages, providerOptions);
  return result;
}


// Per-account daily usage protection. Supabase persists quotas across Render restarts;
// an in-memory fallback keeps the API usable before the optional 13.9.15 SQL migration.
const localAiUsage = new Map();
const AI_DAILY_LIMIT = Math.max(1, Math.min(80, Number(process.env.AI_DAILY_LIMIT || 80) || 80));
const AI_FEATURE_LIMITS = { tutor: 40, mcq: 20, theory: 20, voice: 20, audio: 10, web: 10, 'professional-exams': 10, diagrams: 10 };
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
const localProviderUsage = new Map();
const AI_PROVIDER_DAILY_LIMITS = {
  cloudflare: Math.max(1, Math.min(25, Number(process.env.AI_CLOUDFLARE_DAILY_LIMIT || 25) || 25)),
  groq: Math.max(1, Math.min(80, Number(process.env.AI_GROQ_DAILY_LIMIT || 80) || 80)),
  gemini: Math.max(1, Math.min(20, Number(process.env.AI_GEMINI_DAILY_LIMIT || 20) || 20)),
  tavily: Math.max(1, Math.min(50, Number(process.env.AI_TAVILY_DAILY_LIMIT || 50) || 50)),
};
function localProviderQuota(provider) {
  const key = `${provider}:${utcDayKey()}`;
  const used = Number(localProviderUsage.get(key) || 0);
  const limit = AI_PROVIDER_DAILY_LIMITS[provider] || 1;
  if (used >= limit) return { allowed:false, provider, used, dailyLimit:limit, source:'memory' };
  localProviderUsage.set(key, used + 1);
  if (localProviderUsage.size > 1000) for (const oldKey of localProviderUsage.keys()) if (!oldKey.endsWith(`:${utcDayKey()}`)) localProviderUsage.delete(oldKey);
  return { allowed:true, provider, used:used + 1, dailyLimit:limit, remaining:Math.max(0,limit-used-1), source:'memory' };
}
async function consumeProviderQuota(req, provider) {
  if (!Object.hasOwn(AI_PROVIDER_DAILY_LIMITS, provider)) return { allowed:false, provider, reason:'Provider is not approved.' };
  const limit = AI_PROVIDER_DAILY_LIMITS[provider];
  if (supabase) {
    try {
      const db = userDb(req);
      const { data, error } = await db.rpc('consume_medpath_ai_provider_quota', { p_provider:provider, p_daily_limit:limit });
      if (!error && data && typeof data === 'object') return { ...data, provider, source:'supabase' };
    } catch {}
  }
  return localProviderQuota(provider);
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
  return res.json({ ...ai, dailyLimit:AI_DAILY_LIMIT, featureLimits:AI_FEATURE_LIMITS, features:{ ...ai.features, professionalExams:ai.featureRoutes['professional-exams']?.length>0, diagrams:ai.featureRoutes.diagrams?.length>0, cloudUsageTracking:Boolean(supabase) }, providerDailyLimits:AI_PROVIDER_DAILY_LIMITS, note:'AI requests use only administrator-confirmed free-tier direct providers. MedPath does not automatically route to paid providers. Provider quotas and account terms still apply. Apply supabase/medpath_14_3_2_provider_quota.sql to persist shared provider caps across server restarts.' });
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
  course: z.string().trim().min(2).max(100),
  courseCode: z.string().trim().max(40).optional().default(''),
  courseName: z.string().trim().max(140).optional().default(''),
  semester: z.string().trim().max(80).optional().default(''),
  courseOutline: z.string().trim().max(6000).optional().default(''),
  section: z.string().trim().min(2).max(160),
  difficulty: z.enum(['Easy','Medium','Hard','Mixed']),
  count: z.number().int().min(1).max(5),
  instructions: z.string().trim().max(1000).optional().default(''),
  programme: z.string().trim().max(100).optional().default('Medicine & Surgery'),
  level: z.string().trim().max(30).optional().default('100 Level')
}).strict();

app.post('/api/questions/generate', requireUser, aiQuota('mcq'), async (req, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid course, section, difficulty or question count.' });
  if (!getAIConfiguration().features.mcq) return res.status(503).json({ error: 'No approved free-tier question-generation provider is configured. Your request has not been sent to a paid provider.' });
  const { course, courseCode, courseName, semester, courseOutline, section, difficulty, count, instructions, programme, level } = parsed.data;
  const programmeProfile = resolveProgrammeProfile(programme);
  if (!programmeProfile) return res.status(400).json({ error: 'Select a supported MedPath programme before generating questions.' });
  const curriculumCheck = curriculumRegistry.validateProgrammeCourse({ programme:programmeProfile.id, level, course:courseCode||course, courseCode:courseCode||course, courseName, semester, courseOutline });
  if (!curriculumCheck.valid) return res.status(400).json({ error:curriculumCheck.reason, curriculumStatus:curriculumCheck.curriculum?.curriculumStatus||'unavailable' });
  const resolvedCourse = curriculumCheck.course;
  const programmeContext = buildProgrammeSystemContext({ programme:programmeProfile.id, level, semester:resolvedCourse.semester||semester, course:`${resolvedCourse.code} â€” ${resolvedCourse.name}`, topic:section, objectives:courseOutline });
  const prompt = `Create ${count} original university multiple-choice questions for ${programmeProfile.name}, ${level}, semester ${resolvedCourse.semester||semester||'not supplied'}, course ${resolvedCourse.code} â€” ${resolvedCourse.name}, topic ${section}. Difficulty: ${difficulty}.\nCURRICULUM PROVENANCE: ${curriculumCheck.sourceLabel}. Catalogue status: ${curriculumCheck.curriculumStatus}. Current official course list verified: ${curriculumCheck.currentCourseListVerified}. Course outline supplied: ${courseOutline?'yes':'no'}. ${courseOutline?`Use this approved course outline as the controlling scope: ${courseOutline}`:'The selected catalogue is provisional or historical. Generate only general discipline-level questions on the requested topic; do not claim this is confirmed current IUO syllabus coverage.'}\nBefore generating, assess whether the requested topic belongs to the selected course and academic level. If it is clearly outside scope or the context is insufficient, return scopeStatus as out_of_scope or needs_outline, explain why, and return an empty questions array. Do not silently substitute another course or level. ${instructions}\nReturn ONLY valid JSON: {"scopeStatus":"in_scope|out_of_scope|needs_outline","scopeReason":"brief rationale","questions":[{"question":"...","options":["...","...","...","..."],"answer":"A","explanation":"Detailed step-by-step explanation of the correct answer","whyOptionsWrong":{"A":"...","B":"...","C":"...","D":"..."},"keyConcept":"...","workedSolution":"..."}]}. Exactly four options per question, answer must be A/B/C/D. Explain the underlying principle in student-friendly detail, show every calculation step where relevant, explain why EACH incorrect option is wrong, and identify the concept to revise. Avoid ambiguity and never invent official course objectives or examination requirements.`;
  try {
    const content = await generateAIText([ { role: 'system', content: programmeContext+'\n\nYou are also a careful university assessment writer. Enforce the selected programme, level, course and syllabus provenance before writing.' }, { role: 'user', content: prompt } ],{temperature:0.25,maxTokens:Math.min(8192, 1600 + count * 900),jsonMode:true,timeout:85000,feature:'question-generation',validateResponse:raw=>{const obj=JSON.parse(raw||'{}');if(!['in_scope','out_of_scope','needs_outline'].includes(obj.scopeStatus))throw new Error('The question provider omitted a valid curriculum scope decision.');if(obj.scopeStatus==='in_scope'){if(!Array.isArray(obj.questions)||obj.questions.length!==count)throw new Error('Unexpected question count.');for(const q of obj.questions){if(typeof q.question!=='string'||!Array.isArray(q.options)||q.options.length!==4||!['A','B','C','D'].includes(q.answer)||typeof q.explanation!=='string')throw new Error('Invalid question shape.');}}else if(Array.isArray(obj.questions)&&obj.questions.length)throw new Error('Out-of-scope response must not contain questions.');return obj;}},req);
    const parsedContent = content.validated || JSON.parse(content.text || '{}');
    if (parsedContent.scopeStatus !== 'in_scope') return res.status(422).json({ error: String(parsedContent.scopeReason||'The requested topic could not be confirmed as appropriate for this course and level. Add the approved course outline or choose a course topic.'), scopeStatus:parsedContent.scopeStatus||'needs_outline', curriculumStatus:curriculumCheck.curriculumStatus });
    const questions = parsedContent.questions;
    if (!Array.isArray(questions) || questions.length !== count) throw new Error('Unexpected question count');
    const clean = questions.map(q => {
      if (typeof q.question !== 'string' || !Array.isArray(q.options) || q.options.length !== 4 || !['A','B','C','D'].includes(q.answer) || typeof q.explanation !== 'string') throw new Error('Invalid question shape');
      const why = {}; for (const k of ['A','B','C','D']) why[k] = String(q.whyOptionsWrong?.[k] || (k===q.answer ? 'This is the correct option.' : 'Review the explanation and compare this option with the correct principle.')).slice(0,1500);
      return { question: q.question.slice(0,3000), options: q.options.map(x => String(x).slice(0,1000)), answer: q.answer, explanation: q.explanation.slice(0,5000), detailedExplanation: String(q.explanation).slice(0,5000), whyOptionsWrong: why, keyConcept: String(q.keyConcept||section).slice(0,300), workedSolution: String(q.workedSolution||'').slice(0,3000), difficulty, source: 'AI-generated', programme:programmeProfile.id, level, courseCode:resolvedCourse.code, courseName:resolvedCourse.name, semester:resolvedCourse.semester, curriculumStatus:curriculumCheck.curriculumStatus, curriculumSource:curriculumCheck.sourceLabel, syllabusReviewRequired:!courseOutline };
    });
    res.json({ course:resolvedCourse.code, courseName:resolvedCourse.name, semester:resolvedCourse.semester, section, questions: clean, curriculumValidation:{ status:curriculumCheck.curriculumStatus, sourceLabel:curriculumCheck.sourceLabel, currentCourseListVerified:curriculumCheck.currentCourseListVerified, scopeStatus:'in_scope', outlineSupplied:Boolean(courseOutline) }, generatedAt: new Date().toISOString(), reviewRequired: true });
  } catch (err) {
    const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    console.error('[MCQ generation]', err?.message || err);
    const providerBusy = /high demand|overloaded|503|rate.?limit|quota/i.test(String(err?.message||''));
    res.status(timeout ? 504 : providerBusy ? 503 : 502).json({ error: timeout ? 'AI question generation timed out. Try 1â€“5 questions, then increase the batch.' : providerBusy ? 'The AI provider is temporarily busy or its quota is exhausted. Wait briefly and retry.' : (err?.message === 'Unexpected question count' || err?.message === 'Invalid question shape' ? 'The AI returned an incomplete question set. Retry with a smaller batch.' : ('AI question generation failed: '+String(err?.message||'unknown provider error').replace(/https?:\/\/[^\s]+/g,'[provider URL]').slice(0,220)+' Check the backend AI model/key configuration and retry.')) });
  }
});


const theoryQuestionSchema = z.object({
  programme: z.string().trim().min(2).max(100),
  level: z.string().trim().min(3).max(30),
  course: z.string().trim().min(2).max(100),
  courseCode: z.string().trim().max(40).optional().default(''),
  courseName: z.string().trim().max(140).optional().default(''),
  semester: z.string().trim().max(80).optional().default(''),
  courseOutline: z.string().trim().max(6000).optional().default(''),
  topic: z.string().trim().min(2).max(160),
  questionType: z.enum(['Long-answer question','Short-answer question','Essay question','Clinical / case-based question']),
  count: z.number().int().min(1).max(5),
  instructions: z.string().trim().max(1000).optional().default('')
}).strict();

app.post('/api/questions/generate-theory', requireUser, aiQuota('theory'), async (req, res) => {
  const parsed = theoryQuestionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid programme, level, course, topic and theoretical question type.' });
  if (!getAIConfiguration().features.theory) return res.status(503).json({ error: 'No approved free-tier question-generation provider is configured. Your request has not been sent to a paid provider.' });
  const { programme, level, course, courseCode, courseName, semester, courseOutline, topic, questionType, count, instructions } = parsed.data;
  const programmeProfile = resolveProgrammeProfile(programme);
  if (!programmeProfile) return res.status(400).json({ error:'Select a supported MedPath programme before generating theory questions.' });
  const curriculumCheck = curriculumRegistry.validateProgrammeCourse({ programme:programmeProfile.id, level, course:courseCode||course, courseCode:courseCode||course, courseName, semester, courseOutline });
  if (!curriculumCheck.valid) return res.status(400).json({ error:curriculumCheck.reason, curriculumStatus:curriculumCheck.curriculum?.curriculumStatus||'unavailable' });
  const resolvedCourse=curriculumCheck.course;
  const programmeContext=buildProgrammeSystemContext({ programme:programmeProfile.id, level, semester:resolvedCourse.semester||semester, course:`${resolvedCourse.code} â€” ${resolvedCourse.name}`, topic, objectives:courseOutline });
  const prompt = `Create ${count} original theoretical assessment questions for ${programmeProfile.name}, ${level}, ${resolvedCourse.code} â€” ${resolvedCourse.name}, topic ${topic}. Format: ${questionType}. CURRICULUM PROVENANCE: ${curriculumCheck.sourceLabel}. Status: ${curriculumCheck.curriculumStatus}. Current official course list verified: ${curriculumCheck.currentCourseListVerified}. ${courseOutline?`Use this approved course outline as the controlling scope: ${courseOutline}`:'The catalogue is provisional or historical. Do not claim current official IUO syllabus coverage.'} Before writing, check whether the topic fits the selected course and level. If it is clearly out of scope or context is insufficient, return scopeStatus out_of_scope or needs_outline with no questions. ${instructions}\nReturn ONLY valid JSON: {"scopeStatus":"in_scope|out_of_scope|needs_outline","scopeReason":"brief rationale","questions":[{"question":"...","modelAnswer":"...","markingGuide":"...","keyPoints":["..."],"difficulty":"Medium"}]}. Questions must be clear, match the selected programme and level, avoid invented institutional requirements, give a complete model answer and practical marking guide. For clinical/case-based questions use fictional educational cases only.`;
  try {
    const content = await generateAIText([
      { role: 'system', content: programmeContext+'\n\nYou are a careful programme-specific university examiner. Enforce course and level scope before writing.' },
      { role: 'user', content: prompt }
    ], { temperature: 0.25, maxTokens: Math.min(8192, 1800 + count * 1100), jsonMode: true, timeout: 85000, feature: 'question-generation', validateResponse:raw=>{const obj=JSON.parse(raw||'{}');if(!['in_scope','out_of_scope','needs_outline'].includes(obj.scopeStatus))throw new Error('The theory provider omitted a valid curriculum scope decision.');if(obj.scopeStatus==='in_scope'){if(!Array.isArray(obj.questions)||obj.questions.length!==count)throw new Error('Unexpected theory question count.');for(const q of obj.questions){if(typeof q.question!=='string'||!q.question.trim()||typeof q.modelAnswer!=='string'||!q.modelAnswer.trim()||typeof q.markingGuide!=='string'||!q.markingGuide.trim())throw new Error('Invalid theory question shape.');}}else if(Array.isArray(obj.questions)&&obj.questions.length)throw new Error('Out-of-scope response must not contain theory questions.');return obj;} }, req);
    const parsedContent = content.validated || JSON.parse(content.text || '{}');
    if (parsedContent.scopeStatus !== 'in_scope') return res.status(422).json({ error:String(parsedContent.scopeReason||'The requested topic could not be confirmed as appropriate for this course and level.'), scopeStatus:parsedContent.scopeStatus||'needs_outline', curriculumStatus:curriculumCheck.curriculumStatus });
    if (!Array.isArray(parsedContent.questions) || parsedContent.questions.length !== count) throw new Error('Unexpected theory question count');
    const questions = parsedContent.questions.map(q => {
      if (typeof q.question !== 'string' || typeof q.modelAnswer !== 'string' || !q.question.trim() || !q.modelAnswer.trim()) throw new Error('Invalid theory question shape');
      return {
        programme:programmeProfile.id, level, courseCode:resolvedCourse.code, courseName:resolvedCourse.name, semester:resolvedCourse.semester, curriculumStatus:curriculumCheck.curriculumStatus, curriculumSource:curriculumCheck.sourceLabel, syllabusReviewRequired:!courseOutline,
        question: q.question.slice(0, 5000), modelAnswer: q.modelAnswer.slice(0, 12000),
        markingGuide: String(q.markingGuide || '').slice(0, 6000),
        keyPoints: Array.isArray(q.keyPoints) ? q.keyPoints.map(x => String(x).slice(0, 500)).slice(0, 30) : [],
        difficulty: ['Easy','Medium','Hard'].includes(q.difficulty) ? q.difficulty : 'Medium',
        questionType, source: 'AI-generated theoretical question', reviewRequired: true
      };
    });
    res.json({ programme:programmeProfile.id, level, course:resolvedCourse.code, courseName:resolvedCourse.name, semester:resolvedCourse.semester, topic, questions, curriculumValidation:{status:curriculumCheck.curriculumStatus,sourceLabel:curriculumCheck.sourceLabel,currentCourseListVerified:curriculumCheck.currentCourseListVerified,scopeStatus:'in_scope',outlineSupplied:Boolean(courseOutline)}, generatedAt: new Date().toISOString(), reviewRequired: true });
  } catch (err) {
    const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    console.error('[Theory generation]', err?.message || err);
    const providerBusy = /high demand|overloaded|503|rate.?limit|quota/i.test(String(err?.message||''));
    res.status(timeout ? 504 : providerBusy ? 503 : 502).json({ error: timeout ? 'Theoretical question generation timed out. Try 1â€“3 questions first.' : providerBusy ? 'The AI provider is temporarily busy or its quota is exhausted. Wait briefly and retry.' : (err?.message === 'Unexpected theory question count' || err?.message === 'Invalid theory question shape' ? 'The AI returned an incomplete theory set. Retry with a smaller batch.' : ('AI theoretical question generation failed: '+String(err?.message||'unknown provider error').replace(/https?:\/\/[^\s]+/g,'[provider URL]').slice(0,220)+' Check the backend AI model/key configuration and retry.')) });
  }
});


// Web-grounded practice questions. Requires TAVILY_API_KEY in the server environment.
const webQuestionSchema = z.object({
  programme: z.string().trim().min(2).max(100),
  level: z.string().trim().min(3).max(30),
  course: z.string().trim().min(2).max(100),
  courseCode: z.string().trim().max(40).optional().default(''),
  courseName: z.string().trim().max(140).optional().default(''),
  semester: z.string().trim().max(80).optional().default(''),
  courseOutline: z.string().trim().max(6000).optional().default(''),
  section: z.string().trim().min(2).max(160),
  count: z.number().int().min(1).max(20).default(10),
  difficulty: z.enum(['Easy','Medium','Hard','Mixed']).default('Mixed')
}).strict();
app.post('/api/questions/search', requireUser, aiQuota('web'), async (req, res) => {
  const parsed = webQuestionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid course, topic and question count.' });
  if (!process.env.TAVILY_API_KEY || String(process.env.TAVILY_FREE_TIER_CONFIRMED||'').toLowerCase()!=='true') return res.status(503).json({ error: 'Web question search is disabled until the administrator confirms an eligible free-tier search account. No paid search service will be used.' });
  if (!getAIConfiguration().featureRoutes['academic-research']?.length) return res.status(503).json({ error: 'No approved free-tier academic research provider is configured. Your request has not been sent to a paid provider.' });
  const { programme, level, course, courseCode, courseName, semester, courseOutline, section, count, difficulty } = parsed.data;
  const programmeProfile=resolveProgrammeProfile(programme);
  if(!programmeProfile)return res.status(400).json({error:'Select a supported MedPath programme before searching for questions.'});
  const curriculumCheck=curriculumRegistry.validateProgrammeCourse({programme:programmeProfile.id,level,course:courseCode||course,courseCode:courseCode||course,courseName,semester,courseOutline});
  if(!curriculumCheck.valid)return res.status(400).json({error:curriculumCheck.reason,curriculumStatus:curriculumCheck.curriculum?.curriculumStatus||'unavailable'});
  const resolvedCourse=curriculumCheck.course;
  const programmeContext=buildProgrammeSystemContext({programme:programmeProfile.id,level,semester:resolvedCourse.semester||semester,course:`${resolvedCourse.code} â€” ${resolvedCourse.name}`,topic:section,objectives:courseOutline});
  try {
    const search = await fetch('https://api.tavily.com/search', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: process.env.TAVILY_API_KEY, query: `${programmeProfile.name} ${level} ${resolvedCourse.name} ${section} university course concepts learning objectives`, search_depth: 'advanced', max_results: 8, include_answer: false, include_raw_content: false }),
      signal: AbortSignal.timeout(25000)
    });
    if (!search.ok) throw new Error('Web search provider unavailable');
    const searchData = await search.json();
    const sources = (searchData.results || []).filter(x => x.url && x.content).slice(0, 8).map(x => ({ title: String(x.title || 'Web source').slice(0, 240), url: String(x.url).slice(0, 1000), content: String(x.content || '').slice(0, 3500) }));
    if (!sources.length) return res.status(404).json({ error: 'No useful web sources were found for this topic. Try a more specific topic name.' });
    const prompt = `Create ${count} original multiple-choice practice questions for ${programmeProfile.name}, ${level}, ${resolvedCourse.code} â€” ${resolvedCourse.name}, semester ${resolvedCourse.semester||'not supplied'}, topic ${section}. Difficulty: ${difficulty}. CURRICULUM PROVENANCE: ${curriculumCheck.sourceLabel}. Status: ${curriculumCheck.curriculumStatus}. Current official course list verified: ${curriculumCheck.currentCourseListVerified}. ${courseOutline?`Use this approved course outline as the controlling scope: ${courseOutline}`:'The catalogue is provisional or historical. Do not claim current official IUO syllabus coverage.'} Use ONLY the factual material in the supplied web search results and supplied course outline. Before generating, assess whether the topic belongs to this programme, level and course; if clearly outside scope or not supported, return scopeStatus out_of_scope or needs_outline with no questions. Do not silently substitute a different programme, level or course. Do not copy existing questions verbatim. If sources do not support a fact, do not invent it. Every question must have exactly four options and one defensible correct answer. Include a clear explanation and attach one or more source URLs from the supplied list to each question. Return ONLY JSON: {"scopeStatus":"in_scope|out_of_scope|needs_outline","scopeReason":"brief rationale","questions":[{"question":"...","options":["...","...","...","..."],"answer":"A","explanation":"...","difficulty":"Medium","sources":[{"title":"...","url":"https://..."}]}]}. Search results: ${JSON.stringify(sources)}`;
      const aiText=await generateAIText([{role:'system',content:programmeContext+'\n\nCreate accurate programme-specific assessment items grounded only in the supplied source excerpts. Never invent citations or claim sources say things they do not.'},{role:'user',content:prompt}],{temperature:0.2,maxTokens:Math.min(8192, 1600 + count * 850),jsonMode:true,timeout:85000,feature:'academic-research',validateResponse:raw=>{const value=JSON.parse(raw||'{}');if(!['in_scope','out_of_scope','needs_outline'].includes(value.scopeStatus))throw new Error('Web question response omitted a valid scope decision.');if(value.scopeStatus==='in_scope'){if(!Array.isArray(value.questions)||value.questions.length!==count)throw new Error('Invalid source-grounded question count.');for(const q of value.questions){if(typeof q.question!=='string'||!Array.isArray(q.options)||q.options.length!==4||!['A','B','C','D'].includes(q.answer)||typeof q.explanation!=='string'||!Array.isArray(q.sources)||!q.sources.length)throw new Error('Invalid source-grounded question shape.');}}return value;}},req);
    const obj = aiText.validated || JSON.parse(aiText.text || '{}');
    if(obj.scopeStatus!=='in_scope')return res.status(422).json({error:String(obj.scopeReason||'The requested topic could not be confirmed as appropriate for this programme, level and course.'),scopeStatus:obj.scopeStatus||'needs_outline',curriculumStatus:curriculumCheck.curriculumStatus});
    if (!Array.isArray(obj.questions) || obj.questions.length !== count) throw new Error('Invalid question set');
    const allowed = new Map(sources.map(x => [x.url, { title: x.title, url: x.url }]));
    const questions = obj.questions.map(q => {
      if (typeof q.question !== 'string' || !Array.isArray(q.options) || q.options.length !== 4 || !['A','B','C','D'].includes(q.answer) || typeof q.explanation !== 'string') throw new Error('Invalid question');
      const refs = (Array.isArray(q.sources) ? q.sources : []).map(x => allowed.get(x.url)).filter(Boolean);
      if (!refs.length) throw new Error('Question missing a valid source');
      return { question: q.question.slice(0, 3000), options: q.options.map(x => String(x).slice(0, 1000)), answer: q.answer, explanation: q.explanation.slice(0, 5000), difficulty: ['Easy','Medium','Hard'].includes(q.difficulty) ? q.difficulty : 'Medium', sources: refs };
    });
    res.json({ programme:programmeProfile.id, level, course:resolvedCourse.code, courseName:resolvedCourse.name, semester:resolvedCourse.semester, section, questions, curriculumValidation:{status:curriculumCheck.curriculumStatus,sourceLabel:curriculumCheck.sourceLabel,currentCourseListVerified:curriculumCheck.currentCourseListVerified,scopeStatus:'in_scope',outlineSupplied:Boolean(courseOutline)}, sources: sources.map(({title,url})=>({title,url})), generatedAt: new Date().toISOString(), reviewRequired: true, mode: 'web-grounded-original-questions' });
  } catch (err) {
    const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    res.status(timeout ? 504 : 502).json({ error: timeout ? 'Web search took too long. Try again with a smaller request.' : 'Could not create a valid source-referenced question set. Please retry.' });
  }
});


// Secure AI tutor endpoint used by Free Study and voice-aware tutor interfaces.
// The provider key is read only from server environment variables; it is never sent to the desktop client.
const diagramGenerateSchema=z.object({
  programme:z.string().trim().min(2).max(100),level:z.string().trim().min(3).max(30),course:z.string().trim().max(140).optional().default(''),semester:z.string().trim().max(80).optional().default(''),topic:z.string().trim().min(2).max(160),
  diagramType:z.enum(['concept-map','process-flow','comparison']).default('concept-map'),courseOutline:z.string().trim().max(6000).optional().default('')
}).strict();
app.post('/api/diagrams/generate',requireUser,aiQuota('diagrams'),async(req,res)=>{
 const parsed=diagramGenerateSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:'Enter a programme, level and diagram topic.'});
 if(!getAIConfiguration().featureRoutes.diagrams?.length)return res.status(503).json({error:'No approved free-tier diagram AI provider is configured. No paid provider will be used.'});
 const v=parsed.data,profile=resolveProgrammeProfile(v.programme);if(!profile)return res.status(400).json({error:'Select one of the four supported MedPath programmes.'});
 let diagramCourseValidation=null,diagramCourse=v.course;
 if(v.course&&v.course.includes(' â€” ')){const parts=v.course.split(' â€” '),courseCode=parts.shift().trim(),courseName=parts.join(' â€” ').trim();diagramCourseValidation=curriculumRegistry.validateProgrammeCourse({programme:profile.id,level:v.level,courseCode,courseName,semester:v.semester,courseOutline:v.courseOutline});if(!diagramCourseValidation.valid)return res.status(400).json({error:diagramCourseValidation.reason,curriculumStatus:diagramCourseValidation.curriculum?.curriculumStatus||'unavailable'});diagramCourse=`${diagramCourseValidation.course.code} â€” ${diagramCourseValidation.course.name}`;}
 const programmeContext=buildProgrammeSystemContext({programme:profile.id,level:v.level,semester:v.semester,course:diagramCourse,topic:v.topic,objectives:v.courseOutline});
 const diagramGuidance=profile.id==='pharmacy'?'Create a mechanism, formulation, pharmacokinetic or pharmacy-practice concept map. Do not invent exact chemical structures, stereochemistry, molecular formulae or bonds; direct students to PubChem for verified compound structures.':profile.id==='nursing'?'Create a nursing process, patient-care pathway, procedure sequence or safety workflow. Use safe, supervised educational language and never instruct unsupervised invasive procedures.':profile.id==='medical-laboratory-science'?'Create a specimen-to-result, laboratory workflow, analytical method, quality-control or diagnostic reasoning diagram. Distinguish pre-analytical, analytical and post-analytical stages where relevant.':'Create an anatomy/physiology/pathology/biochemistry concept map or process pathway. Do not claim spatial anatomical accuracy from a conceptual flowchart; use verified atlases for precise anatomy.';
 const prompt=`Create one structured educational diagram for ${profile.name}, ${v.level}, semester ${v.semester||'not supplied'}, course ${diagramCourse||'not supplied'}, topic ${v.topic}. CURRICULUM STATUS: ${diagramCourseValidation?.curriculumStatus||'programme-level topic; no course selected'}. Diagram type: ${v.diagramType}. ${diagramGuidance} ${v.courseOutline?`Use this approved course outline as the controlling context: ${v.courseOutline}`:'No approved course outline was supplied; stay within established foundational knowledge and state uncertainty.'} Use 3â€“10 concise labelled nodes and 2â€“16 directed connections. Every connection must link two existing node IDs. Labels must be scientifically precise, descriptions short, and arrow labels explain the relationship or sequence. If the topic is clearly outside this programme/course or too ambiguous, return scopeStatus out_of_scope and diagram null. Return ONLY JSON: {"scopeStatus":"in_scope|out_of_scope","scopeReason":"...","diagram":{"title":"...","description":"...","nodes":[{"id":"n1","label":"...","description":"..."}],"edges":[{"from":"n1","to":"n2","label":"..."}],"legend":["..."],"limitations":"..."}}. Do not include raw SVG, HTML, scripts, URLs or external image markup.`;
 try{const text=await generateAIText([{role:'system',content:programmeContext+'\\n\\nYou create structured, programme-specific scientific concept diagrams. Do not fabricate facts, labels or relationships.'},{role:'user',content:prompt}],{temperature:0.15,maxTokens:5000,jsonMode:true,timeout:80000,feature:'diagrams',validateResponse:raw=>{const value=JSON.parse(raw||'{}');if(!['in_scope','out_of_scope'].includes(value.scopeStatus))throw new Error('Diagram provider omitted a valid scope decision.');if(value.scopeStatus==='in_scope')diagramRenderer.validateDiagramSpec(value.diagram);return value;}},req);const obj=text.validated||JSON.parse(text.text||'{}');if(obj.scopeStatus!=='in_scope')return res.status(422).json({error:String(obj.scopeReason||'The requested diagram topic could not be confirmed as appropriate for this programme.'),scopeStatus:obj.scopeStatus||'out_of_scope'});const diagram=obj.diagram;if(!diagram)throw new Error('The diagram provider returned no diagram specification.');diagramRenderer.validateDiagramSpec(diagram);const clean={title:String(diagram.title).slice(0,180),description:String(diagram.description||'').slice(0,1500),nodes:diagram.nodes.map(n=>({id:String(n.id).slice(0,30),label:String(n.label).slice(0,120),description:String(n.description||'').slice(0,300)})),edges:diagram.edges.map(e=>({from:String(e.from),to:String(e.to),label:String(e.label||'').slice(0,120)})),legend:Array.isArray(diagram.legend)?diagram.legend.slice(0,8).map(x=>String(x).slice(0,200)):[],limitations:String(diagram.limitations||'AI-generated schematic; verify against the approved course source.').slice(0,1000)};res.json({programme:profile.id,level:v.level,course:diagramCourse,semester:v.semester,topic:v.topic,diagramType:v.diagramType,diagram:clean,curriculumValidation:diagramCourseValidation?{status:diagramCourseValidation.curriculumStatus,sourceLabel:diagramCourseValidation.sourceLabel}:null,sourceStatus:'AI-generated teaching schematic; not independently verified',reviewRequired:true,generatedAt:new Date().toISOString()});}catch(error){return res.status(502).json({error:error?.message||'AI diagram generation failed. No paid provider was used.'});}
});

app.get('/api/diagrams/image-status',requireUser,(req,res)=>{const status=getImageGenerationStatus();res.set('Cache-Control','no-store').json({configured:status.configured,enabled:status.enabled,model:status.model,reason:status.reason||'',freeTierOnly:true});});

const diagramImageSchema=z.object({programme:z.string().trim().min(2).max(100),level:z.string().trim().min(3).max(30),topic:z.string().trim().min(2).max(500)}).strict();
app.post('/api/diagrams/generate-image',requireUser,aiQuota('diagrams'),async(req,res)=>{
 const parsed=diagramImageSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:'Enter a valid scientific image request.'});
 const profile=resolveProgrammeProfile(parsed.data.programme);if(!profile)return res.status(400).json({error:'Select one of the four supported MedPath programmes.'});
 const imageStatus=getImageGenerationStatus();if(!imageStatus.configured)return res.status(503).json({error:imageStatus.reason||'Photorealistic image generation is not configured.',code:'image_generation_not_configured'});
 const providerQuota=await consumeProviderQuota(req,'cloudflare');if(!providerQuota.allowed)return res.status(429).json({error:'The Cloudflare free-tier daily allowance for image generation has been reached. No paid provider will be used.',quota:providerQuota});
 try{const result=await generatePhotorealisticImage({...parsed.data,programme:profile.name});return res.set('Cache-Control','no-store').json({...result,programme:profile.id,level:parsed.data.level,topic:parsed.data.topic,visualStatus:'AI-generated photorealistic base illustration; MedPath can add spatial labels as an overlay after vision-based localization. Image geometry and anatomy are not independently verified.',baseImageUnlabelled:true,reviewRequired:true,generatedAt:new Date().toISOString()});}
 catch(error){return res.status(Number(error.status)||502).json({error:error.message||'Photorealistic image generation is unavailable.',code:error.code||'image_generation_failed'});}
});

const diagramSearchSchema=z.object({programme:z.string().trim().min(2).max(100),query:z.string().trim().min(2).max(160),limit:z.number().int().min(1).max(10).default(8)}).strict();
function plainMetadata(value){return String(value||'').replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim().slice(0,700);}
const imageAnnotationSchema=z.object({
 programme:z.string().trim().min(2).max(100),level:z.string().trim().min(3).max(30),topic:z.string().trim().min(2).max(500),
 mimeType:z.enum(['image/png','image/jpeg','image/webp']),imageBase64:z.string().min(100).max(11_200_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
 labels:z.array(z.string().trim().min(1).max(120)).min(1).max(20)
}).strict();
app.post('/api/diagrams/annotate-image',requireUser,aiQuota('diagrams'),async(req,res)=>{
 const parsed=imageAnnotationSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:'The image or label list is invalid.'});
 const v=parsed.data,profile=resolveProgrammeProfile(v.programme);if(!profile)return res.status(400).json({error:'Select one of the four supported MedPath programmes.'});
 const bytes=Buffer.from(v.imageBase64,'base64');if(!bytes.length||bytes.length>8*1024*1024)return res.status(413).json({error:'The image exceeds MedPath’s 8 MB annotation limit.'});
 const labels=[...new Set(v.labels.map(x=>x.trim()).filter(Boolean))];
 const prompt=`Inspect the supplied scientific image for this subject: ${v.topic}. Programme: ${profile.name}; level: ${v.level}. The exact permitted label text is: ${JSON.stringify(labels)}. Place labels ONLY on structures or relationships that are clearly visible and identifiable in this exact image. Do not guess, infer hidden structures, or force a label onto a nearby but different structure. Omit anything uncertain. For every annotation return the exact label, anchor coordinates at the precise visible target, labelPosition coordinates for a readable label box, and confidence. Coordinates must be normalized integers from 0 to 1000 on the square image, origin at top-left. Keep label boxes separated and place leader lines so they do not cross unnecessarily. Return ONLY JSON: {"annotations":[{"label":"exact permitted label","anchor":{"x":0,"y":0},"labelPosition":{"x":0,"y":0},"confidence":0.95}]}. Do not add any label not in the permitted list.`;
 try{
  const result=await generateAIText([
   {role:'system',content:'You are a cautious scientific-image annotation assistant. Exact spatial correspondence is more important than completeness. Never guess a structure location. Omit uncertain labels.'},
   {role:'user',content:[{type:'text',text:prompt},{type:'image_url',image_url:{url:`data:${v.mimeType};base64,${v.imageBase64}`}}]}
  ],{feature:'vision',temperature:0.1,maxTokens:2200,timeout:45000,jsonMode:true,validateResponse:raw=>{const value=JSON.parse(raw||'{}');return validateImageAnnotations(value,labels);}},req);
  const validated=result.validated||validateImageAnnotations(JSON.parse(result.text||'{}'),labels);
  if(!validated.annotations.length)return res.status(422).json({error:'The vision service could not place any labels with sufficient confidence. No arrows or labels have been guessed.',unplacedLabels:validated.unplacedLabels});
  return res.json({programme:profile.id,level:v.level,topic:v.topic,annotations:validated.annotations,unplacedLabels:validated.unplacedLabels,annotationStatus:'AI-positioned labels; verify each leader line against an approved atlas or course reference.',reviewRequired:true,generatedAt:new Date().toISOString()});
 }catch(error){return res.status(Number(error.status)||502).json({error:error.message||'Image annotation is temporarily unavailable. No labels were fabricated.'});}
});

app.post('/api/diagrams/search',requireUser,aiQuota('diagrams'),async(req,res)=>{
 const parsed=diagramSearchSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:'Enter a diagram search term.'});
 const v=parsed.data,profile=resolveProgrammeProfile(v.programme);if(!profile)return res.status(400).json({error:'Select one of the four supported MedPath programmes.'});
 const query=v.query,limit=v.limit,images=[],warnings=[],sources=[];
 // Expand a student's wording into common scientific aliases and learning intents.
 // Independent provider requests run concurrently to reduce latency and improve recall.
 const queryVariants=[...new Set([
  query,
  `${query} anatomy labelled diagram`,
  `${query} physiology mechanism pathway`,
  `${query} histology medical illustration`,
  `${query} educational scientific diagram`
 ])].slice(0,5);
 const tavilyQuota=await consumeProviderQuota(req,'tavily');
 const tavilyResults=tavilyQuota.allowed?await Promise.allSettled(queryVariants.slice(0,1).map(q=>searchTavilyImages({
  query:`${q} medical anatomy physiology histology pathology clinical educational image`,
  limit:Math.min(6,limit),timeoutMs:20000
 }))) : [];
 if(!tavilyQuota.allowed) warnings.push('Tavily daily provider quota reached; Wikimedia search may still return results.');
 for(const result of tavilyResults){
  if(result.status==='fulfilled'){images.push(...result.value.images);sources.push(...result.value.sources);}
  else {const error=result.reason;warnings.push(error?.code==='TAVILY_NOT_CONFIGURED'?'Tavily live image search is not configured on the backend.':error?.status===401?'Tavily rejected its API key. Check TAVILY_API_KEY in Render.':error?.status===429?'Tavily usage limit reached. Check the Tavily dashboard and free-tier allowance.':error?.status===504?'Tavily image search timed out.':'One Tavily image-search variation failed; other sources were still checked.');}
 }
 const commonsResults=await Promise.allSettled(queryVariants.slice(0,3).map(async q=>{
  const params=new URLSearchParams({action:'query',generator:'search',gsrsearch:q,gsrnamespace:'6',gsrlimit:String(limit),prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:'640',format:'json',origin:'*'});
  const commons=await fetch(`https://commons.wikimedia.org/w/api.php?${params}`,{headers:{'User-Agent':'MedPathLearning/14.3.11 (educational diagram search)'},signal:AbortSignal.timeout(15000)});
  if(!commons.ok)throw new Error('Wikimedia request failed');
  const data=await commons.json(),pages=Object.values(data.query?.pages||[]);
  return pages.map(page=>{const info=page.imageinfo?.[0];if(!info)return null;const meta=info.extmetadata||{},license=plainMetadata(meta.LicenseShortName?.value);if(!/(CC BY|CC-BY|CC0|Public domain)/i.test(license))return null;return {repository:'Wikimedia Commons',title:String(page.title||'').replace(/^File:/,''),description:plainMetadata(meta.ImageDescription?.value),thumbnailUrl:info.thumburl||info.url,sourceUrl:`https://commons.wikimedia.org/wiki/${encodeURIComponent(String(page.title||''))}`,license,licenseUrl:plainMetadata(meta.LicenseUrl?.value),attribution:plainMetadata(meta.Artist?.value)||'Wikimedia Commons contributor'};}).filter(Boolean);
 }));
 for(const result of commonsResults){if(result.status==='fulfilled')images.push(...result.value);else warnings.push('A Wikimedia Commons query variation failed; other sources were still checked.');}
 if(profile.id==='pharmacy'){
  try{const response=await fetch(`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(query)}/cids/JSON`,{signal:AbortSignal.timeout(12000)});if(response.ok){const data=await response.json(),cid=data.IdentifierList?.CID?.[0];if(cid)images.unshift({repository:'PubChem',title:`${query} · 2D chemical structure`,description:'Compound record and 2D structure from PubChem. Verify the compound identity, salt form and stereochemistry before use.',thumbnailUrl:`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/PNG?image_size=large`,sourceUrl:`https://pubchem.ncbi.nlm.nih.gov/compound/${cid}`,license:'PubChem public data',licenseUrl:'https://pubchem.ncbi.nlm.nih.gov/docs/about',attribution:'PubChem'});}}
  catch{warnings.push('PubChem compound lookup is temporarily unavailable.');}
 }
 // Deduplicate all provider results after programme-specific sources have been added.
 const seenImages=new Set();
 const uniqueImages=images.filter(item=>{const key=String(item.sourceUrl||item.thumbnailUrl||'').split('?')[0].toLowerCase();if(!key||seenImages.has(key))return false;seenImages.add(key);return true;});
 const uniqueSources=[...new Map(sources.filter(x=>x.url).map(x=>[x.url,x])).values()];
 const encoded=encodeURIComponent(query),repositoryLinks=[{name:'OpenStax',url:`https://openstax.org/search?query=${encoded}`,purpose:'Open educational textbooks and figures'},{name:'Servier Medical Art',url:`https://smart.servier.com/?s=${encoded}`,purpose:'Medical illustrations; follow the current CC BY licence and attribution terms'},{name:'Wikimedia Commons',url:`https://commons.wikimedia.org/w/index.php?search=${encoded}&title=Special:MediaSearch&type=image`,purpose:'Illustrations with per-file licence and attribution'}];
 res.json({programme:profile.id,query,expandedQueries:queryVariants,images:uniqueImages.slice(0,limit),sources:uniqueSources.slice(0,10),repositoryLinks,warnings,searchProviders:{tavily:getTavilyStatus().configured?'configured':'not-configured',wikimedia:'attempted'},reviewRequired:true,generatedAt:new Date().toISOString()});
});

const professionalExamGenerateSchema = z.object({
  programme:z.string().trim().min(2).max(100),
  level:z.string().trim().min(3).max(30),
  stageId:z.string().trim().min(2).max(80),
  format:z.enum(['mcq','saq','essay','clinical_case','osce','ospe','practical','viva']),
  count:z.number().int().min(1).max(50).default(10),
  subject:z.string().trim().max(160).optional().default(''),
  courseOutline:z.string().trim().max(6000).optional().default(''),
  difficulty:z.enum(['Easy','Medium','Hard','Mixed']).default('Mixed')
}).strict();

app.post('/api/professional-exams/generate',requireUser,aiQuota('professional-exams'),async(req,res)=>{
  const parsed=professionalExamGenerateSchema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Check the professional examination programme, stage, format and question count.',details:parsed.error.issues.map(x=>x.message)});
  if(!getAIConfiguration().featureRoutes['professional-exams']?.length)return res.status(503).json({error:'No approved free-tier professional-examination AI provider is configured. No paid provider will be used.'});
  const v=parsed.data,profile=resolveProgrammeProfile(v.programme);
  if(!profile)return res.status(400).json({error:'Select one of the four supported MedPath programmes.'});
  const validation=professionalExamConfig.validateSelection({programme:profile.id,stageId:v.stageId,format:v.format});
  if(!validation.valid)return res.status(400).json({error:validation.reason});
  const {config,stage,format}=validation;
  if(stage.practiceOnly&&stage.eligibility&&!v.courseOutline.trim()){
    // PEP is available as preparation, but the simulator clearly identifies its post-internship eligibility.
  }
  const requestedCount=v.format==='mcq'?Math.min(v.count,50):Math.min(v.count,10);
  const examLevel=stage.id==='pcn-pep'?'Post-internship PEP practice':v.level;
  const subject=v.subject||stage.subjects.join(', ');
  const programmeContext=buildProgrammeSystemContext({programme:profile.id,level:examLevel,course:subject,topic:stage.name,objectives:v.courseOutline});
  const batchSize=10,batchTotal=Math.ceil(requestedCount/batchSize),rawQuestions=[];
  const buildProfessionalPrompt=(batchCount,batchNumber)=>`Create ${batchCount} original ${format.label} practice item(s) for the ${config.title}, stage ${stage.name}, programme ${profile.name}, learner level ${examLevel}. This is batch ${batchNumber} of ${batchTotal}; avoid repeating items from other batches. Stage focus: ${stage.levelHint}. Approved subject domains: ${stage.subjects.join('; ')}. Selected subject/topic: ${subject}. Difficulty: ${v.difficulty}. EXAM SOURCE STATUS: ${config.sourceStatus}. Programme exam note: ${config.notice}. Stage-specific format note: ${stage.formatNote||stage.osceNote||''}. Practical rule: ${stage.practicalRule||''}. Pass rule: ${stage.passRule||''}. ${v.courseOutline?`Use this supplied approved outline/manual as the controlling syllabus: ${v.courseOutline}`:'No official detailed examination manual was supplied. Use the listed stage subjects and broad programme knowledge, but do not invent an official blueprint, question weighting, exam duration, pass rule or institutional requirement.'} Before generating, verify that the selected subject/topic belongs to the selected programme, stage and approved subject domains. If it does not, return scopeStatus out_of_scope, explain why in scopeReason, and return an empty questions array; do not generate unrelated items. Keep all content within the selected programme and stage. Use fictional educational cases only; never ask students to act on real patients or specimens. Return ONLY valid JSON: {"scopeStatus":"in_scope|out_of_scope","scopeReason":"...","questions":[{"question":"...","scenario":"...","stationTitle":"...","candidateInstructions":"...","options":["...","...","...","..."],"answer":"A","explanation":"...","modelAnswer":"...","markingGuide":"...","marks":10,"tasks":["..."],"checklist":[{"item":"...","marks":1,"critical":false}],"examinerPrompts":["..."],"expectedPoints":["..."],"followUpQuestions":["..."]}]}. FORMAT RULES: ${v.format==='mcq'?'Each item must have exactly four options and one answer key A/B/C/D, with a rationale.':v.format==='saq'||v.format==='essay'?'Each item must include a clear prompt, complete model answer, marking guide and marks.':v.format==='clinical_case'?'Each item must include a fictional case vignette, candidate tasks, model answers and a structured marking guide.':v.format==='osce'||v.format==='ospe'||v.format==='practical'?'Each item must be a realistic station with candidate instructions, tasks, an observable checklist with marks, critical safety items, examiner prompts and a marking guide. Do not invent procedures outside the selected programme.': 'Each item must include an examiner question, expected points, model answer, marking guide and relevant follow-up questions.'} For MLS professional stages follow the supplied stage-specific MCQ/practical/viva rules. For Nursing distinguish General Nursing OSCE from Midwifery CBT practice. For Pharmacy PEP identify that it is post-internship and do not present it as an undergraduate professional-year exam.`;
  try{
    for(let offset=0;offset<requestedCount;offset+=batchSize){
      const batchCount=Math.min(batchSize,requestedCount-offset),batchNumber=Math.floor(offset/batchSize)+1;
      const prompt=buildProfessionalPrompt(batchCount,batchNumber);
      const text=await generateAIText([{role:'system',content:programmeContext+'\\n\\nYou are a programme-specific professional examiner. Enforce the stage and format, and do not import another programmeâ€™s examination standards.'},{role:'user',content:prompt}],{temperature:0.25,maxTokens:Math.min(8192,2000+batchCount*550),jsonMode:true,timeout:90000,feature:'professional-exams',validateResponse:raw=>{const value=JSON.parse(raw||'{}');if(!['in_scope','out_of_scope'].includes(value.scopeStatus))throw new Error('Professional examiner omitted a valid scope decision.');if(value.scopeStatus==='out_of_scope'){if(Array.isArray(value.questions)&&value.questions.length)throw new Error('Out-of-scope professional exam response must not contain questions.');return value;}if(!Array.isArray(value.questions)||value.questions.length!==batchCount)throw new Error(`Incomplete professional exam batch ${batchNumber}/${batchTotal}.`);for(const q of value.questions){if(v.format==='mcq'&&(!q.question||!Array.isArray(q.options)||q.options.length!==4||!['A','B','C','D'].includes(String(q.answer||'').toUpperCase())))throw new Error('Invalid professional MCQ shape.');if(['osce','ospe','practical'].includes(v.format)&&(!q.stationTitle||!q.candidateInstructions||!Array.isArray(q.tasks)||!q.tasks.length||!Array.isArray(q.checklist)||!q.checklist.length))throw new Error('Invalid practical station shape.');if(v.format==='viva'&&(!(q.question||q.examinerQuestion)||!Array.isArray(q.expectedPoints)||!q.expectedPoints.length||!q.markingGuide))throw new Error('Invalid viva question shape.');if(v.format==='clinical_case'&&(!q.scenario||!Array.isArray(q.tasks)||!q.tasks.length||!q.modelAnswer||!q.markingGuide))throw new Error('Invalid clinical case shape.');if(['saq','essay'].includes(v.format)&&(!q.question||!q.modelAnswer||!q.markingGuide))throw new Error('Invalid written question shape.');}return value;}},req);
      const obj=text.validated||JSON.parse(text.text||'{}');if(obj.scopeStatus==='out_of_scope')return res.status(422).json({error:String(obj.scopeReason||'The requested subject or topic is outside the selected programme and professional stage.'),scopeStatus:'out_of_scope',programme:profile.id,stageId:stage.id,stageName:stage.name});rawQuestions.push(...obj.questions);
    }
    const questions=rawQuestions.map((q,i)=>{
      const base={id:`professional-${Date.now()}-${i}`,questionType:v.format,question:String(q.question||q.examinerQuestion||'').slice(0,5000),scenario:String(q.scenario||'').slice(0,6000),stationTitle:String(q.stationTitle||'').slice(0,240),candidateInstructions:String(q.candidateInstructions||'').slice(0,3000),modelAnswer:String(q.modelAnswer||'').slice(0,8000),markingGuide:String(q.markingGuide||'').slice(0,6000),marks:Math.max(1,Math.min(100,Number(q.marks)||10)),tasks:Array.isArray(q.tasks)?q.tasks.slice(0,12).map(x=>String(x).slice(0,1000)):[],checklist:Array.isArray(q.checklist)?q.checklist.slice(0,30).map(x=>({item:String(x.item||x).slice(0,500),marks:Math.max(0,Math.min(20,Number(x.marks)||1)),critical:Boolean(x.critical)})):[],examinerPrompts:Array.isArray(q.examinerPrompts)?q.examinerPrompts.slice(0,12).map(x=>String(x).slice(0,1000)):[],expectedPoints:Array.isArray(q.expectedPoints)?q.expectedPoints.slice(0,20).map(x=>String(x).slice(0,1000)):[],followUpQuestions:Array.isArray(q.followUpQuestions)?q.followUpQuestions.slice(0,10).map(x=>String(x).slice(0,1000)):[],explanation:String(q.explanation||'').slice(0,5000)};
      if(v.format==='mcq'){if(!base.question||!Array.isArray(q.options)||q.options.length!==4||!['A','B','C','D'].includes(String(q.answer||'').toUpperCase()))throw new Error(`Professional MCQ ${i+1} is missing four options or a valid answer key.`);base.options=q.options.map(x=>String(x).slice(0,1000));base.answer=String(q.answer).toUpperCase();}
      else if(v.format==='osce'||v.format==='ospe'||v.format==='practical'){if(!base.stationTitle||!base.candidateInstructions||!base.tasks.length||!base.checklist.length)throw new Error(`Station ${i+1} is missing candidate instructions, tasks or an observable checklist.`);}
      else if(v.format==='viva'){if(!base.question||!base.expectedPoints.length||!base.markingGuide)throw new Error(`Viva item ${i+1} is missing expected points or a marking guide.`);}
      else if(v.format==='clinical_case'){if(!base.scenario||!base.tasks.length||!base.modelAnswer||!base.markingGuide)throw new Error(`Clinical case ${i+1} is missing its vignette, tasks, model answer or marking guide.`);}
      else if(!base.question||!base.modelAnswer||!base.markingGuide)throw new Error(`Written item ${i+1} is missing its model answer or marking guide.`);
      return base;
    });
    res.json({programme:profile.id,programmeName:profile.name,level:examLevel,stageId:stage.id,stageName:stage.name,format:v.format,formatLabel:format.label,questions,examNotice:config.notice,sourceStatus:config.sourceStatus,sourceUrls:config.sourceUrls,eligibility:stage.eligibility||'',practiceOnly:Boolean(stage.practiceOnly),generatedAt:new Date().toISOString(),reviewRequired:true,offlineAvailable:false});
  }catch(error){console.error('Professional exam generation failed:',error?.message||error);return res.status(502).json({error:error?.message||'Professional exam generation is temporarily unavailable. Your request was not routed to a paid provider.'});}
});

const professionalExamGradeSchema=z.object({
  programme:z.string().trim().min(2).max(100),level:z.string().trim().min(3).max(30),stageId:z.string().trim().min(2).max(80),format:z.enum(['saq','essay','clinical_case','osce','ospe','practical','viva']),
  responses:z.array(z.object({questionNumber:z.number().int().min(1).max(50).optional(),question:z.any(),candidateAnswer:z.string().max(12000)}).strict()).min(1).max(10)
}).strict();
app.post('/api/professional-exams/grade',requireUser,aiQuota('professional-exams'),async(req,res)=>{
  const parsed=professionalExamGradeSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:'Check the professional exam answers before submitting.'});
  if(!getAIConfiguration().featureRoutes['professional-exams']?.length)return res.status(503).json({error:'No approved free-tier professional-examination AI provider is configured.'});
  const v=parsed.data,profile=resolveProgrammeProfile(v.programme);if(!profile)return res.status(400).json({error:'Unsupported programme.'});
  const validation=professionalExamConfig.validateSelection({programme:profile.id,stageId:v.stageId,format:v.format});if(!validation.valid)return res.status(400).json({error:validation.reason});
  const stage=validation.stage,context=buildProgrammeSystemContext({programme:profile.id,level:v.level,course:stage.subjects.join(', '),topic:stage.name});
  const prompt=`Mark the candidate's responses for ${profile.name}, ${stage.name}, format ${v.format}. This is formative educational marking, not an official council result. Use the question's supplied model answer, marking guide, checklist and expected points as the rubric. Do not reward unsafe or fabricated steps. Award marks transparently, distinguish critical safety omissions, and do not infer facts not in the response. Return ONLY JSON: {"totalScore":0,"maxMarks":0,"percentage":0,"overallFeedback":"...","results":[{"questionNumber":1,"marksAwarded":0,"maxMarks":10,"strengths":["..."],"missingPoints":["..."],"criticalOmissions":["..."],"correction":"...","feedback":"..."}]}. Candidate responses: ${JSON.stringify(v.responses)}`;
  try{const text=await generateAIText([{role:'system',content:context+'\\n\\nYou are a fair programme-specific examiner. Grade only against the supplied rubric and explain every deduction.'},{role:'user',content:prompt}],{temperature:0.1,maxTokens:Math.min(8192,2000+v.responses.length*1000),jsonMode:true,timeout:90000,feature:'professional-exams',validateResponse:raw=>{const value=JSON.parse(raw||'{}');if(!Array.isArray(value.results)||value.results.length!==v.responses.length)throw new Error('The examiner returned an incomplete marking report.');if(value.results.some(item=>!Number.isFinite(Number(item.marksAwarded))||!Number.isFinite(Number(item.maxMarks))))throw new Error('The examiner returned invalid marks.');return value;}},req);const result=text.validated||JSON.parse(text.text||'{}');if(!Array.isArray(result.results)||result.results.length!==v.responses.length)throw new Error('The examiner returned an incomplete marking report.');const maxMarks=Math.max(1,Number(result.maxMarks)||result.results.reduce((n,x)=>n+(Number(x.maxMarks)||0),0));const totalScore=Math.max(0,Math.min(maxMarks,Number(result.totalScore)||result.results.reduce((n,x)=>n+(Number(x.marksAwarded)||0),0)));res.json({programme:profile.id,stageId:stage.id,stageName:stage.name,format:v.format,totalScore,maxMarks,percentage:Math.round(totalScore/maxMarks*100),overallFeedback:String(result.overallFeedback||'').slice(0,5000),results:result.results,reviewRequired:true,officialResult:false,generatedAt:new Date().toISOString()});}catch(error){return res.status(502).json({error:error?.message||'Professional exam marking is temporarily unavailable. Your answers remain on this page; no paid provider was used.'});}
});

const tutorSchema = z.object({
  message: z.string().trim().min(1).max(20000),
  attachments: z.array(z.object({name:z.string().max(180),mimeType:z.enum(['image/png','image/jpeg','image/webp','image/gif','application/pdf','text/plain']),dataUrl:z.string().max(7_100_000).optional(),text:z.string().max(120000).optional()}).strict()).max(4).optional().default([]),
  systemInstruction: z.string().max(6000).optional().default('You are a careful university study tutor. Be accurate and state uncertainty.'),
  history: z.array(z.object({ role: z.enum(['user','assistant']), content: z.string().max(12000) })).max(20).optional().default([]),
  course: z.string().max(120).optional().default(''), topic: z.string().max(240).optional().default(''), semester:z.string().max(80).optional().default(''), courseObjectives:z.string().max(6000).optional().default(''), learnerProgress:z.string().max(3000).optional().default(''),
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
  if (!getAIConfiguration().features.tutor) return res.status(503).json({ error: 'No approved free-tier AI Tutor provider is configured. Your request has not been sent to a paid provider.' });
  const v = parsed.data;
  const programmeProfile=resolveProgrammeProfile(v.programme);
  if(!programmeProfile)return res.status(400).json({error:'The selected programme is not recognised. Choose Medicine & Surgery, Pharmacy, Medical Laboratory Science or Nursing.'});
  let tutorCourseValidation=null;
  if(v.course&&v.course.includes(' â€” ')){
    const parts=v.course.split(' â€” '),courseCode=parts.shift().trim(),courseName=parts.join(' â€” ').trim();
    tutorCourseValidation=curriculumRegistry.validateProgrammeCourse({programme:programmeProfile.id,level:v.level||'100 Level',courseCode,courseName,semester:v.semester,courseOutline:v.courseObjectives});
    if(!tutorCourseValidation.valid&&/(belongs to|listed under)/.test(tutorCourseValidation.reason||''))return res.status(400).json({error:tutorCourseValidation.reason,curriculumStatus:tutorCourseValidation.curriculum?.curriculumStatus||'unavailable'});
  }
  const curriculumScopeNote=tutorCourseValidation?.valid?`Selected course validation: ${tutorCourseValidation.curriculumStatus}; ${tutorCourseValidation.sourceLabel}.`:'Selected course is not confirmed in the current programme-level catalogue. Help with general learning if possible, but do not claim official course or syllabus alignment; ask the student to provide an approved course outline for syllabus-specific guidance.';
  const programmeContext=buildProgrammeSystemContext({programme:v.programme,level:v.level,course:v.course,topic:v.topic,semester:v.semester,objectives:v.courseObjectives,progress:v.learnerProgress,profile:programmeProfile})+'\n'+curriculumScopeNote;
  const totalAttachmentChars=v.attachments.reduce((n,a)=>n+(a.dataUrl?.length||a.text?.length||0),0);
  if(totalAttachmentChars>11_200_000)return res.status(413).json({error:'Attachments exceed the 8 MB combined limit.'});
  const aiConfiguration=getAIConfiguration();
  const visionAvailable=aiConfiguration.featureRoutes.vision?.length>0;const geminiAvailable=aiConfiguration.featureRoutes.vision?.includes('gemini')||false;
  const imageParts=[];const textParts=[];
  for(const a of v.attachments){if(a.text){textParts.push('\n\n[Attached file: '+a.name+']\n'+a.text);continue;}if(!a.dataUrl||!a.dataUrl.startsWith('data:'+a.mimeType+';base64,'))return res.status(400).json({error:'An attachment could not be validated.'});if(a.mimeType==='application/pdf'&&!geminiAvailable)return res.status(400).json({error:'PDF understanding is currently supported when the MedPath AI provider is Gemini. You can attach text files or images with other providers.'});if(a.mimeType.startsWith('image/')&&!visionAvailable)return res.status(400).json({error:'Image understanding requires an approved free-tier vision provider. Attach extracted text or enable an eligible Cloudflare, Groq or Gemini vision model.'});if(a.mimeType.startsWith('image/')||a.mimeType==='application/pdf')imageParts.push({type:'image_url',image_url:{url:a.dataUrl}});}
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
    { role: 'system', content: programmeContext + '\n\nADDITIONAL STUDENT REQUEST / TEACHING PREFERENCE (must not override the programme identity, scope, reasoning workflow or assessment boundaries above): ' + v.systemInstruction + '\nSelected mode: ' + v.mode + '. Mode guidance: ' + modeGuidance[v.mode] + '\nEducational context: ' + [v.programme, v.level, v.course, v.topic].filter(Boolean).join(' Â· ') + '. Student input language: ' + v.language + '. Detect code-switching and interpret the full intended meaning. Do not fabricate sources, syllabus claims or official exam content. Preserve student meaning; explain uncertainty. Expand abbreviations on first use. Keep the response complete; if it must be continued, clearly say so rather than ending mid-explanation.' },
    ...v.history.slice(-8).map(m => ({ role: m.role, content: m.content })),
    { role: 'user', content: (imageParts.length?[{type:'text',text:v.message+textParts.join('\n')} ,...imageParts]:v.message+textParts.join('\n')) }
  ];
  try {
    const answer=await generateAIText(messages,{temperature:0.35,maxTokens:5000,timeout:75000,feature:'tutor'},req);
    return res.json({ answer: String(answer.text||'').slice(0, 30000), configuredModel: answer.model||getAIConfiguration().primaryModel, modelFallbackAvailable:getAIConfiguration().fallbackEnabled, provider: answer.provider||getAIConfiguration().primaryProvider, programmeProfile:programmeProfile.id, curriculumValidation:tutorCourseValidation?.valid?{status:tutorCourseValidation.curriculumStatus,sourceLabel:tutorCourseValidation.sourceLabel,currentCourseListVerified:tutorCourseValidation.currentCourseListVerified}:null, generatedAt: new Date().toISOString(), reviewRequired: true });
  } catch (err) {
    const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    const providerBusy = Number(err?.status) === 429 || Number(err?.status) === 503;
    return res.status(timeout ? 504 : providerBusy ? 503 : 502).json({ error: timeout ? 'The AI tutor took too long to respond. Try a shorter request.' : providerBusy ? 'The AI provider is temporarily busy or its free-tier quota is exhausted. Wait briefly and retry.' : 'The AI tutor could not complete this request. Your message was not saved by the AI service; please retry.', diagnostic: { provider: String(err?.provider || getAIConfiguration().primaryProvider || 'none'), model: String(err?.model || getAIConfiguration().primaryModel || ''), providerStatus: Number(err?.status || 0) || null, providerCode: String(err?.providerCode || '').slice(0,80) } });
  }
});

// Voice transcription repair and note organisation. Original student text is never overwritten server-side.
const voiceSchema=z.object({text:z.string().trim().min(1).max(24000),language:z.string().max(24).optional().default('auto'),languageMode:z.string().max(80).optional(),task:z.string().max(2000).optional(),preserveOriginal:z.boolean().optional(),preserveMeaning:z.boolean().optional(),preserveMedicalAndScientificTerms:z.boolean().optional(),doNotOmitDetails:z.boolean().optional()}).strict();
async function runVoiceCleanup(req,res,kind){
 if(!getAIConfiguration().features.voice)return res.status(503).json({error:'No approved free-tier voice provider is configured. Your original text remains unchanged.'});
 const parsed=voiceSchema.safeParse(req.body); if(!parsed.success)return res.status(400).json({error:'Voice text must contain between 1 and 24,000 characters.'});
 const v=parsed.data; const system=kind==='tutor'
 ?'You are a multilingual speech-transcript repair assistant for a university student. Detect the language and code-switching. Infer likely speech recognition errors using context, especially medical, scientific and course terminology. Return a faithful corrected transcript, not a summary. Preserve every meaningful statement, example, qualifier, number, formula and question. Do not omit or shorten. If uncertain, retain the original wording and flag it in a separate uncertainty list. Output JSON with cleanedText and uncertainties.'
 :'You are a careful multilingual university note editor. Correct likely speech recognition errors and grammar, detect code-switching, preserve all meaningful information, technical terms, examples, numbers, formulas and caveats. Organise into readable paragraphs without summarising or deleting details. Return JSON with cleanedText and keyPoints; keyPoints must supplement, not replace, the full corrected text.';
 try{const text=await generateAIText([{role:'system',content:system+' Student language preference: '+v.language+'. Task: '+(v.task||'faithfully repair transcript')},{role:'user',content:v.text}],{temperature:0.1,maxTokens:6000,jsonMode:true,timeout:85000,feature:'voice',validateResponse:raw=>{const value=JSON.parse(raw||'{}');if(typeof value.cleanedText!=='string'&&typeof value.transcript!=='string')throw new Error('Voice provider returned no corrected transcript.');if(!String(value.cleanedText||value.transcript||'').trim())throw new Error('Voice provider returned an empty transcript.');return value;}},req);const data=text.validated||JSON.parse(text.text||'{}');const cleanedText=String(data.cleanedText||data.transcript||'').trim();if(!cleanedText)return res.status(502).json({error:'The voice service returned no corrected text. Your original transcript remains unchanged.'});return res.json({cleanedText,keyPoints:Array.isArray(data.keyPoints)?data.keyPoints.slice(0,30):[],uncertainties:Array.isArray(data.uncertainties)?data.uncertainties.slice(0,30):[],originalPreserved:true,reviewRequired:true});}
 catch(e){return res.status(e.name==='TimeoutError'?504:502).json({error:e.message||'Voice correction is temporarily unavailable. Your original text remains unchanged.'});}
}
// Secure push-to-talk transcription through the existing Gemini backend. Audio is never stored.
const audioTranscriptionSchema=z.object({audioBase64:z.string().min(100).max(8_500_000),mimeType:z.enum(['audio/webm','audio/webm;codecs=opus','audio/ogg','audio/ogg;codecs=opus','audio/mp4','audio/wav','audio/mpeg']),language:z.string().max(24).optional().default('auto'),kind:z.enum(['tutor','notes'])}).strict();
app.post('/api/tutor/transcribe-audio',requireUser,tutorLimiter,aiQuota('audio'),async(req,res)=>{
 const parsed=audioTranscriptionSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:'Audio is invalid or too large. Record a shorter voice message and try again.'});
 if(!getAIConfiguration().features.audio)return res.status(503).json({error:'No approved free-tier voice transcription provider is configured. Your audio has not been sent to a paid provider.'});
 try{
  const {audioBase64,mimeType,language,kind}=parsed.data;
  const prompt=kind==='notes'?'Transcribe this student dictation accurately and completely. Preserve every meaningful detail, technical term, number, equation, and the speakerâ€™s original language. Do not summarise, omit, or invent. If speech mixes languages, preserve the mixed-language wording. Return only the transcript.':'Transcribe this studentâ€™s spoken message accurately and completely. Preserve the intended meaning, technical and medical terms, numbers, and the original language. Do not summarise, omit, or invent. If speech mixes languages, preserve the mixed-language wording. Return only the transcript.';
  const result=await transcribeAI({audioBase64,mimeType,prompt,language:language||'auto',timeout:90000,beforeProviderCall:(provider,model)=>consumeProviderQuota(req,provider,model)});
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

app.listen(port, '0.0.0.0', () => { const ai=getAIConfiguration(); console.log(`MedPath Learning 14.3.11 API listening on ${port}; ${missing.length ? 'Missing configuration: '+missing.join(', ') : 'Supabase configuration present'}; approved AI providers: ${ai.providers.filter(p=>p.configured).map(p=>p.provider).join(', ')||'none configured'}; free daily limit: ${AI_DAILY_LIMIT}`); });

