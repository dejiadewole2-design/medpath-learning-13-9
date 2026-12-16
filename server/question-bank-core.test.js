import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { isLegacySeedQuestion, removeLegacySeedQuestions, mergeQuestionBanks } = require('../question-bank-core.js');

test('recognises only the retired legacy seed markers', () => {
  assert.equal(isLegacySeedQuestion({ id: 'legacy-CHM101-1' }), true);
  assert.equal(isLegacySeedQuestion({ source: 'Existing course question bank' }), true);
  assert.equal(isLegacySeedQuestion({ id: 'ai-1', source: 'AI-generated' }), false);
  assert.equal(isLegacySeedQuestion({ id: 'student-1', source: 'Student-added' }), false);
});

test('removes legacy seeded MCQs but preserves AI-generated and student-added questions', () => {
  const bank = { courses: [{ code: 'BCH 211', topics: [{ name: 'Biochemistry', questions: [
    { id: 'legacy-BCH211-1', source: 'Existing course question bank' },
    { id: 'ai-1', source: 'AI-generated' },
    { id: 'student-1', source: 'Student-added' }
  ] }] }] };
  const result = removeLegacySeedQuestions(bank);
  assert.equal(result.removedCount, 1);
  assert.deepEqual(result.bank.courses[0].topics[0].questions.map(q => q.id), ['ai-1', 'student-1']);
});

test('cleanup is idempotent and leaves course/topic structure intact', () => {
  const bank = { courses: [{ code: 'GST 111', topics: [{ name: 'Communication', questions: [
    { id: 'legacy-GST111-1', source: 'Existing course question bank' }
  ] }] }] };
  const first = removeLegacySeedQuestions(bank);
  const second = removeLegacySeedQuestions(first.bank);
  assert.equal(first.removedCount, 1);
  assert.equal(second.removedCount, 0);
  assert.equal(second.bank.courses[0].topics[0].name, 'Communication');
  assert.deepEqual(second.bank.courses[0].topics[0].questions, []);
});

test('repairs a malformed bank container without throwing', () => {
  const result = removeLegacySeedQuestions(null);
  assert.equal(result.removedCount, 0);
  assert.deepEqual(result.bank, { courses: [] });
});

test('merges downloaded banks without overwriting local questions or mixing semesters',()=>{
  const local={courses:[{code:'BIO 101',name:'Biology',semester:'First Semester',topics:[{name:'Cells',questions:[{question:'Local question'},{question:'Shared question'}]}]}]};
  const remote={courses:[{code:'BIO 101',name:'Biology',semester:'First Semester',topics:[{name:'Cells',questions:[{question:'Shared question'},{question:'Downloaded question'}]}]},{code:'BIO 101',name:'Biology',semester:'Second Semester',topics:[{name:'Genetics',questions:[{question:'Second semester question'}]}]}]};
  const result=mergeQuestionBanks(local,remote);
  assert.equal(result.addedCount,2);
  assert.equal(result.bank.courses.length,2);
  assert.deepEqual(result.bank.courses[0].topics[0].questions.map(q=>q.question),['Local question','Shared question','Downloaded question']);
  assert.equal(result.bank.courses[1].semester,'Second Semester');
});

test('merging an empty or malformed cloud bank preserves local records',()=>{
  const local={courses:[{code:'CHM 101',topics:[{name:'Chemistry',questions:[{question:'Keep me'}]}]}]};
  const result=mergeQuestionBanks(local,{courses:'invalid'});
  assert.equal(result.addedCount,0);
  assert.equal(result.bank.courses[0].topics[0].questions[0].question,'Keep me');
});
