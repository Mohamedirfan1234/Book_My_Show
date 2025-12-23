const seats = {};

for (let i = 1; i <= 30; i++) {
  seats[`A${i}`] = {
    seatId: `A${i}`,
    status: "AVAILABLE",
    heldBy: null,
    bookingId: null,
  };
}

module.exports = seats;
