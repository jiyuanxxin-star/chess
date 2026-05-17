const path = require("path");
const http = require("http");
const express = require("express");
const { Server } = require("socket.io");

const BOARD_SIZE = 15;
const app = express();
const server = http.createServer(app);
const io = new Server(server);
const rooms = new Map();

app.use(express.static(path.join(__dirname, "public")));

function createBoard() {
  return Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(null));
}

function generateRoomCode() {
  let code;
  do {
    code = Math.random().toString(36).slice(2, 8).toUpperCase();
  } while (rooms.has(code));
  return code;
}

function serializeRoom(room, socketId) {
  const player = room.players.find((item) => item.id === socketId);
  return {
    code: room.code,
    board: room.board,
    currentTurn: room.currentTurn,
    status: room.status,
    winner: room.winner,
    moveCount: room.moves.length,
    playerColor: player?.color ?? null,
    playerCount: room.players.length
  };
}

function findRoomBySocketId(socketId) {
  for (const room of rooms.values()) {
    if (room.players.some((player) => player.id === socketId)) {
      return room;
    }
  }
  return null;
}

function getWinningLine(board, row, col, color) {
  const directions = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1]
  ];

  for (const [dr, dc] of directions) {
    const line = [[row, col]];

    for (const sign of [-1, 1]) {
      let r = row + dr * sign;
      let c = col + dc * sign;
      while (
        r >= 0 &&
        r < BOARD_SIZE &&
        c >= 0 &&
        c < BOARD_SIZE &&
        board[r][c] === color
      ) {
        line.push([r, c]);
        r += dr * sign;
        c += dc * sign;
      }
    }

    if (line.length >= 5) {
      return line;
    }
  }

  return null;
}

function resetRoom(room) {
  room.board = createBoard();
  room.currentTurn = "black";
  room.status = room.players.length === 2 ? "playing" : "waiting";
  room.winner = null;
  room.moves = [];
  room.pendingUndoRequest = null;
}

io.on("connection", (socket) => {
  socket.on("create_room", () => {
    const existingRoom = findRoomBySocketId(socket.id);
    if (existingRoom) {
      socket.emit("room_created", serializeRoom(existingRoom, socket.id));
      return;
    }

    const code = generateRoomCode();
    const room = {
      code,
      players: [{ id: socket.id, color: "black" }],
      currentTurn: "black",
      board: createBoard(),
      status: "waiting",
      winner: null,
      moves: [],
      pendingUndoRequest: null
    };

    rooms.set(code, room);
    socket.join(code);
    socket.emit("room_created", serializeRoom(room, socket.id));
  });

  socket.on("join_room", (rawCode) => {
    const code = String(rawCode ?? "").trim().toUpperCase();
    const room = rooms.get(code);

    if (!room) {
      socket.emit("join_error", "房间不存在");
      return;
    }

    if (room.players.length >= 2) {
      socket.emit("join_error", "房间已满");
      return;
    }

    room.players.push({ id: socket.id, color: "white" });
    room.status = "playing";
    socket.join(code);

    for (const player of room.players) {
      io.to(player.id).emit("room_joined", serializeRoom(room, player.id));
    }
  });

  socket.on("make_move", ({ row, col } = {}) => {
    const room = findRoomBySocketId(socket.id);
    if (!room || room.status !== "playing") return;

    const player = room.players.find((item) => item.id === socket.id);
    if (!player || player.color !== room.currentTurn) return;

    if (
      !Number.isInteger(row) ||
      !Number.isInteger(col) ||
      row < 0 ||
      row >= BOARD_SIZE ||
      col < 0 ||
      col >= BOARD_SIZE ||
      room.board[row][col] !== null
    ) {
      return;
    }

    room.board[row][col] = player.color;
    room.moves.push({ row, col, color: player.color });
    const winningLine = getWinningLine(room.board, row, col, player.color);

    io.to(room.code).emit("move_made", {
      row,
      col,
      color: player.color,
      nextTurn: player.color === "black" ? "white" : "black"
    });

    if (winningLine) {
      room.status = "finished";
      room.winner = player.color;
      io.to(room.code).emit("game_over", {
        winner: player.color,
        winningLine
      });
      return;
    }

    room.currentTurn = player.color === "black" ? "white" : "black";
  });

  socket.on("request_undo", () => {
    const room = findRoomBySocketId(socket.id);
    if (
      !room ||
      room.status !== "playing" ||
      room.players.length !== 2 ||
      room.moves.length === 0 ||
      room.pendingUndoRequest
    ) {
      return;
    }

    const requester = room.players.find((player) => player.id === socket.id);
    if (!requester) return;

    const lastMove = room.moves[room.moves.length - 1];
    if (!lastMove || lastMove.color !== requester.color) return;

    room.pendingUndoRequest = requester.id;
    socket.emit("undo_request_sent");

    const opponent = room.players.find((player) => player.id !== socket.id);
    if (opponent) {
      io.to(opponent.id).emit("undo_requested", {
        requesterColor: requester.color
      });
    }
  });

  socket.on("respond_undo", ({ accepted } = {}) => {
    const room = findRoomBySocketId(socket.id);
    if (!room || !room.pendingUndoRequest) return;

    const requesterId = room.pendingUndoRequest;
    const requester = room.players.find((player) => player.id === requesterId);
    const responder = room.players.find((player) => player.id === socket.id);
    if (!requester || !responder || requester.id === responder.id) return;

    room.pendingUndoRequest = null;

    if (!accepted) {
      io.to(requester.id).emit("undo_rejected");
      return;
    }

    const lastMove = room.moves.pop();
    if (!lastMove) return;

    room.board[lastMove.row][lastMove.col] = null;
    room.currentTurn = lastMove.color;
    room.status = "playing";
    room.winner = null;

    io.to(room.code).emit("undo_applied", {
      board: room.board,
      currentTurn: room.currentTurn,
      undoneMove: lastMove
    });
  });

  socket.on("restart_game", () => {
    const room = findRoomBySocketId(socket.id);
    if (!room || room.players.length !== 2) return;

    resetRoom(room);
    io.to(room.code).emit("game_restarted", {
      board: room.board,
      currentTurn: room.currentTurn
    });
  });

  socket.on("disconnect", () => {
    const room = findRoomBySocketId(socket.id);
    if (!room) return;

    room.players = room.players.filter((player) => player.id !== socket.id);

    if (room.players.length === 0) {
      rooms.delete(room.code);
      return;
    }

    room.status = "waiting";
    room.winner = null;
    resetRoom(room);

    io.to(room.code).emit("opponent_left", {
      board: room.board,
      currentTurn: room.currentTurn
    });
  });
});

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  server.listen(PORT, () => {
    console.log(`Gomoku server running at http://localhost:${PORT}`);
  });
}

module.exports = {
  BOARD_SIZE,
  createBoard,
  getWinningLine,
  resetRoom
};
