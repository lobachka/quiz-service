function normalizeText(value) {
  return String(value || "").trim().toLowerCase();
}

function scoreAnswer(question, isCorrect) {
  const points = Number(question.points) || 100;
  if (isCorrect) return points;
  return question.deductWrongAnswerPoints ? -points : 0;
}

function evaluateAnswer(question, answer) {
  if (!question || !question.type || !question.payload) {
    return { isCorrect: false, scoreDelta: 0 };
  }

  if (question.type === "abcd") {
    const selectedIndex = Number(answer && answer.optionIndex);
    const correct = Number(question.payload.correct);
    const isCorrect = Number.isInteger(selectedIndex) && selectedIndex === correct;
    return { isCorrect, scoreDelta: scoreAnswer(question, isCorrect) };
  }

  if (question.type === "text" || question.type === "quiz") {
    const userText = normalizeText(answer && answer.text);
    const correctText = normalizeText(question.payload.correctAnswer || question.payload.correctText);
    const isCorrect = Boolean(userText) && userText === correctText;
    return { isCorrect, scoreDelta: scoreAnswer(question, isCorrect) };
  }

  if (question.type === "number") {
    const rawNumber = answer?.number;
    const userNumber = typeof rawNumber === "number" || (typeof rawNumber === "string" && rawNumber.trim())
      ? Number(rawNumber)
      : NaN;
    const correctNumber = Number(question.payload.correctNumber);
    if (!Number.isFinite(userNumber) || !Number.isFinite(correctNumber)) {
      return { isCorrect: false, scoreDelta: scoreAnswer(question, false) };
    }

    const isCorrect = userNumber === correctNumber;
    const scoringStep = Number(question.payload.scoringStep);
    if (isCorrect || !Number.isFinite(scoringStep) || scoringStep <= 0) {
      return { isCorrect, scoreDelta: scoreAnswer(question, isCorrect) };
    }

    const error = Math.abs(userNumber - correctNumber);
    const points = scoreAnswer(question, true);
    const scoreDelta = Math.max(1, Math.round(points / (1 + error / scoringStep)));
    return { isCorrect, scoreDelta };
  }

  return { isCorrect: false, scoreDelta: 0 };
}

function getCorrectAnswerText(question) {
  if (!question || !question.payload) return "";
  if (question.type === "abcd") {
    const correct = Number(question.payload.correct);
    const options = Array.isArray(question.payload.options) ? question.payload.options : [];
    return options[correct] ? `Верный ответ: ${options[correct]}` : "";
  }
  if (question.type === "text" || question.type === "quiz") return `Верный ответ: ${question.payload.correctAnswer || question.payload.correctText || ""}`;
  if (question.type === "number") return `Верный ответ: ${question.payload.correctNumber}`;
  return "";
}

module.exports = {
  evaluateAnswer,
  getCorrectAnswerText,
  normalizeText,
  scoreAnswer,
};
