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
const boardElement = document.querySelector("#board");
const turnText = document.querySelector("#turn-text");
const restartBtn = document.querySelector("#restart-btn");
const playerStone = document.querySelector("#player-stone");
const playerColorText = document.querySelector("#player-color-text");

let roomCode = null;
let playerColor = null;
let board = createEmptyBoard();
let currentTurn = "black";
let status = "waiting";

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

function enterGame(room) {
  roomCode = room.code;
  playerColor = room.playerColor;
  board = room.board;
  currentTurn = room.currentTurn;
  status = room.status;

  activeRoomCode.textContent = roomCode;
  playerStone.className = `stone-preview ${playerColor}`;
  playerColorText.textContent = colorLabel(playerColor);
  restartBtn.classList.add("hidden");
  renderBoard();
  updateStatusText();
  show(room.playerCount === 2 ? "game" : "waiting");
}

createRoomBtn.addEventListener("click", () => {
  lobbyMessage.textContent = "";
  socket.emit("create_room");
});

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
  renderBoard();
  updateStatusText();
});

socket.on("game_over", ({ winner, winningLine }) => {
  status = "finished";
  turnText.textContent =
    winner === playerColor ? "你赢了" : `${colorLabel(winner)}获胜`;
  restartBtn.classList.remove("hidden");

  winningLine.forEach(([row, col]) => {
    const index = row * BOARD_SIZE + col;
    boardElement.children[index]?.classList.add("winning");
  });
});

socket.on("game_restarted", ({ board: newBoard, currentTurn: nextTurn }) => {
  board = newBoard;
  currentTurn = nextTurn;
  status = "playing";
  restartBtn.classList.add("hidden");
  renderBoard();
  updateStatusText();
});

socket.on("opponent_left", ({ board: newBoard, currentTurn: nextTurn }) => {
  board = newBoard;
  currentTurn = nextTurn;
  status = "waiting";
  roomCodeDisplay.textContent = roomCode;
  restartBtn.classList.add("hidden");
  renderBoard();
  show("waiting");
});

renderBoard();
