const express = require("express");
const { WebSocketServer } = require("ws");
const cors = require("cors");
const db = require("./db");
const { v4: uuidv4 } = require("uuid");
const redisClient = require("./redis");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static("public"));

/* =========================
   HTTP SERVER
========================= */
const server = app.listen(3000, () => {
  console.log("🚀 Server running on http://localhost:3000");
});

/* =========================
   WEBSOCKET SERVER
========================= */
const wss = new WebSocketServer({ server });

function broadcast(data) {
  wss.clients.forEach((client) => {
    if (client.readyState === 1 && client.showId === data.showId) {
      client.send(JSON.stringify(data));
    }
  });
}

wss.on("connection", (ws) => {
  ws.on("message", async (msg) => {
    const data = JSON.parse(msg);

    if (data.type === "JOIN") {
      ws.showId = data.showId;

      const [seats] = await db.query("SELECT * FROM seats WHERE show_id=?", [
        data.showId,
      ]);

      ws.send(
        JSON.stringify({
          type: "INIT",
          showId: data.showId,
          seats,
        })
      );
    }
  });
});

/* =========================
   SHOW SEED
========================= */
app.post("/show/seed", async (req, res) => {
  try {
    console.log("🔥 SHOW SEED API CALLED");

    const showId = uuidv4();

    const seats = [];
    for (let i = 1; i <= 30; i++) {
      seats.push([`A${i}`, "AVAILABLE", showId]);
    }

    await db.query("INSERT INTO seats (seat_id, status, show_id) VALUES ?", [
      seats,
    ]);

    res.json({ success: true, showId });
  } catch (err) {
    console.error("❌ Seed error:", err);
    res.status(500).json({ success: false });
  }
});

/* =========================
   HOLD SEAT
========================= */
const HOLD_DURATION = 60; // seconds

app.post("/seat/hold", async (req, res) => {
  try {
    const { showId, seatId, name } = req.body;
    const bookingId = uuidv4();

    const [rows] = await db.query(
      "SELECT * FROM seats WHERE show_id=? AND seat_id=?",
      [showId, seatId]
    );

    if (!rows.length || rows[0].status !== "AVAILABLE") {
      return res.json({ success: false, message: "Seat not available" });
    }

    await db.query(
      `UPDATE seats
       SET status='HELD',
           held_by=?,
           booking_id=?,
           hold_expires_at=NOW() + INTERVAL 1 MINUTE
       WHERE show_id=? AND seat_id=? AND status='AVAILABLE'`,
      [name, bookingId, showId, seatId]
    );

    await redisClient.setEx(
      `hold:${showId}:${seatId}`,
      HOLD_DURATION,
      JSON.stringify({ bookingId, name })
    );

    const [seats] = await db.query("SELECT * FROM seats WHERE show_id=?", [
      showId,
    ]);

    broadcast({ type: "UPDATE", showId, seats });

    res.json({ success: true, bookingId });
  } catch (err) {
    console.error("❌ Hold error:", err);
    res.status(500).json({ success: false });
  }
});

/* =========================
   REDIS HOLD EXPIRY
========================= */
(async function listenRedisExpiry() {
  await redisClient.configSet("notify-keyspace-events", "Ex");

  await redisClient.pSubscribe("__keyevent@0__:expired", async (key) => {
    if (!key.startsWith("hold:")) return;

    const [, showId, seatId] = key.split(":");

    await db.query(
      `UPDATE seats
         SET status='AVAILABLE',
             held_by=NULL,
             booking_id=NULL,
             hold_expires_at=NULL
         WHERE show_id=? AND seat_id=? AND status='HELD'`,
      [showId, seatId]
    );

    const [seats] = await db.query("SELECT * FROM seats WHERE show_id=?", [
      showId,
    ]);

    broadcast({ type: "UPDATE", showId, seats });
  });
})();

/* =========================
   CONFIRM BOOKING
========================= */
app.post("/seat/confirm", async (req, res) => {
  const { showId, seatId, bookingId } = req.body;

  const redisKey = `hold:${showId}:${seatId}`;
  const redisHold = await redisClient.get(redisKey);

  if (!redisHold) {
    return res.json({ success: false, message: "Hold expired" });
  }

  const data = JSON.parse(redisHold);
  if (data.bookingId !== bookingId) {
    return res.json({ success: false, message: "Booking mismatch" });
  }

  await db.query(
    "UPDATE seats SET status='BOOKED', hold_expires_at=NULL WHERE show_id=? AND seat_id=?",
    [showId, seatId]
  );

  await redisClient.del(redisKey);

  const [seats] = await db.query("SELECT * FROM seats WHERE show_id=?", [
    showId,
  ]);

  broadcast({ type: "UPDATE", showId, seats });

  res.json({ success: true });
});
