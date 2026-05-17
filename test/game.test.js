const test = require("node:test");
const assert = require("node:assert/strict");
const { createBoard, getWinningLine, resetRoom } = require("../server");

test("detects horizontal win", () => {
  const board = createBoard();
  for (let col = 3; col < 8; col += 1) board[7][col] = "black";
  assert.equal(getWinningLine(board, 7, 5, "black").length, 5);
});

test("detects vertical win", () => {
  const board = createBoard();
  for (let row = 2; row < 7; row += 1) board[row][4] = "white";
  assert.equal(getWinningLine(board, 4, 4, "white").length, 5);
});

test("detects diagonal wins", () => {
  const board = createBoard();
  for (let i = 0; i < 5; i += 1) board[2 + i][3 + i] = "black";
  assert.equal(getWinningLine(board, 4, 5, "black").length, 5);

  const reverseBoard = createBoard();
  for (let i = 0; i < 5; i += 1) reverseBoard[6 - i][2 + i] = "white";
  assert.equal(getWinningLine(reverseBoard, 4, 4, "white").length, 5);
});

test("returns null when there is no win", () => {
  const board = createBoard();
  for (let col = 0; col < 4; col += 1) board[0][col] = "black";
  assert.equal(getWinningLine(board, 0, 2, "black"), null);
});

test("resetRoom clears move history and pending undo request", () => {
  const room = {
    players: [{ id: "a", color: "black" }, { id: "b", color: "white" }],
    board: createBoard(),
    currentTurn: "white",
    status: "finished",
    winner: "black",
    moves: [{ row: 1, col: 1, color: "black" }],
    pendingUndoRequest: "a"
  };

  resetRoom(room);

  assert.equal(room.status, "playing");
  assert.equal(room.currentTurn, "black");
  assert.equal(room.winner, null);
  assert.deepEqual(room.moves, []);
  assert.equal(room.pendingUndoRequest, null);
});
