import test from 'node:test';
import assert from 'node:assert/strict';
import curriculumRegistry from '../programme-curriculum.js';

const { REGISTRY, getProgrammeCurriculum, validateProgrammeCourse } = curriculumRegistry;

test('all four programme catalogues have distinct level ranges and source provenance', () => {
  assert.deepEqual(Object.keys(REGISTRY.programmes), ['medicine-surgery','pharmacy','medical-laboratory-science','nursing']);
  assert.deepEqual(REGISTRY.programmes['medicine-surgery'].levels, ['100 Level','200 Level','300 Level','400 Level','500 Level','600 Level']);
  for (const id of ['pharmacy','medical-laboratory-science','nursing']) {
    assert.deepEqual(REGISTRY.programmes[id].levels, ['100 Level','200 Level','300 Level','400 Level','500 Level','600 Level']);
    assert.ok(REGISTRY.programmes[id].sourceLabel.length > 20);
    assert.equal(REGISTRY.programmes[id].currentCourseListVerified, false);
  }
});

test('validates a course within the selected programme and level', () => {
  const result = validateProgrammeCourse({ programme:'medicine-surgery', level:'100 Level', courseCode:'CHM 111', courseName:'General Physical Chemistry', semester:'First Semester' });
  assert.equal(result.valid, true);
  assert.equal(result.course.code, 'CHM 111');
  assert.equal(result.course.semester, 'First Semester');
  assert.equal(result.curriculumStatus, 'provisional');
});

test('rejects cross-programme or wrong-level course selection', () => {
  const wrongProgramme = validateProgrammeCourse({ programme:'nursing', level:'100 Level', courseCode:'PCH 312', courseName:'Pharmaceutical Organic Chemistry I' });
  assert.equal(wrongProgramme.valid, false);
  const wrongLevel = validateProgrammeCourse({ programme:'pharmacy', level:'600 Level', courseCode:'PCO 500' });
  assert.equal(wrongLevel.valid, false);
});

test('requires a substantial approved outline for a student-added course', () => {
  const missing = validateProgrammeCourse({ programme:'pharmacy', level:'300 Level', courseCode:'NEW 301', courseName:'New subject' });
  assert.equal(missing.valid, false);
  const custom = validateProgrammeCourse({ programme:'pharmacy', level:'300 Level', courseCode:'NEW 301', courseName:'New subject', semester:'First Semester', courseOutline:'Approved course outline: aims, learning objectives, weekly topics, assessment requirements and reference texts for this subject.' });
  assert.equal(custom.valid, true);
  assert.equal(custom.curriculumStatus, 'student-supplied');
});

test('does not treat a historical course list as a verified current registration list', () => {
  const nursing = validateProgrammeCourse({ programme:'nursing', level:'200 Level', courseCode:'NSG 200' });
  assert.equal(nursing.valid, true);
  assert.equal(nursing.currentCourseListVerified, false);
  assert.match(nursing.sourceLabel, /2016–2020/);
});

test('rejects a course that belongs to another level in the same programme', () => {
  const result = validateProgrammeCourse({ programme:'medicine-surgery', level:'100 Level', courseCode:'ANA 211', courseName:'Gross Anatomy: Upper & Lower Limbs' });
  assert.equal(result.valid, false);
  assert.match(result.reason, /200 Level/);
});

test('all four programmes expose 100–600 workspaces without inventing missing course lists', () => {
  for (const programme of ['medicine-surgery','pharmacy','medical-laboratory-science','nursing']) {
    const curriculum=getProgrammeCurriculum(programme);
    assert.deepEqual(curriculum.levels,['100 Level','200 Level','300 Level','400 Level','500 Level','600 Level']);
  }
  const noOutline=validateProgrammeCourse({programme:'pharmacy',level:'600 Level',courseCode:'PHA 601',courseName:'Advanced Pharmacy Practice',semester:'First Semester'});
  assert.equal(noOutline.valid,false);
  assert.match(noOutline.reason,/course outline/);
  const withOutline=validateProgrammeCourse({programme:'pharmacy',level:'600 Level',courseCode:'PHA 601',courseName:'Advanced Pharmacy Practice',semester:'First Semester',courseOutline:'Approved course outline: '+('advanced pharmacy practice and supervised clinical services. '.repeat(3))});
  assert.equal(withOutline.valid,true);
  assert.equal(withOutline.curriculumStatus,'student-supplied-outline');
});
