const express = require("express");
const http = require("http");
const crypto = require("crypto");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true, methods: ["GET", "POST"] },
  pingInterval: 25000,
  pingTimeout: 20000
});

app.use(express.static("public"));
app.get("/health", (_req, res) => res.json({ ok: true, app: "16-parchi-online", version: "1.0.0" }));

const PORT = process.env.PORT || 3000;
const rooms = new Map();
const MIN_PLAYERS = 4;
const MAX_PLAYERS = 8;

const CATEGORIES = [
  { name: "Fruits", words: ["MANGO","APPLE","BANANA","ORANGE","GRAPES","GUAVA","PAPAYA","PEACH"] },
  { name: "Animals", words: ["TIGER","LION","ZEBRA","PANDA","MONKEY","GIRAFFE","ELEPHANT","DOLPHIN"] },
  { name: "Sports", words: ["CRICKET","FOOTBALL","TENNIS","HOCKEY","BADMINTON","VOLLEYBALL","RUGBY","CHESS"] },
  { name: "Vehicles", words: ["CAR","TRAIN","BICYCLE","AEROPLANE","BUS","SCOOTER","SHIP","HELICOPTER"] },
  { name: "Colours", words: ["RED","BLUE","GREEN","YELLOW","PURPLE","ORANGE","PINK","BROWN"] },
  { name: "Foods", words: ["PIZZA","BURGER","NOODLES","SANDWICH","DOSA","PASTA","TACO","PANCAKE"] },
  { name: "Places", words: ["SCHOOL","PARK","MUSEUM","BEACH","LIBRARY","STADIUM","MARKET","AIRPORT"] }
];

const makeCode = () => crypto.randomBytes(4).toString("hex").slice(0, 6).toUpperCase();
const cleanName = value => String(value || "Player").trim().replace(/[<>]/g, "").slice(0, 18) || "Player";
const shuffle = list => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

function findRoom(socketId) {
  for (const room of rooms.values()) {
    if (room.players.some(player => player.id === socketId)) return room;
  }
  return null;
}
function publicRoomList() {
  return [...rooms.values()]
    .filter(room => room.visibility === "public" && room.status === "lobby" && room.players.length < room.capacity)
    .map(room => ({
      code: room.code,
      host: room.players.find(p => p.id === room.hostId)?.name || "Host",
      count: room.players.length,
      capacity: room.capacity
    }));
}
function updateRoomList() {
  io.emit("public-rooms", publicRoomList());
}
function roomSnapshot(room) {
  return {
    code: room.code,
    visibility: room.visibility,
    capacity: room.capacity,
    status: room.status,
    category: room.category,
    round: room.round,
    message: room.message,
    hostId: room.hostId,
    winnerId: room.winnerId,
    players: room.players.map((p, index) => ({
      id: p.id,
      name: p.name,
      seat: index + 1,
      handCount: p.hand.length,
      score: p.score,
      passed: p.pending !== undefined
    }))
  };
}
function sendRoom(room) {
  io.to(room.code).emit("room-state", roomSnapshot(room));
  // The full hand is delivered only to its owner.
  for (const player of room.players) {
    io.to(player.id).emit("private-hand", {
      hand: player.hand,
      selected: player.selected,
      hasPassed: player.pending !== undefined
    });
  }
  updateRoomList();
}
function announce(room, message) {
  room.message = message;
  sendRoom(room);
}
function removePlayer(socket) {
  const room = findRoom(socket.id);
  if (!room) return;
  const oldCode = room.code;
  const index = room.players.findIndex(p => p.id === socket.id);
  const [leaver] = room.players.splice(index, 1);
  socket.leave(oldCode);

  if (!room.players.length) {
    rooms.delete(oldCode);
    updateRoomList();
    return;
  }
  if (room.hostId === socket.id) room.hostId = room.players[0].id;

  if (room.status === "playing" || room.status === "dealing") {
    room.status = "lobby";
    room.category = "";
    room.winnerId = null;
    room.players.forEach(p => {
      p.hand = [];
      p.selected = null;
      delete p.pending;
    });
    room.message = `${leaver.name} left. The round was reset. The host can start again when enough players have joined.`;
  } else {
    room.message = `${leaver.name} left the room.`;
  }
  sendRoom(room);
}
function startRound(room) {
  if (room.players.length < MIN_PLAYERS || room.players.length > room.capacity) return false;
  const count = room.players.length;
  const set = CATEGORIES[Math.floor(Math.random() * CATEGORIES.length)];
  const words = shuffle(set.words).slice(0, count);
  const deck = shuffle(words.flatMap(word => Array(count).fill(word)));

  room.status = "dealing";
  room.round += 1;
  room.category = set.name;
  room.winnerId = null;
  room.players.forEach(player => {
    player.hand = [];
    player.selected = null;
    delete player.pending;
  });
  room.message = `Round ${room.round}: dealing ${deck.length} ${set.name.toLowerCase()} parchis one by one...`;
  sendRoom(room);

  let dealt = 0;
  const timer = setInterval(() => {
    if (!rooms.has(room.code) || room.status !== "dealing") {
      clearInterval(timer);
      return;
    }
    const player = room.players[dealt % count];
    player.hand.push(deck[dealt]);
    io.to(player.id).emit("private-hand", {
      hand: player.hand, selected: player.selected, hasPassed: false
    });
    dealt += 1;
    io.to(room.code).emit("deal-progress", { dealt, total: deck.length });
    if (dealt === deck.length) {
      clearInterval(timer);
      room.status = "playing";
      announce(room, `Round ${room.round} is live! Select one parchi and pass it clockwise.`);
    }
  }, 230);
  return true;
}

io.on("connection", socket => {
  socket.emit("public-rooms", publicRoomList());

  socket.on("create-room", payload => {
    removePlayer(socket);
    let code;
    do { code = makeCode(); } while (rooms.has(code));
    const capacity = Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, Number(payload?.capacity) || 4));
    const visibility = payload?.visibility === "private" ? "private" : "public";
    const room = {
      code,
      hostId: socket.id,
      visibility,
      capacity,
      players: [{
        id: socket.id, name: cleanName(payload?.name),
        hand: [], selected: null, score: 0
      }],
      status: "lobby",
      category: "",
      round: 0,
      winnerId: null,
      message: `Waiting for ${MIN_PLAYERS - 1} more players.`
    };
    rooms.set(code, room);
    socket.join(code);
    socket.emit("joined", { code, isHost: true });
    sendRoom(room);
  });

  socket.on("join-room", payload => {
    const code = String(payload?.code || "").trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return socket.emit("error-message", "Room code not found.");
    if (room.status !== "lobby") return socket.emit("error-message", "This game has already started.");
    if (room.players.length >= room.capacity) return socket.emit("error-message", "This room is full.");
    if (room.players.some(p => p.id === socket.id)) return socket.emit("error-message", "You are already in this room.");
    removePlayer(socket);
    room.players.push({
      id: socket.id, name: cleanName(payload?.name),
      hand: [], selected: null, score: 0
    });
    socket.join(code);
    socket.emit("joined", { code, isHost: false });
    announce(room, room.players.length >= MIN_PLAYERS
      ? `${room.players.length} players are ready. The host can start the game.`
      : `Waiting for ${MIN_PLAYERS - room.players.length} more player(s).`);
  });

  socket.on("join-public-room", code => {
    const room = rooms.get(String(code || "").toUpperCase());
    if (!room || room.visibility !== "public") return socket.emit("error-message", "That public room is no longer available.");
    if (room.status !== "lobby" || room.players.length >= room.capacity) return socket.emit("error-message", "That room is full or already playing.");
    if (room.players.some(p => p.id === socket.id)) return socket.emit("error-message", "You are already in this room.");
    removePlayer(socket);
    room.players.push({ id: socket.id, name: cleanName(socket.data.nickname), hand: [], selected: null, score: 0 });
    socket.join(room.code);
    socket.emit("joined", { code: room.code, isHost: false });
    announce(room, `${room.players.length} player(s) in the room.`);
  });

  socket.on("set-nickname", name => { socket.data.nickname = cleanName(name); });

  socket.on("start-game", () => {
    const room = findRoom(socket.id);
    if (!room || room.hostId !== socket.id) return;
    if (room.status !== "lobby") return socket.emit("error-message", "The game cannot be started right now.");
    if (room.players.length < MIN_PLAYERS) return socket.emit("error-message", `At least ${MIN_PLAYERS} players are needed.`);
    if (!startRound(room)) socket.emit("error-message", "Could not start this round.");
  });

  socket.on("select-card", payload => {
    const room = findRoom(socket.id);
    if (!room || room.status !== "playing") return;
    const player = room.players.find(p => p.id === socket.id);
    if (player.pending !== undefined) return;
    const index = Number(payload?.index);
    if (!Number.isInteger(index) || index < 0 || index >= player.hand.length) return;
    player.selected = index;
    io.to(player.id).emit("private-hand", { hand: player.hand, selected: index, hasPassed: false });
  });

  socket.on("pass-card", () => {
    const room = findRoom(socket.id);
    if (!room || room.status !== "playing") return;
    const player = room.players.find(p => p.id === socket.id);
    if (player.pending !== undefined) return;
    if (player.selected === null || player.selected < 0 || player.selected >= player.hand.length) {
      return socket.emit("error-message", "Select one parchi first.");
    }
    player.pending = player.hand.splice(player.selected, 1)[0];
    player.selected = null;
    if (room.players.every(p => p.pending !== undefined)) {
      room.players.forEach((p, index) => {
        room.players[(index + 1) % room.players.length].hand.push(p.pending);
        delete p.pending;
      });
      announce(room, "Everyone has passed! Your new parchis have arrived.");
    } else {
      announce(room, `${player.name} has chosen a parchi. Waiting for the other players...`);
    }
  });

  socket.on("dhapp", () => {
    const room = findRoom(socket.id);
    if (!room || room.status !== "playing") return;
    const player = room.players.find(p => p.id === socket.id);
    if (player.pending !== undefined) return socket.emit("error-message", "Wait until the pass is complete.");
    const isMatch = player.hand.length === room.players.length &&
      player.hand.every(word => word === player.hand[0]);
    if (isMatch) {
      player.score += 10;
      room.status = "finished";
      room.winnerId = player.id;
      announce(room, `DHAPP! ${player.name} wins Round ${room.round} and earns 10 points!`);
    } else {
      player.score = Math.max(0, player.score - 2);
      announce(room, `${player.name} called DHAPP, but the parchis did not match. −2 points.`);
    }
  });

  socket.on("next-round", () => {
    const room = findRoom(socket.id);
    if (!room || room.hostId !== socket.id || room.status !== "finished") return;
    if (!startRound(room)) socket.emit("error-message", "At least four players are needed.");
  });

  socket.on("leave-room", () => removePlayer(socket));
  socket.on("disconnect", () => removePlayer(socket));
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`16 Parchi Online v1.0.0 listening on ${PORT}`);
});