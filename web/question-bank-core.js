/* MedPath Question Bank migration helpers. Safe to use in browser and Node tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MedPathQuestionBank = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const isLegacySeedQuestion = question => {
    if (!question || typeof question !== 'object') return false;
    const id = String(question.id || '').trim().toLowerCase();
    const source = String(question.source || '').trim().toLowerCase();
    return id.startsWith('legacy-') || source === 'existing course question bank';
  };

  function removeLegacySeedQuestions(bank) {
    const safeBank = bank && typeof bank === 'object' && !Array.isArray(bank) ? bank : {};
    if (!Array.isArray(safeBank.courses)) safeBank.courses = [];
    let removedCount = 0;
    for (const course of safeBank.courses) {
      if (!course || typeof course !== 'object' || !Array.isArray(course.topics)) continue;
      for (const topic of course.topics) {
        if (!topic || typeof topic !== 'object' || !Array.isArray(topic.questions)) continue;
        const before = topic.questions.length;
        topic.questions = topic.questions.filter(question => !isLegacySeedQuestion(question));
        removedCount += before - topic.questions.length;
      }
    }
    return { bank: safeBank, removedCount };
  }

  const normalise = value => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
  function mergeQuestionBanks(localBank, remoteBank) {
    const safeLocal = localBank && typeof localBank === 'object' && Array.isArray(localBank.courses) ? localBank : { courses: [] };
    const safeRemote = remoteBank && typeof remoteBank === 'object' && Array.isArray(remoteBank.courses) ? remoteBank : { courses: [] };
    const merged = JSON.parse(JSON.stringify(safeLocal));
    let addedCount = 0;
    for (const remoteCourse of safeRemote.courses) {
      if (!remoteCourse || typeof remoteCourse !== 'object') continue;
      const course = merged.courses.find(item => normalise(item.code) === normalise(remoteCourse.code) && normalise(item.semester || '') === normalise(remoteCourse.semester || ''));
      const targetCourse = course || { ...remoteCourse, topics: [] };
      if (!course) merged.courses.push(targetCourse);
      if (!Array.isArray(targetCourse.topics)) targetCourse.topics = [];
      for (const remoteTopic of Array.isArray(remoteCourse.topics) ? remoteCourse.topics : []) {
        if (!remoteTopic || typeof remoteTopic !== 'object') continue;
        let topic = targetCourse.topics.find(item => normalise(item.name) === normalise(remoteTopic.name));
        if (!topic) { topic = { ...remoteTopic, questions: [] }; targetCourse.topics.push(topic); }
        if (!Array.isArray(topic.questions)) topic.questions = [];
        const seen = new Set(topic.questions.map(question => normalise(question?.question)).filter(Boolean));
        for (const question of Array.isArray(remoteTopic.questions) ? remoteTopic.questions : []) {
          const signature = normalise(question?.question);
          if (!signature || seen.has(signature)) continue;
          topic.questions.push(question);
          seen.add(signature);
          addedCount++;
        }
      }
    }
    return { bank: merged, addedCount };
  }

  return { isLegacySeedQuestion, removeLegacySeedQuestions, mergeQuestionBanks };
});
