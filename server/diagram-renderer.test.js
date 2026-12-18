import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);const renderer=require('../diagram-renderer.js');
const spec={title:'Specimen workflow',nodes:[{id:'a',label:'Collection',description:'Correct patient and sample'},{id:'b',label:'Analysis',description:'Validated method and controls'},{id:'c',label:'Reporting',description:'Review and communicate results'}],edges:[{from:'a',to:'b',label:'Transport'},{from:'b',to:'c',label:'Verified result'}]};
test('renders safe SVG nodes and directional connections',()=>{const svg=renderer.renderDiagram(spec);assert.match(svg,/<svg/);assert.match(svg,/marker-end/);assert.match(svg,/Collection/);assert.match(svg,/Verified result/);});
test('escapes model-supplied labels instead of inserting raw SVG or HTML',()=>{const svg=renderer.renderDiagram({...spec,title:'<script>alert(1)</script>',nodes:spec.nodes.map((n,i)=>({...n,label:i===0?'<img src=x onerror=alert(1)>':n.label}))});assert.doesNotMatch(svg,/<script>|<img/);assert.match(svg,/&lt;script&gt;/);});
test('rejects missing nodes, duplicate IDs and invalid connections',()=>{assert.throws(()=>renderer.renderDiagram({title:'Empty',nodes:[],edges:[]}),/between 2 and 12/);assert.throws(()=>renderer.renderDiagram({title:'Duplicate',nodes:[{id:'a',label:'A'},{id:'a',label:'B'}],edges:[{from:'a',to:'b'}]}),/unique/);assert.throws(()=>renderer.renderDiagram({title:'Bad edge',nodes:[{id:'a',label:'A'},{id:'b',label:'B'}],edges:[{from:'a',to:'c'}]}),/invalid node/);assert.throws(()=>renderer.renderDiagram({title:'No edge',nodes:[{id:'a',label:'A'},{id:'b',label:'B'}],edges:[]}),/between 1 and 20/);});
test('wraps long node text to bounded line counts',()=>{const lines=renderer.wrapText('This is a very long explanatory label for a diagram node',12,2);assert.ok(lines.length<=2);assert.ok(lines[1].endsWith('…'));});


test('renders a dedicated cardiac electrical-conduction schematic with standard anatomical labels', () => {
  const svg = renderer.renderCardiacConductionDiagram();
  assert.match(svg, /Electrical conduction system of the heart/);
  for (const label of ['Sinoatrial (SA) node', 'Atrial conduction pathways', 'Atrioventricular (AV) node', 'Atrioventricular bundle (Bundle of His)', 'Right bundle branch', 'Left bundle branch', 'Purkinje fibres']) assert.ok(svg.includes(label), `Missing ${label}`);
  assert.ok(svg.includes('marker-end="url(#condArrow)"'));
  assert.doesNotMatch(svg, /Lacirele|Eifcarrera|Doutale|Houthell/);
});
