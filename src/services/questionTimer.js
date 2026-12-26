const { all, get, transaction } = require("../db");
const { ensureGame, clearQuestionTimer } = require("./gameState");
const { scoreAnswer } = require("./answerEvaluator");

function closeCurrentQuestion(io, gameCode, reason = "manual") {
  const liveGame = ensureGame(gameCode);
  if (!liveGame.currentQuestion || liveGame.currentQuestionStatus === "closed") return false;

  clearQuestionTimer(gameCode);
  liveGame.currentQuestionStatus = "closed";
  liveGame.timerEndsAt = null;
  const questionId = liveGame.currentQuestion.id;
  io.to(`game:${gameCode}`).emit("question:closed", { questionId, reason });
  io.to(`host:${gameCode}`).emit("question:status", { questionId, status: "closed", reason });
  return true;
}

async function recordMissedAnswers(io, gameCode, question, sessionId, answers, afterScoring) {
  const game = await get("SELECT id, code FROM games WHERE code = ?", [gameCode]);
  if (!game || !sessionId) return;

  const players = await all("SELECT id FROM players WHERE game_id = ? AND session_id = ?", [game.id, sessionId]);
  const missing = players.filter(({ id }) => !answers.has(`${question.id}:${id}`));
  if (!missing.length) return;

  const scoreDelta = scoreAnswer(question, false);
  const answer = { timedOut: true };
  const recorded = await transaction(async (execute) => {
    const playerIds = [];
    for (const { id } of missing) {
      const row = await execute(
        `INSERT INTO player_answers (game_id, session_id, question_id, player_id, answer_json, is_correct, score_delta)
         SELECT ?, ?, ?, ?, ?, 0, ?
         WHERE EXISTS (SELECT 1 FROM players WHERE id = ? AND game_id = ? AND session_id = ?)
         AND NOT EXISTS (SELECT 1 FROM player_answers WHERE game_id = ? AND session_id = ? AND question_id = ? AND player_id = ?)`,
        [game.id, sessionId, question.id, id, JSON.stringify(answer), scoreDelta,
          id, game.id, sessionId, game.id, sessionId, question.id, id]
      );
      if (!row.changes) continue;
      if (scoreDelta) await execute("UPDATE players SET score = score + ? WHERE id = ?", [scoreDelta, id]);
      playerIds.push(id);
    }
    return playerIds;
  });

  for (const playerId of recorded) {
    answers.set(`${question.id}:${playerId}`, { answer, isCorrect: false, scoreDelta });
    io.to(`host:${gameCode}`).emit("answer:received", {
      questionId: question.id, playerId, answer, isCorrect: false, scoreDelta,
    });
    io.to(`player:${playerId}`).emit("answer:result", {
      questionId: question.id, timedOut: true, isCorrect: false, scoreDelta, reveal: true,
    });
  }
  if (recorded.length && ensureGame(gameCode).currentSessionId === sessionId) {
    await afterScoring(game, sessionId);
  }
}

function scheduleQuestionClose(io, gameCode, afterScoring) {
  const liveGame = ensureGame(gameCode);
  clearQuestionTimer(gameCode);
  if (!liveGame.timerEndsAt || liveGame.currentQuestionStatus !== "active") return;

  const delayMs = Math.max(0, liveGame.timerEndsAt - Date.now());
  liveGame.timerTimeout = setTimeout(() => {
    const { currentQuestion, currentSessionId, answers } = liveGame;
    if (!closeCurrentQuestion(io, gameCode, "timer")) return;
    liveGame.questionSettlement = recordMissedAnswers(io, gameCode, currentQuestion, currentSessionId, answers, afterScoring)
      .catch((error) => console.error("Could not record missed quiz answers:", error));
  }, delayMs);
}

module.exports = { closeCurrentQuestion, scheduleQuestionClose };
