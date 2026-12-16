import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createAttempt, recordAnswer, setCurrentIndex, remainingSeconds, gradeAttempt } = require('../cbt-engine.js');
const questions = [
  { id: 'q1', question: 'One?', options: ['a','b','c','d'], answer: 'A', explanation: 'One is A.' },
  { id: 'q2', question: 'Two?', options: ['a','b','c','d'], answer: 'B', explanation: 'Two is B.' },
  { id: 'q3', question: 'Three?', options: ['a','b','c','d'], answer: 'C', explanation: 'Three is C.' }
];

test('creates a bounded attempt with a deterministic duration and selected question set', () => {
  const attempt = createAttempt(questions, { count: 2, durationSeconds: 600, now: 1000, random: () => 0 });
  assert.equal(attempt.questions.length, 2);
  assert.equal(attempt.status, 'in-progress');
  assert.equal(Date.parse(attempt.expiresAt) - Date.parse(attempt.startedAt), 600000);
});

test('persists answers and question position without mutating the original attempt', () => {
  const attempt = createAttempt(questions, { now: 1000, random: () => 0 });
  const answered = recordAnswer(attempt, 0, 'a');
  const moved = setCurrentIndex(answered, 2);
  assert.deepEqual(attempt.answers, {});
  assert.equal(moved.answers[0], 'A');
  assert.equal(moved.currentIndex, 2);
});

test('rejects invalid answer letters and question positions', () => {
  const attempt = createAttempt(questions, { now: 1000 });
  assert.throws(() => recordAnswer(attempt, 0, 'E'), /A to D/);
  assert.throws(() => recordAnswer(attempt, 8, 'A'), /position is invalid/);
  assert.throws(() => setCurrentIndex(attempt, -1), /position is invalid/);
});

test('calculates remaining time and clamps expired attempts to zero', () => {
  const attempt = createAttempt(questions, { now: 1000, durationSeconds: 60 });
  assert.equal(remainingSeconds(attempt, 1000), 60);
  assert.equal(remainingSeconds(attempt, 31000), 30);
  assert.equal(remainingSeconds(attempt, 62000), 0);
});

test('marks answers, percentage, unanswered count and review explanations', () => {
  const attempt = createAttempt(questions, { now: 1000, random: () => 0.999999 });
  const withAnswers = recordAnswer(recordAnswer(attempt, 0, 'A'), 1, 'D');
  const result = gradeAttempt(withAnswers, '2026-12-15T00:00:00.000Z');
  assert.equal(result.status, 'completed');
  assert.equal(result.score, 1);
  assert.equal(result.total, 3);
  assert.equal(result.percentage, 33);
  assert.equal(result.unanswered, 1);
  assert.equal(result.review[0].explanation, 'One is A.');
});

test('serialised in-progress attempt can be restored with its saved answers and deadline', () => {
  const started = createAttempt(questions, { now: 5000, durationSeconds: 900, random: () => 0.999999 });
  const answered = recordAnswer(started, 1, 'B');
  const restored = JSON.parse(JSON.stringify(answered));
  assert.equal(restored.status, 'in-progress');
  assert.equal(restored.answers[1], 'B');
  assert.equal(restored.expiresAt, answered.expiresAt);
  assert.equal(remainingSeconds(restored, 65000), 840);
});
