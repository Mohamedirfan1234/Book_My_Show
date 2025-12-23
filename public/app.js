let seatsData = [];
let selectedSeat = null;
let currentBookingId = localStorage.getItem("bookingId");
let showId = null;
let ws = null;

/* =========================
   INIT APP
========================= */
(async function initApp() {
  showId = await ensureShow();
  document.getElementById("showIdText").innerText = showId;
  connectWebSocket();
})();

/* =========================
   ENSURE SHOW EXISTS
========================= */
async function ensureShow() {
  let storedShowId = localStorage.getItem("showId");

  if (!storedShowId) {
    const res = await fetch("http://localhost:3000/show/seed", {
      method: "POST",
    });

    const data = await res.json();
    storedShowId = data.showId;
    localStorage.setItem("showId", storedShowId);
  }

  return storedShowId;
}

/* =========================
   WEBSOCKET CONNECTION
========================= */
function connectWebSocket() {
  ws = new WebSocket("ws://localhost:3000");

  ws.onopen = () => {
    ws.send(
      JSON.stringify({
        type: "JOIN",
        showId,
      })
    );
  };

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);

    if (
      (data.type === "INIT" || data.type === "UPDATE") &&
      data.showId === showId
    ) {
      seatsData = data.seats;
      renderSeats();
      restoreBookingIfExists();
    }
  };
}

/* =========================
   UI HELPERS
========================= */
function updateStatusPanel(seat) {
  document.getElementById("statusText").innerText = seat.status;
  document.getElementById("seatText").innerText = seat.seat_id;
  document.getElementById("bookingText").innerText = seat.booking_id || "-";
  document.getElementById("heldByText").innerText = seat.held_by || "-";
  document.getElementById("snapshot").innerText = JSON.stringify(seat, null, 2);
}

function restoreBookingIfExists() {
  if (!currentBookingId) return;

  const seat = seatsData.find((s) => s.booking_id === currentBookingId);
  if (!seat) return;

  selectedSeat = seat.seat_id;
  updateStatusPanel(seat);
}

/* =========================
   RENDER SEATS
========================= */
function renderSeats() {
  const seatsContainer = document.getElementById("seats");
  seatsContainer.innerHTML = "";

  if (!seatsData || seatsData.length === 0) {
    seatsContainer.innerText = "Loading seats...";
    return;
  }

  seatsData.forEach((seat) => {
    const seatEl = document.createElement("div");
    seatEl.className = "seat";
    seatEl.innerText = seat.seat_id;

    if (seat.status === "AVAILABLE") seatEl.classList.add("available");
    else if (seat.status === "HELD") seatEl.classList.add("held");
    else seatEl.classList.add("booked");

    seatEl.onclick = () => {
      selectedSeat = seat.seat_id;
      updateStatusPanel(seat);

      if (seat.status === "AVAILABLE") {
        const name = document.getElementById("name").value;
        if (!name) {
          alert("Enter name first");
          return;
        }
        holdSeat(seat.seat_id, name);
      }
    };

    seatsContainer.appendChild(seatEl);
  });
}

/* =========================
   HOLD SEAT
========================= */
async function holdSeat(seatId, name) {
  const res = await fetch("http://localhost:3000/seat/hold", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      showId,
      seatId,
      name,
    }),
  });

  const data = await res.json();

  if (!data.success) {
    alert(data.message);
    return;
  }

  localStorage.setItem("bookingId", data.bookingId);
  currentBookingId = data.bookingId;
}

/* =========================
   CONFIRM SEAT
========================= */
async function confirmSeat() {
  if (!selectedSeat || !currentBookingId) {
    alert("No seat selected");
    return;
  }

  const res = await fetch("http://localhost:3000/seat/confirm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      showId,
      seatId: selectedSeat,
      bookingId: currentBookingId,
    }),
  });

  const data = await res.json();
  if (!data.success) alert(data.message);
}

/* =========================
   INFO MESSAGE
========================= */
function showMessage(msg) {
  const el = document.getElementById("infoMessage");
  el.innerText = msg;
  el.classList.remove("hidden");
}

function hideMessage() {
  document.getElementById("infoMessage").classList.add("hidden");
}
