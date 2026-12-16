/* Deterministic CBT attempt primitives shared by the MedPath UI and tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MedPathCbtEngine = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const LETTERS = ['A', 'B', 'C', 'D'];

  function createAttempt(questions, options = {}) {
    if (!Array.isArray(questions) || questions.length === 0) throw new Error('No eligible questions are available.');
    const count = Math.max(1, Math.min(Number(options.count) || questions.length, questions.length));
    const random = typeof options.random === 'function' ? options.random : Math.random;
    const shuffled = questions.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const selected = shuffled.slice(0, count);
    const now = Number.isFinite(Number(options.now)) ? Number(options.now) : Date.now();
    const durationSeconds = Math.max(60, Math.min(4 * 60 * 60, Number(options.durationSeconds) || 30 * 60));
    return {
      id: `cbt-${now}-${Math.random().toString(36).slice(2, 10)}`,
      questions: selected,
      answers: {},
      currentIndex: 0,
      startedAt: new Date(now).toISOString(),
      durationSeconds,
      expiresAt: new Date(now + durationSeconds * 1000).toISOString(),
      status: 'in-progress'
    };
  }

  function recordAnswer(attempt, index, answer) {
    if (!attempt || !Array.isArray(attempt.questions)) throw new Error('Invalid CBT attempt.');
    const position = Number(index);
    if (!Number.isInteger(position) || position < 0 || position >= attempt.questions.length) throw new Error('Question position is invalid.');
    const selected = String(answer || '').toUpperCase();
    if (selected && !LETTERS.includes(selected)) throw new Error('Choose an answer from A to D.');
    const answers = { ...(attempt.answers || {}) };
    if (selected) answers[position] = selected;
    else delete answers[position];
    return { ...attempt, answers, currentIndex: position };
  }

  function setCurrentIndex(attempt, index) {
    if (!attempt || !Array.isArray(attempt.questions)) throw new Error('Invalid CBT attempt.');
    const position = Number(index);
    if (!Number.isInteger(position) || position < 0 || position >= attempt.questions.length) throw new Error('Question position is invalid.');
    return { ...attempt, currentIndex: position };
  }

  function remainingSeconds(attempt, now = Date.now()) {
    const expiry = Date.parse(attempt?.expiresAt || '');
    if (!Number.isFinite(expiry)) return 0;
    return Math.max(0, Math.ceil((expiry - Number(now)) / 1000));
  }

  function gradeAttempt(attempt, completedAt = new Date().toISOString()) {
    if (!attempt || !Array.isArray(attempt.questions) || attempt.questions.length === 0) throw new Error('Cannot grade an empty CBT attempt.');
    let score = 0;
    const review = attempt.questions.map((question, index) => {
      const correctAnswer = String(question.answer || '').trim().toUpperCase();
      const chosenAnswer = String(attempt.answers?.[index] || '').trim().toUpperCase();
      const correct = LETTERS.includes(correctAnswer) && chosenAnswer === correctAnswer;
      if (correct) score++;
      return {
        question,
        questionNumber: index + 1,
        chosenAnswer,
        correctAnswer,
        correct,
        explanation: String(question.explanation || question.detailedExplanation || '')
      };
    });
    const total = attempt.questions.length;
    return {
      ...attempt,
      status: 'completed',
      completedAt,
      score,
      total,
      percentage: Math.round((score / total) * 100),
      unanswered: review.filter(item => !item.chosenAnswer).length,
      review
    };
  }

  return { createAttempt, recordAnswer, setCurrentIndex, remainingSeconds, gradeAttempt };
});
