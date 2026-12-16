import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const rootHtml = readFileSync(resolve('../phase12.html'), 'utf8');
const webHtml = readFileSync(resolve('../web/phase12.html'), 'utf8');

function getExamAlignment(programme) {
  const start = rootHtml.indexOf('function getProgrammeExamAlignmentInstruction(){');
  const end = rootHtml.indexOf('\nconst modeInstructions=', start);
  assert.notEqual(start, -1, 'programme exam-alignment helper must exist');
  assert.notEqual(end, -1, 'programme exam-alignment helper must end before mode guidance');
  const helper = rootHtml.slice(start, end);
  return new Function('programme', `${helper}; return getProgrammeExamAlignmentInstruction();`)(programme);
}

test('desktop and web Tutor sources are identical', () => {
  assert.equal(rootHtml, webHtml);
});

test('programme exam alignment helper is in the Tutor handler scope and has four separate pathways', () => {
  assert.match(rootHtml, /function getProgrammeExamAlignmentInstruction\(\)/);
  assert.doesNotMatch(rootHtml, /\bprogrammeExamAlignmentInstruction\b/);
  assert.match(getExamAlignment('medicine-surgery'), /MBBS question styles/);
  assert.match(getExamAlignment('pharmacy'), /pharmaceutical calculations/);
  assert.match(getExamAlignment('medical-laboratory-science'), /laboratory practicals/);
  assert.match(getExamAlignment('nursing'), /nursing care plans/);
});

test('Tutor sends to the authenticated chat endpoint with academic and continuity context', () => {
  assert.match(rootHtml, /window\.medpathApiFetch\('\/api\/tutor\/chat'/);
  for (const field of ['message', 'history', 'mode', 'course', 'topic', 'programme:programmeName', 'level:currentLevel', 'semester:', 'courseObjectives:', 'learnerProgress', 'attachments', 'systemInstruction']) {
    assert.ok(rootHtml.includes(field), `Tutor request must include ${field}`);
  }
  assert.match(rootHtml, /getProgrammeExamAlignmentInstruction\(\)/);
  assert.match(rootHtml, /The MedPath AI service returned an unreadable response/);
  assert.match(rootHtml, /Your question remains saved in this conversation/);
});

test('Tutor retains the full teaching-mode set', () => {
  for (const mode of ['explain', 'socratic', 'quiz', 'clinical', 'summarise', 'plan', 'diagnose']) {
    assert.match(rootHtml, new RegExp(`\\b${mode}:`));
  }
});
