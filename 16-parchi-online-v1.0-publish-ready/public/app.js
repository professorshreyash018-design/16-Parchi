const socket = io();
let roomCode = "", isHost = false, hand = [], selected = null, hidden = false, state = null, hasPassed = false, visibility = "public";
const $ = id => document.getElementById(id);
function toast(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  setTimeout(() => $("toast").classList.remove("show"), 2600);
}
function nickname() { return $("nickname").value.trim() || "Player"; }
function enterRoom(data) {
  roomCode = data.code;
  isHost = data.isHost;
  $("welcome").classList.add("hidden");
  $("public-browser").classList.add("hidden");
  $("game").classList.remove("hidden");
  $("room-code").textContent = roomCode;
  toast("Joined room " + roomCode);
}
$("public-choice").onclick = () => { visibility = "public"; $("public-choice").classList.add("active"); $("private-choice").classList.remove("active"); };
$("private-choice").onclick = () => { visibility = "private"; $("private-choice").classList.add("active"); $("public-choice").classList.remove("active"); };
$("create").onclick = () => {
  $("entry-error").textContent = "";
  socket.emit("set-nickname", nickname());
  socket.emit("create-room", { name: nickname(), capacity: Number($("capacity").value), visibility });
};
$("join").onclick = () => {
  $("entry-error").textContent = "";
  socket.emit("set-nickname", nickname());
  socket.emit("join-room", { name: nickname(), code: $("roomcode").value.trim().toUpperCase() });
};
$("refresh").onclick = () => socket.emit("request-public-rooms");
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText(roomCode); toast("Room code copied!"); }
  catch { toast("Room code: " + roomCode); }
};
$("leave").onclick = () => { socket.emit("leave-room"); location.reload(); };
$("start").onclick = () => socket.emit("start-game");
$("next-round").onclick = () => socket.emit("next-round");
$("hide").onclick = () => { hidden = !hidden; $("hide").textContent = hidden ? "Show parchis" : "Hide parchis"; renderHand(); };
$("pass").onclick = () => socket.emit("pass-card");
$("dhapp").onclick = () => socket.emit("dhapp");

socket.on("joined", enterRoom);
socket.on("room-state", next => { state = next; renderRoom(); });
socket.on("private-hand", data => {
  hand = data.hand || [];
  selected = data.selected;
  hasPassed = !!data.hasPassed;
  renderHand();
});
socket.on("public-rooms", rooms => renderPublicRooms(rooms));
socket.on("deal-progress", data => {
  $("deal-progress").classList.remove("hidden");
  $("progress-fill").style.width = `${data.dealt / data.total * 100}%`;
  if (data.dealt === data.total) setTimeout(() => $("deal-progress").classList.add("hidden"), 700);
});
socket.on("error-message", message => { $("entry-error").textContent = message; toast(message); });
socket.on("disconnect", () => toast("Connection lost. Reconnecting..."));

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
}
function renderPublicRooms(rooms) {
  const area = $("public-rooms");
  if (!rooms.length) {
    area.innerHTML = '<div class="empty-room">No open public rooms right now. Create one and invite your friends!</div>';
    return;
  }
  area.innerHTML = rooms.map(room => `
    <div class="room-card">
      <div><b>${escapeHtml(room.host)}'s room</b><small>${room.count}/${room.capacity} players · Code ${room.code}</small></div>
      <button data-room="${room.code}">Join</button>
    </div>`).join("");
  area.querySelectorAll("button[data-room]").forEach(button => {
    button.addEventListener("click", () => {
      socket.emit("set-nickname", nickname());
      socket.emit("join-public-room", button.dataset.room);
    });
  });
}
function renderRoom() {
  if (!state) return;
  $("status-text").textContent = state.message;
  $("category").textContent = state.category || "LOBBY";
  $("room-type").textContent = state.visibility.toUpperCase() + " ROOM · " + state.capacity + " MAX";
  $("players").innerHTML = state.players.map(p => {
    const classes = ["player", p.id === socket.id ? "me" : "", p.passed ? "passed" : ""].join(" ");
    return `<div class="${classes}"><strong>${escapeHtml(p.name)}${p.id === socket.id ? " (YOU)" : ""}</strong><small>${p.handCount} parchis${p.passed ? " · passed" : ""}</small></div>`;
  }).join("");
  $("start").classList.toggle("hidden", !isHost || state.status !== "lobby");
  $("start").disabled = state.players.length < 4;
  $("next-round").classList.toggle("hidden", !isHost || state.status !== "finished");
  $("scores").innerHTML = state.players.map(p => `<div class="score-row"><span>${escapeHtml(p.name)}${p.id === state.winnerId ? " ★ WINNER" : ""}</span><b>${p.score} pts</b></div>`).join("");
}
function renderHand() {
  const area = $("hand");
  area.innerHTML = "";
  if (!hand.length) {
    area.innerHTML = '<div class="empty">Your parchis will appear here after the host starts the game.</div>';
  } else if (hidden) {
    hand.forEach(() => { const card = document.createElement("div"); card.className = "card back"; card.textContent = "16"; area.appendChild(card); });
  } else {
    hand.forEach((word, index) => {
      const card = document.createElement("button");
      card.className = "card" + (selected === index ? " selected" : "");
      card.textContent = word;
      card.disabled = hasPassed;
      card.onclick = () => socket.emit("select-card", { index });
      area.appendChild(card);
    });
  }
  $("pass").disabled = hidden || selected === null || hasPassed || !hand.length;
  $("dhapp").disabled = hidden || hand.length < 4 || hasPassed || !hand.length;
  $("hand-hint").textContent = hidden ? "Your parchis are hidden on this device." :
    hasPassed ? "You have passed. Waiting for everyone else." : "Your cards are private. Tap one to select it.";
}
