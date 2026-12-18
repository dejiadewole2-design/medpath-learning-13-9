import test from 'node:test';
import assert from 'node:assert/strict';
import { getImageGenerationStatus, generatePhotorealisticImage } from './image-generation.js';

const base = {
  AI_FREE_TIER_ONLY:'true', CLOUDFLARE_ACCOUNT_ID:'account-id', CLOUDFLARE_API_TOKEN:'secret-token',
  CLOUDFLARE_FREE_PLAN_CONFIRMED:'true'
};

test('image generation is ready on the existing confirmed Cloudflare Free configuration without a second enable flag', () => {
  const status=getImageGenerationStatus({...base,CLOUDFLARE_IMAGE_GENERATION_ENABLED:'false'});
  assert.equal(status.configured,true);
  assert.equal(status.enabled,true);
  assert.equal(status.model,'@cf/black-forest-labs/flux-1-schnell');
});

test('administrator emergency kill switch can disable image generation', () => {
  const status=getImageGenerationStatus({...base,CLOUDFLARE_IMAGE_GENERATION_DISABLED:'true'});
  assert.equal(status.configured,false);
  assert.match(status.reason,/disabled by the administrator/i);
});

test('image generation refuses paid routing or unconfirmed Cloudflare free plan', async () => {
  await assert.rejects(()=>generatePhotorealisticImage({topic:'kidney anatomy'}, {...base,AI_FREE_TIER_ONLY:'false'}), /free-tier-only/i);
  await assert.rejects(()=>generatePhotorealisticImage({topic:'kidney anatomy'}, {...base,CLOUDFLARE_FREE_PLAN_CONFIRMED:'false'}), /free-plan setting/i);
});

test('image generation calls the configured Cloudflare image model with the supported schema and detects JPEG output', async () => {
  let request;
  const jpeg=Uint8Array.from([0xff,0xd8,0xff,0xe0,0x00,0x10,0x4a,0x46,0x49,0x46,0x00]);
  const result=await generatePhotorealisticImage({programme:'Medicine & Surgery',level:'100 Level',topic:'renal cortex and medulla'},base,async(url,options)=>{
    request={url,options};
    return new Response(jpeg,{status:200,headers:{'content-type':'image/jpeg'}});
  });
  assert.match(request.url,/ai\/run\/@cf\/black-forest-labs\/flux-1-schnell$/);
  assert.doesNotMatch(request.url, /%2F|%40/);
  assert.equal(request.options.headers.Authorization,'Bearer secret-token');
  const body=JSON.parse(request.options.body);
  assert.match(body.prompt,/NO text, NO labels/);
  assert.equal(body.steps,4);
  assert.equal('num_steps' in body,false);
  assert.equal('width' in body,false);
  assert.equal(result.mimeType,'image/jpeg');
  assert.equal(Buffer.from(result.imageBase64,'base64')[0],0xff);
});

test('image generation never leaks credentials in returned result', async () => {
  const png=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0]);
  const result=await generatePhotorealisticImage({topic:'glycolysis pathway'},base,async()=>new Response(JSON.stringify({result:{image:Buffer.from(png).toString('base64')}}),{status:200,headers:{'content-type':'application/json'}}));
  assert.equal(JSON.stringify(result).includes('secret-token'),false);
});

test('image generation rejects an unknown image byte format instead of mislabelling it', async () => {
  await assert.rejects(() => generatePhotorealisticImage({topic:'cell structure'},base,async()=>new Response(new Uint8Array([1,2,3,4]),{status:200,headers:{'content-type':'application/octet-stream'}})), /unsupported or invalid image format/i);
});
