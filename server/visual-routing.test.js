import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const desktop = readFileSync(new URL('../phase12.html', import.meta.url), 'utf8');
const web = readFileSync(new URL('../web/phase12.html', import.meta.url), 'utf8');
const backend = readFileSync(new URL('./index.js', import.meta.url), 'utf8');
const controller = readFileSync(new URL('../visual-studio.js', import.meta.url), 'utf8');

test('desktop and web use one shared visual request interface', () => {
  assert.equal(desktop, web);
  assert.match(desktop, /id="diagramUnifiedPrompt"/);
  assert.match(desktop, /id="runVisualRequest"/);
  assert.match(desktop, /id="searchVisualRequest"/);
  assert.match(desktop, /src="\.\/visual-studio\.js"/);
  assert.match(controller, /document\.addEventListener\('click'/);
  const visualStart = desktop.indexOf('<section id="page-medical-visuals"');
  const visualEnd = desktop.indexOf('<section id="page-professional"', visualStart);
  assert.ok(visualStart >= 0 && visualEnd > visualStart, 'Image Studio section boundaries must be present');
  const visualSection = desktop.slice(visualStart, visualEnd);
  // Legacy helper names may remain in unrelated inline scripts elsewhere in phase12.html.
  // The regression requirement is that the replaced Image Studio UI itself has no old diagnostics/actions.
  assert.doesNotMatch(visualSection, /testTavilySearch|Test live Tavily connection|searchTrustedDiagrams|generateAiDiagram/);
});

test('explicit generate/create/draw requests route to visual generation', () => {
  assert.match(controller, /async function generateImage\(\)/);
  assert.match(controller, /api\('\/api\/diagrams\/generate-image'/);
  assert.match(desktop, /id=\"runVisualRequest\"/);
});

test('ordinary image requests search automatically and offer image generation when no source images are found', () => {
  assert.match(controller, /api\('\/api\/diagrams\/search'/);
  assert.match(controller, /generateAfterSearch/);
});

test('students are not asked to run a separate Tavily diagnostic or quota-consuming test', () => {
  assert.doesNotMatch(desktop, /diagnostics\/tavily|Test live Tavily|testTavilySearch/);
  assert.doesNotMatch(backend, /\/api\/diagnostics\/tavily/);
});

test('photorealistic image and teaching structure are prepared concurrently, then labels are overlaid on the same image', () => {
  assert.match(controller, /generate-image/);
  assert.match(controller, /Promise\.allSettled\(requests\)/);
  assert.match(controller, /visualOutputMode/);
  assert.match(desktop, /Accurate labelled teaching schematic \(recommended\)/);
  assert.match(controller, /annotate-image/);
  assert.match(controller, /ONE COMPOSITE IMAGE/);
  assert.match(controller, /position:absolute;inset:0/);
  assert.match(backend, /\/api\/diagrams\/annotate-image/);
});

test('uncertain labels are omitted instead of being displayed in a detached panel', () => {
  assert.match(controller, /No guessed arrows or labels were added/);
  assert.match(controller, /imageResult\.status === 'fulfilled'/);
  assert.match(backend, /No arrows or labels have been guessed/);
});
