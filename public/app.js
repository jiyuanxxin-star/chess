const socket = io();
const BOARD_SIZE = 15;

const lobby = document.querySelector("#lobby");
const waitingRoom = document.querySelector("#waiting-room");
const game = document.querySelector("#game");
const createRoomBtn = document.querySelector("#create-room-btn");
const joinRoomBtn = document.querySelector("#join-room-btn");
const roomCodeInput = document.querySelector("#room-code-input");
const lobbyMessage = document.querySelector("#lobby-message");
const roomCodeDisplay = document.querySelector("#room-code-display");
const activeRoomCode = document.querySelector("#active-room-code");
const copyLinkBtn = document.querySelector("#copy-link-btn");
const copyActiveLinkBtn = document.querySelector("#copy-active-link-btn");
const boardElement = document.querySelector("#board");
const turnText = document.querySelector("#turn-text");
const actionNote = document.querySelector("#action-note");
const restartBtn = document.querySelector("#restart-btn");
const undoBtn = document.querySelector("#undo-btn");
const playerStone = document.querySelector("#player-stone");
const playerColorText = document.querySelector("#player-color-text");
const undoModal = document.querySelector("#undo-modal");
const undoModalTitle = document.querySelector("#undo-modal-title");
const acceptUndoBtn = document.querySelector("#accept-undo-btn");
const rejectUndoBtn = document.querySelector("#reject-undo-btn");

let roomCode = null;
let playerColor = null;
let board = createEmptyBoard();
let currentTurn = "black";
let status = "waiting";
let moveCount = 0;
let lastMove = null;

function createEmptyBoard() {
  return Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(null));
}

function show(section) {
  lobby.classList.toggle("hidden", section !== "lobby");
  waitingRoom.classList.toggle("hidden", section !== "waiting");
  game.classList.toggle("hidden", section !== "game");
}

function colorLabel(color) {
  return color === "black" ? "黑子" : "白子";
}

function renderBoard() {
  boardElement.innerHTML = "";
  board.forEach((row, rowIndex) => {
    row.forEach((cell, colIndex) => {
      const cellElement = document.createElement("button");
      cellElement.className = "cell";
      cellElement.dataset.row = rowIndex;
      cellElement.dataset.col = colIndex;
      cellElement.setAttribute("aria-label", `第 ${rowIndex + 1} 行，第 ${colIndex + 1} 列`);

      if (cell) {
        const stone = document.createElement("span");
        stone.className = `stone ${cell}`;
        cellElement.appendChild(stone);
      } else if (status === "playing" && currentTurn === playerColor) {
        cellElement.classList.add(`preview-${playerColor}`);
      }

      if (lastMove?.row === rowIndex && lastMove?.col === colIndex) {
        cellElement.classList.add("last-move");
      }

      cellElement.addEventListener("click", () => {
        socket.emit("make_move", { row: rowIndex, col: colIndex });
      });

      boardElement.appendChild(cellElement);
    });
  });
}

function updateStatusText() {
  if (status === "waiting") {
    turnText.textContent = "等待另一位玩家加入";
    return;
  }

  if (status === "finished") return;

  turnText.textContent =
    currentTurn === playerColor ? "轮到你落子" : `轮到${colorLabel(currentTurn)}落子`;
}

function showActionNote(message) {
  actionNote.textContent = message;
  actionNote.classList.remove("hidden");
}

function clearActionNote() {
  actionNote.textContent = "";
  actionNote.classList.add("hidden");
}

function getInviteLink() {
  const url = new URL(window.location.href);
  url.searchParams.set("room", roomCode);
  return url.toString();
}

async function copyInviteLink() {
  if (!roomCode) return;

  try {
    await navigator.clipboard.writeText(getInviteLink());
    showActionNote("邀请链接已复制");
  } catch {
    showActionNote("复制失败，请手动复制地址栏链接");
  }
}

function updateUndoButton() {
  const canRequestUndo =
    status === "playing" && moveCount > 0 && currentTurn !== playerColor;
  undoBtn.classList.toggle("hidden", !canRequestUndo);
}

function enterGame(room) {
  roomCode = room.code;
  playerColor = room.playerColor;
  board = room.board;
  currentTurn = room.currentTurn;
  status = room.status;
  moveCount = room.moveCount;
  lastMove = null;

  activeRoomCode.textContent = roomCode;
  playerStone.className = `stone-preview ${playerColor}`;
  playerColorText.textContent = colorLabel(playerColor);
  restartBtn.classList.add("hidden");
  clearActionNote();
  renderBoard();
  updateStatusText();
  updateUndoButton();
  show(room.playerCount === 2 ? "game" : "waiting");
}

createRoomBtn.addEventListener("click", () => {
  lobbyMessage.textContent = "";
  socket.emit("create_room");
});

copyLinkBtn.addEventListener("click", copyInviteLink);
copyActiveLinkBtn.addEventListener("click", copyInviteLink);

joinRoomBtn.addEventListener("click", () => {
  lobbyMessage.textContent = "";
  socket.emit("join_room", roomCodeInput.value);
});

roomCodeInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") joinRoomBtn.click();
});

restartBtn.addEventListener("click", () => {
  socket.emit("restart_game");
});

undoBtn.addEventListener("click", () => {
  socket.emit("request_undo");
});

acceptUndoBtn.addEventListener("click", () => {
  socket.emit("respond_undo", { accepted: true });
  undoModal.classList.add("hidden");
});

rejectUndoBtn.addEventListener("click", () => {
  socket.emit("respond_undo", { accepted: false });
  undoModal.classList.add("hidden");
});

socket.on("room_created", (room) => {
  roomCodeDisplay.textContent = room.code;
  enterGame(room);
});

socket.on("room_joined", (room) => {
  enterGame(room);
});

socket.on("join_error", (message) => {
  lobbyMessage.textContent = message;
});

socket.on("move_made", ({ row, col, color, nextTurn }) => {
  board[row][col] = color;
  currentTurn = nextTurn;
  moveCount += 1;
  lastMove = { row, col };
  renderBoard();
  updateStatusText();
  updateUndoButton();
  clearActionNote();
});

socket.on("game_over", ({ winner, winningLine }) => {
  status = "finished";
  turnText.textContent =
    winner === playerColor ? "你赢了" : `${colorLabel(winner)}获胜`;
  restartBtn.classList.remove("hidden");
  undoBtn.classList.add("hidden");

  winningLine.forEach(([row, col]) => {
    const index = row * BOARD_SIZE + col;
    boardElement.children[index]?.classList.add("winning");
  });
});

socket.on("game_restarted", ({ board: newBoard, currentTurn: nextTurn }) => {
  board = newBoard;
  currentTurn = nextTurn;
  status = "playing";
  moveCount = 0;
  lastMove = null;
  restartBtn.classList.add("hidden");
  clearActionNote();
  renderBoard();
  updateStatusText();
  updateUndoButton();
});

socket.on("opponent_left", ({ board: newBoard, currentTurn: nextTurn }) => {
  board = newBoard;
  currentTurn = nextTurn;
  status = "waiting";
  moveCount = 0;
  lastMove = null;
  roomCodeDisplay.textContent = roomCode;
  restartBtn.classList.add("hidden");
  renderBoard();
  updateUndoButton();
  show("waiting");
  clearActionNote();
});

socket.on("undo_request_sent", () => {
  turnText.textContent = "已向对方申请悔棋";
  showActionNote("等待对方回应");
});

socket.on("undo_requested", ({ requesterColor }) => {
  undoModalTitle.textContent = `${colorLabel(requesterColor)}想悔棋`;
  undoModal.classList.remove("hidden");
});

socket.on("undo_rejected", () => {
  updateStatusText();
  showActionNote("对方拒绝了悔棋");
});

socket.on("undo_applied", ({ board: newBoard, currentTurn: nextTurn }) => {
  board = newBoard;
  currentTurn = nextTurn;
  status = "playing";
  moveCount = Math.max(0, moveCount - 1);
  lastMove = null;
  restartBtn.classList.add("hidden");
  renderBoard();
  updateStatusText();
  updateUndoButton();
  showActionNote("对方同意了悔棋");
});

renderBoard();

const roomFromUrl = new URLSearchParams(window.location.search).get("room");
if (roomFromUrl) {
  roomCodeInput.value = roomFromUrl.toUpperCase();
  socket.emit("join_room", roomFromUrl);
}
