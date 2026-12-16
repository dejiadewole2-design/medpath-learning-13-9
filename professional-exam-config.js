/* Programme-specific professional examination blueprints. Formats and eligibility are source-labelled. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.MedPathProfessionalExamConfig=api;})(typeof window!=='undefined'?window:globalThis,function(){
const FORMATS={
 mcq:{id:'mcq',label:'Written MCQ / SBA',mode:'objective'},
 saq:{id:'saq',label:'Short-answer questions (SAQ)',mode:'written'},
 essay:{id:'essay',label:'Essay / structured written paper',mode:'written'},
 clinical_case:{id:'clinical_case',label:'Clinical / professional case',mode:'written'},
 osce:{id:'osce',label:'OSCE station',mode:'station'},
 ospe:{id:'ospe',label:'OSPE / spotter station',mode:'station'},
 practical:{id:'practical',label:'Practical / bench station',mode:'station'},
 viva:{id:'viva',label:'Viva voce / oral examination',mode:'oral'}
};
const PROGRAMMES={
 'medicine-surgery':{
  id:'medicine-surgery',title:'MBBS Professional Examination Simulator',badge:'MEDICINE & SURGERY · MBBS',
  notice:'The four professional stages are the stages requested for MedPath. Their exact IUO timing, subject allocation and current assessment blueprint must be checked against the current College handbook; this configuration does not claim to be the official IUO examination timetable.',
  sourceStatus:'user-requested stage structure; current IUO stage mapping not independently verified',
  sourceUrls:['https://www.mdcn.gov.ng/public/storage/documents/document_524978506.pdf','https://iuokada.edu.ng/wp-content/uploads/2023/05/IUO_Prospectus-4.pdf'],
  stages:[
   {id:'first-professional',name:'First Professional',levelHint:'Basic medical sciences',subjects:['Anatomy','Physiology','Medical Biochemistry'],formats:['mcq','saq','essay','ospe','viva'],questionCountDefault:20},
   {id:'second-professional',name:'Second Professional',levelHint:'Paraclinical sciences',subjects:['Pathology','Pharmacology','Medical Microbiology','Haematology','Chemical Pathology'],formats:['mcq','saq','essay','ospe','viva'],questionCountDefault:20},
   {id:'third-professional',name:'Third Professional',levelHint:'Clinical and community disciplines',subjects:['Community Medicine','Forensic Medicine','Ophthalmology','Otorhinolaryngology (ENT)'],formats:['mcq','saq','essay','clinical_case','osce','viva'],questionCountDefault:15},
   {id:'final-professional',name:'Final Professional',levelHint:'Clinical professional practice',subjects:['Medicine','Surgery','Obstetrics & Gynaecology','Paediatrics'],formats:['mcq','saq','essay','clinical_case','osce','viva'],questionCountDefault:15}
  ]
 },
 pharmacy:{
  id:'pharmacy',title:'Pharmacy Professional Qualifying Examination Simulator',badge:'PHARMACY · PCN PEP',
  notice:'Pharmacy has two separate practice pathways: course-based PharmD/Pharmacy professional practice for current students, and the PCN Pre-registration Examination for Pharmacists (PEP) after required internship. PEP is not a 500-Level undergraduate examination. The current PCN PEP manual remains the controlling blueprint for eligible candidates.',
  sourceStatus:'official PCN PEP exists; current detailed question blueprint and official time/question count not retrieved',
  sourceUrls:['https://pcn.gov.ng/registrations/pharmacist/','https://pcn.gov.ng/about-pharmacy-council-nigeria/department-units/education-and-training-department/','https://pcn.gov.ng/about-pharmacy-council-nigeria/publications/','https://pcn.gov.ng/wp-content/uploads/2024/11/Registration-and-Licensing-Regulations-1.pdf'],
  stages:[
   {id:'pharmacy-course-practice',name:'Pharmacy Course & Professional Practice Simulation',levelHint:'Undergraduate Pharmacy course-based assessment; use the student’s current registered course and approved outline',subjects:['Pharmaceutics','Pharmaceutical Chemistry','Pharmacology & Therapeutics','Pharmacognosy','Clinical Pharmacy','Pharmacy Practice','Dispensing','Pharmacy Law & Ethics'],formats:['mcq','saq','essay','clinical_case','practical','viva'],questionCountDefault:10,practiceOnly:true,formatNote:'These are MedPath course-based practice formats, not a claim about a current IUO professional-year or PCN examination blueprint.'},
   {id:'pcn-pep',name:'PCN Pre-registration Examination for Pharmacists (PEP)',levelHint:'After required internship / practical training',eligibility:'Post-internship. This practice simulator does not determine registration or examination eligibility.',subjects:['Pharmaceutics','Pharmaceutical Chemistry','Pharmacology & Therapeutics','Pharmacognosy','Clinical Pharmacy','Pharmacy Practice','Pharmacy Law & Ethics','Medication Safety'],formats:['mcq'],questionCountDefault:20,practiceOnly:true}
  ]
 },
 'medical-laboratory-science':{
  id:'medical-laboratory-science',title:'Medical Laboratory Science Professional Examination Simulator',badge:'MEDICAL LABORATORY SCIENCE · BMLS',
  notice:'The stage structure and format below are taken from the IUO Prospectus 2016–2020. The prospectus is historical; confirm the current cohort’s MLSCN/IUO requirements before treating it as the live examination blueprint.',
  sourceStatus:'historical IUO Prospectus 2016–2020; current cohort arrangement not independently verified',
  sourceUrls:['https://iuokada.edu.ng/wp-content/uploads/2023/05/IUO_Prospectus-4.pdf','https://healthsciences.iuokada.edu.ng/department-of-medical-laboratory-science-vision-and-mission-statement/'],
  stages:[
   {id:'first-professional',name:'First Professional Examination',levelHint:'400 Level · prerequisite for progression to 500 Level in the historical prospectus',subjects:['Medical Microbiology','Parasitology','Haematology','Blood Transfusion Science','Histopathology','Clinical Chemistry'],formats:['mcq','practical','viva'],questionCountDefault:50,officialMcqCount:50,practicalRule:'The historical prospectus describes practical examination in Medical Microbiology, Parasitology, Haematology, Blood Transfusion Science, Histopathology and Clinical Chemistry. Candidates attempt Parasitology and any four of the other core subjects.',passRule:'A pass in the First Professional Examination is stated as a prerequisite for 500 Level in the historical prospectus.'},
   {id:'final-professional',name:'Final Professional Examination',levelHint:'500 Level · specialty-based',subjects:['Chemical Pathology','Haematology & Blood Transfusion Science','Histopathology','Medical Microbiology'],formats:['mcq','practical','viva'],questionCountDefault:50,officialMcqCount:50,practicalRule:'The historical prospectus describes 50 practical-related MCQs in the candidate’s area of specialty, plus practical and oral examinations in that specialty.',passRule:'The historical prospectus states a 50% pass mark in both examinations.'}
  ]
 },
 nursing:{
  id:'nursing',title:'Nursing Professional Qualifying Examination Simulator',badge:'NURSING SCIENCE · BNSc',
  notice:'NMCN distinguishes General Nursing and Midwifery professional qualifying examinations. University BNSc students are indexed for General Nursing at 200 Level and for Midwifery at the end of the five-year programme after passing the General Nursing Professional Examination. Confirm the student’s indexing and cohort rules with NMCN/IUO.',
  sourceStatus:'current NMCN indexing and Examination Division information; OSCE is supported by the General Nursing circular; detailed current marking blueprints must be confirmed with NMCN/IUO',
  sourceUrls:['https://nmcn.gov.ng/indexing.html','https://nmcn.gov.ng/unitexam.html','https://nmcn.gov.ng/unitreg.html','https://www.nmcn.gov.ng/docs/Old%20circulars/OSCE_circular.pdf','https://iuokada.edu.ng/igbinedion-universitys-cbt-centre-approved-for-final-midwifery-exams/'],
  stages:[
   {id:'general-nursing-qualifying',name:'NMCN Professional Qualifying Examination for General Nurses',levelHint:'General Nursing pathway · indexing and eligibility rules apply',subjects:['Fundamentals of Nursing','Medical-Surgical Nursing','Maternal & Child Health','Community Health Nursing','Mental Health Nursing','Nursing Pharmacology','Nursing Ethics','Patient Safety'],formats:['mcq','saq','practical','osce','viva'],questionCountDefault:20,osceNote:'NMCN introduced OSCE for the Professional Examination for General Nurses. NMCN also describes oral/practical examiners; use current Council guidance for station and marking standards.'},
   {id:'midwifery-qualifying',name:'NMCN Final Professional Qualifying Examination for Midwives',levelHint:'Midwifery indexing for university BNSc students is at the end of the five-year programme after passing the General Nursing Professional Examination',subjects:['Antenatal Care','Intrapartum Care','Postnatal Care','Newborn Care','Obstetric Emergencies','Maternal & Reproductive Health','Midwifery Ethics'],formats:['mcq','saq','clinical_case','practical','viva'],questionCountDefault:20,formatNote:'IUO reports an approved CBT centre for final midwifery professional examinations. NMCN lists oral/practical examiners for Council qualifying examinations. Clinical cases are supplemental learning practice; no separate official Midwifery OSCE blueprint is asserted here.'}
  ]
 }
};
function getProgrammeConfig(programme){return PROGRAMMES[String(programme||'').trim()]||null;}
function getStage(programme,stageId){const config=getProgrammeConfig(programme);return config?.stages.find(stage=>stage.id===stageId)||null;}
function validateSelection({programme,stageId,format}={}){const config=getProgrammeConfig(programme);if(!config)return {valid:false,reason:'The selected programme has no professional examination simulator.'};const stage=getStage(programme,stageId);if(!stage)return {valid:false,reason:'The selected professional examination stage is not available for this programme.'};if(!stage.formats.includes(format))return {valid:false,reason:`${FORMATS[format]?.label||format} is not available for ${stage.name}.`};return {valid:true,config,stage,format:FORMATS[format],sourceStatus:config.sourceStatus};}
return {FORMATS,PROGRAMMES,getProgrammeConfig,getStage,validateSelection};
});
