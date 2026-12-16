import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveProgrammeProfile,buildProgrammeSystemContext} from './programme-profiles.js';

test('resolves all four programme-specific tutor identities',()=>{
  assert.equal(resolveProgrammeProfile('Medicine & Surgery').id,'medicine-surgery');
  assert.equal(resolveProgrammeProfile('Pharmacy').id,'pharmacy');
  assert.equal(resolveProgrammeProfile('Medical Laboratory Science (Med Lab)').id,'medical-laboratory-science');
  assert.equal(resolveProgrammeProfile('Nursing Science (B.N.Sc.)').id,'nursing');
});
test('each tutor has a distinct reasoning workflow and assessment model',()=>{
  const profiles=['Medicine & Surgery','Pharmacy','Medical Laboratory Science','Nursing'].map(programme=>buildProgrammeSystemContext({programme,level:'300 Level',course:'Foundations',topic:'Core concepts'}));
  assert.equal(new Set(profiles).size,4);
  assert.match(profiles[0],/differential diagnoses/);
  assert.match(profiles[1],/formulation principles/);
  assert.match(profiles[2],/specimen to result/);
  assert.match(profiles[3],/nursing-care sequence/);
  assert.match(profiles[1],/Do not use MBBS professional exams/);
  assert.match(profiles[2],/Do not default to MBBS clinical OSCEs/);
  assert.match(profiles[3],/Do not use MBBS professional exams or physician-only differential-diagnosis structures/);
});
test('course and learner context is included without inventing outcomes',()=>{
  const prompt=buildProgrammeSystemContext({programme:'Pharmacy',level:'100 Level',course:'CHM101',topic:'Acids and bases',progress:'Needs practice with pH calculations'});
  assert.match(prompt,/CHM101/);assert.match(prompt,/Needs practice with pH calculations/);assert.match(prompt,/Do not invent official course objectives/);
});
test('rejects unrecognised programmes rather than silently assigning MBBS',()=>{
  assert.equal(resolveProgrammeProfile('Veterinary Medicine'),null);
});

test('resolves internal programme IDs and carries curriculum provenance into tutor prompts',()=>{
  assert.equal(resolveProgrammeProfile('medicine-surgery').id,'medicine-surgery');
  assert.equal(resolveProgrammeProfile('medical-laboratory-science').id,'medical-laboratory-science');
  const prompt=buildProgrammeSystemContext({programme:'nursing',level:'300 Level',course:'Nursing Process',topic:'Care planning'});
  assert.match(prompt,/CURRICULUM PROVENANCE/);
  assert.match(prompt,/2016–2020/);
  assert.match(prompt,/not proof of current registration or examinability/);
});
