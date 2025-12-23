const redis = require("redis");

// Create Redis client (default: localhost:6379)
const client = redis.createClient();

client.on("error", (err) => console.log("Redis Client Error", err));

// Connect asynchronously
(async () => {
  await client.connect();
})();

// Export the client to use in other files
module.exports = client;
