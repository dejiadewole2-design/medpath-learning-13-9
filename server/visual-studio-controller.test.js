import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../visual-studio.js', import.meta.url), 'utf8');

function harness(apiHandler) {
  const calls = [];
  const listeners = {};
  const makeElement = (id, initial = {}) => ({
    id, value: '', disabled: false, textContent: '', innerHTML: '',
    selectedOptions: [], classList: { add() {}, remove() {}, contains() { return false; } },
    addEventListener(type, fn) { this[`on${type}`] = fn; },
    ...initial
  });
  const elements = Object.fromEntries([
    'diagramAiStatus', 'diagramUnifiedPrompt', 'diagramSearchResults', 'diagramAiResult',
    'diagramType', 'diagramCourseOutline', 'visualOutputMode', 'tutorCourse', 'runVisualRequest', 'searchVisualRequest',
    'explainGeneratedDiagram', 'tutorPrompt', 'title', 'crumb'
  ].map(id => [id, makeElement(id)]));
  elements.diagramUnifiedPrompt.value = 'Generate a labelled illustration of the nephron';
  elements.diagramType.value = 'concept-map';
  elements.visualOutputMode.value = 'photorealistic';
  elements.diagramAiResult.classList = { add() { this.hidden = true; }, remove() { this.hidden = false; }, contains() { return false; } };
  const document = {
    getElementById: id => elements[id] || null,
    addEventListener(type, fn) { listeners[type] = fn; },
    querySelectorAll() { return []; },
    querySelector() { return null; }
  };
  const context = {
    document,
    window: {
      medpathAuthSession: () => ({ access_token: 'test-session' }),
      medpathApiFetch: async (path, options) => {
        calls.push({ path, options });
        const data = await apiHandler(path, options);
        return { ok: true, status: 200, json: async () => data };
      },
      MedPathDiagramRenderer: { renderDiagram: () => '<svg></svg>', renderCardiacConductionDiagram: () => '<svg aria-label="cardiac conduction"></svg>' }
    },
    navigator: { onLine: true },
    localStorage: { getItem(key) { return ({ 'medpath.selectedProgramme': 'medicine-surgery', 'medpath.selectedLevel': '100 Level', 'medpath.selectedProgrammeName': 'Medicine & Surgery' })[key] || null; } },
    URL, AbortSignal, setTimeout, clearTimeout, console
  };
  vm.runInNewContext(source, context, { filename: 'visual-studio.js' });
  return { calls, listeners, elements, context };
}

test('Generate image button click runs image, teaching-content and same-image annotation requests', async () => {
  const jpeg = ' /9j/2Q== '.trim();
  const h = harness(async path => {
    if (path === '/api/diagrams/generate') return { diagram: { title: 'Nephron', description: 'Teaching diagram', nodes: [{ id: 'n1', label: 'Renal cortex' }], edges: [], limitations: 'Verify against atlas.' } };
    if (path === '/api/diagrams/generate-image') return { mimeType: 'image/jpeg', imageBase64: jpeg };
    if (path === '/api/diagrams/annotate-image') return { annotations: [{ label: 'Renal cortex', anchor: { x: 500, y: 400 }, labelPosition: { x: 200, y: 200 } }], unplacedLabels: [] };
    throw new Error(`Unexpected route ${path}`);
  });
  const target = { closest: selector => selector === '#runVisualRequest' ? h.elements.runVisualRequest : null };
  h.listeners.click({ target, preventDefault() {} });
  for (let i = 0; i < 30 && h.elements.runVisualRequest.disabled; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(h.calls.map(x => x.path).sort(), ['/api/diagrams/annotate-image', '/api/diagrams/generate', '/api/diagrams/generate-image'].sort());
  const annotation = h.calls.find(x => x.path.endsWith('annotate-image'));
  assert.equal(JSON.parse(annotation.options.body).mimeType, 'image/jpeg');
  assert.match(h.elements.diagramAiResult.innerHTML, /data:image\/jpeg;base64/);
  assert.match(h.elements.diagramAiResult.innerHTML, /ONE COMPOSITE IMAGE/);
  assert.match(h.elements.diagramAiResult.innerHTML, /Renal cortex/);
  assert.equal(h.elements.runVisualRequest.disabled, false);
});

test('Search images button calls search route without starting a generation request', async () => {
  const h = harness(async path => {
    if (path === '/api/diagrams/search') return { images: [], repositoryLinks: [], warnings: [] };
    throw new Error(`Unexpected route ${path}`);
  });
  const target = { closest: selector => selector === '#searchVisualRequest' ? h.elements.searchVisualRequest : null };
  h.listeners.click({ target, preventDefault() {} });
  for (let i = 0; i < 30 && h.elements.searchVisualRequest.disabled; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(h.calls.map(x => x.path), ['/api/diagrams/search']);
  assert.match(h.elements.diagramSearchResults.innerHTML, /Generate an image instead/);
});


test('Heart electrical-conduction request produces the correct dedicated schematic without a generic image model', async () => {
  const h = harness(async path => { throw new Error(`No network request expected for deterministic cardiac conduction diagram: ${path}`); });
  h.elements.diagramUnifiedPrompt.value = 'Electrical pathway of the heart';
  h.elements.visualOutputMode.value = 'schematic';
  const target = { closest: selector => selector === '#runVisualRequest' ? h.elements.runVisualRequest : null };
  h.listeners.click({ target, preventDefault() {} });
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(h.calls.length, 0);
  assert.match(h.elements.diagramAiResult.innerHTML, /Electrical conduction system of the heart/);
  assert.match(h.elements.diagramAiResult.innerHTML, /Sinoatrial \(SA\) node/);
  assert.match(h.elements.diagramAiResult.innerHTML, /Purkinje fibres/);
  assert.match(h.elements.diagramAiStatus.textContent, /generated locally/);
  assert.equal(h.elements.runVisualRequest.disabled, false);
});
