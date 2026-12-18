import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const desktop = await readFile(path.join(root, 'phase12.html'), 'utf8');
const web = await readFile(path.join(root, 'web/phase12.html'), 'utf8');
test('desktop and web use the same CBT implementation', () => assert.equal(desktop, web));
test('examination centre exposes functioning offline and AI CBT entry points', () => {
  for (const id of ['mpOfflineCbt','mpOpenAiCbt','mpExamWorkspace','mpExamCourse','mpExamCount','mpExamDuration']) assert.match(desktop, new RegExp(`id=\"${id}\"`));
  assert.match(desktop, /addEventListener\('click',\(\)=>\{try\{startMcq\(\)/);
  assert.match(desktop, /window\.medpathApiFetch\('\/api\/questions\/generate'/);
});
test('question-bank builder supports topic filters, selecting bank questions and starting a custom CBT', () => {
  for (const id of ['mpCbtBuilder','mpCbtQuestionSearch','mpCbtTopicFilter','mpCbtTypeFilter','mpCbtSelectVisible','mpCbtClearSelection','mpCbtStartSelected']) assert.match(desktop, new RegExp(`id=\"${id}\"`));
  assert.match(desktop, /function renderCbtQuestionBuilder\(/);
  assert.match(desktop, /function startSelectedCbt\(/);
  assert.match(desktop, /startMcq\(rows\)/);
});
test('CBT question screen includes a calculation calculator with validated arithmetic input', () => {
  assert.match(desktop, /id=\"mpCbtCalculator\"/);
  assert.match(desktop, /data-calc-key/);
  assert.match(desktop, /Invalid expression/);
  assert.match(desktop, /isCalculationQuestion\(q\)\?\'open\'/);
});
test('generated AI questions can be launched as a CBT using the generated question set', () => {
  assert.match(desktop, /mpStartGeneratedCbt/);
  assert.match(desktop, /startMcq\(filtered\(mcqKey\(\)\)/);
});
test('AI MCQ generation accepts an 80-question request and generates it in exact five-question batches', () => {
  assert.match(desktop, /id="mpAiCount" type="number"[^>]*max="80"[^>]*value="80"/);
  assert.match(desktop, /count<1\|\|count>80/);
  assert.match(desktop, /for\(let offset=0;offset<count;offset\+=5\)/);
  assert.match(desktop, /count:batchCount/);
  assert.match(desktop, /Generated \$\{completed\} of \$\{count\} requested MCQs/);
});
test('theory generation accepts large requested counts and persists each completed batch', () => {
  assert.match(desktop, /id="theoryAiCount" type="number"[^>]*value="100"/);
  assert.match(desktop, /Number\.isSafeInteger\(count\)\|\|count<1/);
  assert.match(desktop, /for\(let offset=0;offset<count;offset\+=5\)/);
  assert.match(desktop, /count:batchCount/);
  assert.match(desktop, /localStorage\.setItem\(bankKey,JSON\.stringify\(bank\)\)/);
  assert.match(desktop, /Completed batches have been saved/);
});
