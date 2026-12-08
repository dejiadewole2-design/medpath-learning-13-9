// MedPath Learning 13.8 — gradebook validation and server-side academic calculations.
// This module has no database dependency so its rules can be tested independently.
const fail = (message) => { const error = new Error(message); error.code = 'GRADEBOOK_VALIDATION'; throw error; };
const text = (value, label, max, required=true) => {
  if (typeof value !== 'string') fail(`${label} must be text.`);
  const v=value.trim(); if(required && !v) fail(`${label} is required.`);
  if(v.length>max) fail(`${label} is too long (maximum ${max} characters).`);
  return v;
};
const numeric = (value,label,min,max) => { const n=Number(value); if(!Number.isFinite(n)||n<min||n>max) fail(`${label} must be between ${min} and ${max}.`); return n; };
export function validateBands(input) {
  if(!Array.isArray(input)||input.length<1||input.length>20) fail('Provide between 1 and 20 grading boundaries.');
  const seen=new Set();
  const bands=input.map((b)=>{
    if(!b||typeof b!=='object') fail('Each grading boundary must be an object.');
    const min=numeric(b.min,'Grade boundary',0,100), point=numeric(b.point,'Grade point',0,10), grade=text(b.grade,'Grade label',8).toUpperCase();
    if(seen.has(min)) fail('Grade boundaries must be unique.'); seen.add(min);
    return {min,grade,point};
  }).sort((a,b)=>b.min-a.min);
  if(!seen.has(0)) fail('The grading scale must include a boundary at 0.');
  for(let i=1;i<bands.length;i++) if(bands[i-1].point<bands[i].point) fail('Grade points must not increase as score boundaries decrease.');
  return bands;
}
export function gradeFor(score,bands){ return bands.find(b=>score>=b.min) || {grade:'—',point:0}; }
export function validateGradebook(input) {
  if(!input||typeof input!=='object'||Array.isArray(input)) fail('Invalid gradebook payload.');
  const programmeKey=text(input.programmeKey,'Programme key',64);
  if(!/^[a-z0-9][a-z0-9_-]*$/i.test(programmeKey)) fail('Programme key contains unsupported characters.');
  const programmeName=text(input.programmeName,'Programme name',120);
  const level=text(input.level,'Academic level',40);
  const bands=validateBands(input.bands);
  if(!Array.isArray(input.records)||input.records.length>500) fail('A gradebook can contain at most 500 course records.');
  const ids=new Set(), duplicates=new Set();
  const records=input.records.map((r,index)=>{
    if(!r||typeof r!=='object'||Array.isArray(r)) fail(`Course record ${index+1} is invalid.`);
    const id=text(r.id,`Course record ${index+1} ID`,100);
    if(ids.has(id)) fail(`Duplicate course record ID: ${id}.`); ids.add(id);
    const course=text(r.course,`Course title in record ${index+1}`,160);
    const courseCode=text(typeof r.courseCode==='string'?r.courseCode:'','Course code',24,false).toUpperCase();
    const session=text(r.session,`Academic session in ${course}`,20);
    const semester=text(r.semester,`Semester in ${course}`,40);
    const units=numeric(r.units,`Credit units for ${course}`,0.5,30);
    const status=['registered','in-progress','completed','withdrawn'].includes(r.status)?r.status:null;
    if(!status) fail(`Invalid course status for ${course}.`);
    const dupeKey=[session.toLowerCase(),semester.toLowerCase(),(courseCode||course).toLowerCase()].join('|');
    if(duplicates.has(dupeKey)) fail(`${course} appears more than once in the same session and semester.`); duplicates.add(dupeKey);
    if(!Array.isArray(r.components)||r.components.length>20) fail(`Course ${course} must have no more than 20 assessment components.`);
    const components=r.components.map((c,j)=>{
      if(!c||typeof c!=='object') fail(`Assessment ${j+1} in ${course} is invalid.`);
      const name=text(c.name||'Assessment',`Assessment name in ${course}`,80);
      const weight=numeric(c.weight,`Assessment weight in ${course}`,0,100);
      const score=(c.score===null||c.score===undefined||c.score==='')?null:numeric(c.score,`Assessment score in ${course}`,0,100);
      return {name,score,weight};
    });
    let score=null,grade='',gradePoint=null;
    if(status==='completed'){
      if(!components.length||components.some(c=>c.score===null)) fail(`Completed course ${course} needs a score for every assessment component.`);
      const total=components.reduce((n,c)=>n+c.weight,0);
      if(Math.abs(total-100)>0.001) fail(`Assessment weights for ${course} must total 100%; received ${total.toFixed(2)}%.`);
      score=components.reduce((n,c)=>n+c.score*c.weight/100,0);
      const g=gradeFor(score,bands); grade=g.grade; gradePoint=g.point;
    }
    const updated=typeof r.updated==='string'&&!Number.isNaN(Date.parse(r.updated))?new Date(r.updated).toISOString():new Date().toISOString();
    return {id,course,courseCode,session,semester,units,status,components,score,grade,gradePoint,updated};
  });
  return {programmeKey,programmeName,level,bands,records};
}

export function calculateAcademicSummary(records) {
  const completed=(Array.isArray(records)?records:[]).filter(r=>r.status==='completed'&&Number.isFinite(Number(r.gradePoint))&&Number(r.units)>0);
  const summarize=(rows)=>{
    const credits=rows.reduce((n,r)=>n+Number(r.units),0);
    const quality=rows.reduce((n,r)=>n+Number(r.gradePoint)*Number(r.units),0);
    const weighted=rows.reduce((n,r)=>n+Number(r.score)*Number(r.units),0);
    return {gpa:credits?Number((quality/credits).toFixed(4)):null,credits:Number(credits.toFixed(2)),weightedAverage:credits?Number((weighted/credits).toFixed(4)):null,completedCourses:rows.length};
  };
  const bySemester=new Map();
  for(const r of completed){const k=`${r.session||'Unspecified session'} · ${r.semester||'Unspecified semester'}`;if(!bySemester.has(k))bySemester.set(k,[]);bySemester.get(k).push(r);}
  return {...summarize(completed),semesters:[...bySemester.entries()].map(([name,rows])=>({name,...summarize(rows)})).sort((a,b)=>a.name.localeCompare(b.name))};
}
