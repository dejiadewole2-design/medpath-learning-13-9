import test from 'node:test';
import assert from 'node:assert/strict';
import { validateImageAnnotations } from './image-annotations.js';

test('accepts only requested labels with bounded high-confidence coordinates', () => {
  const result = validateImageAnnotations({ annotations: [
    { label: 'Renal cortex', anchor: { x: 220, y: 310 }, labelPosition: { x: 90, y: 120 }, confidence: 0.96 },
    { label: 'Unrequested structure', anchor: { x: 10, y: 10 }, labelPosition: { x: 200, y: 200 }, confidence: 1 }
  ] }, ['Renal cortex', 'Renal medulla']);
  assert.deepEqual(result.annotations.map(x => x.label), ['Renal cortex']);
  assert.deepEqual(result.unplacedLabels, ['Renal medulla']);
});

test('rejects low-confidence, out-of-bounds, duplicate and malformed annotations', () => {
  const result = validateImageAnnotations({ annotations: [
    { label: 'A', anchor: { x: 100, y: 100 }, labelPosition: { x: 300, y: 300 }, confidence: 0.89 },
    { label: 'B', anchor: { x: 1001, y: 100 }, labelPosition: { x: 300, y: 300 }, confidence: 0.99 },
    { label: 'C', anchor: { x: 100, y: 100 }, labelPosition: { x: 120, y: 120 }, confidence: 0.99 },
    { label: 'D', anchor: { x: 100, y: 100 }, labelPosition: { x: 300, y: 300 }, confidence: 0.99 },
    { label: 'D', anchor: { x: 200, y: 200 }, labelPosition: { x: 500, y: 500 }, confidence: 0.99 }
  ] }, ['A', 'B', 'C', 'D']);
  assert.deepEqual(result.annotations.map(x => x.label), ['D']);
  assert.deepEqual(result.unplacedLabels, ['A', 'B', 'C']);
});

test('rejects overlapping label boxes so annotations remain readable', () => {
  const result = validateImageAnnotations({ annotations: [
    { label: 'Left renal cortex', anchor: { x: 180, y: 300 }, labelPosition: { x: 200, y: 150 }, confidence: 0.99 },
    { label: 'Right renal cortex', anchor: { x: 820, y: 300 }, labelPosition: { x: 220, y: 155 }, confidence: 0.99 }
  ] }, ['Left renal cortex', 'Right renal cortex']);
  assert.equal(result.annotations.length, 1);
  assert.deepEqual(result.unplacedLabels, ['Right renal cortex']);
});
