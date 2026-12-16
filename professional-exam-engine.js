/* Online professional-exam session primitives. No offline exam-taking is provided. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.MedPathProfessionalExamEngine=api;})(typeof window!=='undefined'?window:globalThis,function(){
const LETTERS=['A','B','C','D'];
function createSession({programme,stageId,stageName,format,questions,durationSeconds=3600,now=Date.now()}={}){
 if(!programme||!stageId||!format)throw new Error('Programme, stage and format are required.');
 if(!Array.isArray(questions)||!questions.length)throw new Error('No professional examination questions were generated.');
 const duration=Math.max(60,Math.min(4*60*60,Number(durationSeconds)||3600));
 return {id:`professional-${Number(now)}-${Math.random().toString(36).slice(2,9)}`,programme,stageId,stageName:String(stageName||stageId),format,questions,answers:{},currentIndex:0,startedAt:new Date(now).toISOString(),durationSeconds:duration,expiresAt:new Date(now+duration*1000).toISOString(),status:'in-progress'};
}
function recordResponse(session,index,response){
 if(!session||!Array.isArray(session.questions))throw new Error('Invalid professional exam session.');
 const position=Number(index);if(!Number.isInteger(position)||position<0||position>=session.questions.length)throw new Error('Question position is invalid.');
 const value=typeof response==='string'?response:String(response??'');
 return {...session,answers:{...(session.answers||{}),[position]:value},currentIndex:position};
}
function setCurrentIndex(session,index){if(!session||!Array.isArray(session.questions))throw new Error('Invalid professional exam session.');const p=Number(index);if(!Number.isInteger(p)||p<0||p>=session.questions.length)throw new Error('Question position is invalid.');return {...session,currentIndex:p};}
function remainingSeconds(session,now=Date.now()){const expiry=Date.parse(session?.expiresAt||'');return Number.isFinite(expiry)?Math.max(0,Math.ceil((expiry-Number(now))/1000)):0;}
function gradeMCQ(session,completedAt=new Date().toISOString()){
 if(!session||session.format!=='mcq'||!Array.isArray(session.questions)||!session.questions.length)throw new Error('This is not a valid MCQ professional exam.');
 let score=0;const review=session.questions.map((question,index)=>{const correctAnswer=String(question.answer||'').trim().toUpperCase(),chosenAnswer=String(session.answers?.[index]||'').trim().toUpperCase(),correct=LETTERS.includes(correctAnswer)&&chosenAnswer===correctAnswer;if(correct)score++;return {questionNumber:index+1,question,chosenAnswer,correctAnswer,correct,explanation:String(question.explanation||question.modelAnswer||'')};});
 const total=session.questions.length;return {...session,status:'completed',completedAt,score,total,percentage:Math.round(score/total*100),unanswered:review.filter(x=>!x.chosenAnswer).length,review};
}
function collectWrittenResponses(session){if(!session||!Array.isArray(session.questions))throw new Error('Invalid professional exam session.');return session.questions.map((question,index)=>({questionNumber:index+1,question,candidateAnswer:String(session.answers?.[index]||'').trim()}));}
function markSubmitted(session,gradingResult,completedAt=new Date().toISOString()){if(!session)throw new Error('Invalid professional exam session.');return {...session,status:'completed',completedAt,gradingResult};}
return {createSession,recordResponse,setCurrentIndex,remainingSeconds,gradeMCQ,collectWrittenResponses,markSubmitted};
});
