// index.js
// Script to create and manage multiple BotPlayer instances for testing the game server with bots acting as fake players.

// Imports the required modules
const BotPlayer = require('../../src/backend/gameServer/bots/botPlayer');
const axios = require('axios');

// Fake players configuration: quantity, difficulty (easy, medium, hard), and response delay range. Insert more bots as needed.
const FAKE_PLAYERS_CONFIG = [
  { id: 11, difficulty: 'hard', minDelayMs: 2000, maxDelayMs: 3000 },
  { id: 12, difficulty: 'hard', minDelayMs: 2000, maxDelayMs: 3000 },
  { id: 13, difficulty: 'medium', minDelayMs: 3000, maxDelayMs: 5000 },
  { id: 14, difficulty: 'easy', minDelayMs: 4000, maxDelayMs: 7000 },
  { id: 15, difficulty: 'easy', minDelayMs: 4000, maxDelayMs: 7000 }
];

// Determines the fixed room size based on environment variable or FAKE_PLAYERS_CONFIG length, capped at 5
const fixedRoomSize = process.env.ROOM_SIZE ? (process.env.ROOM_SIZE <= 5 ? process.env.ROOM_SIZE : 5) : (FAKE_PLAYERS_CONFIG.length <= 5 ? FAKE_PLAYERS_CONFIG.length : 5);  

// Configuration flags and constants
const SERVER_PORT = process.env.SERVER_PORT || 3500;                                    // Server port number
const SERVER_URL = `http://localhost:${SERVER_PORT}`                                    // Full server URL     
const FIXED_ROOM_CODE = process.env.FIXED_ROOM_CODE || null;                            // Fixed room code for bots to join (if any)
const ROOM_SIZE = fixedRoomSize;                                                        // Number of players capacity in the room
const BOTS_AMOUNT = process.env.BOTS_AMOUNT || 0;                                       // Number of bots to create
const BOTS_DIFFICULTY = process.env.BOTS_DIFFICULTY || 'easy';                          // Difficulty level for the bots
const VERBOSE_GAMEPLAY = process.env.VERBOSE_GAMEPLAY === 'true' || true;               // Flag for detailed gameplay logs
const ENABLE_RECONNECT_TEST =  process.env.ENABLE_RECONNECT_TEST === 'true' || false;   // Flag to activate/deactivate reconnection testing
const RECONNECT_TEST_DOWNTIME =  process.env.RECONNECT_TEST_DOWNTIME || 15000;          // Downtime duration for reconnection test (in milliseconds)
const RECONNECT_TEST_MIN_MS =  process.env.RECONNECT_TEST_MIN_MS || 30000;              // Minimum delay before simulating a disconnect (in milliseconds)
const RECONNECT_TEST_MAX_MS =  process.env.RECONNECT_TEST_MAX_MS || 60000;              // Maximum delay before simulating a disconnect (in milliseconds)
const DELAY_BETWEEN_JOINS =  process.env.DELAY_BETWEEN_JOINS || 3000;                   // Delay between fake player joins (in milliseconds)

// Helper function to simulate random disconnect/reconnect
function randomDisconnectReconnect(fakePlayer, minMs = RECONNECT_TEST_MIN_MS, maxMs = RECONNECT_TEST_MAX_MS) {

  // Calculates a random delay between minMs and maxMs
  const delay = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;

  // Sets a timeout to simulate a random disconnect/reconnect
  setTimeout(() => {

    // Logs the disconnection event
    console.log(`[${new Date().toLocaleString()}] Fake player ${fakePlayer.user_id} is going to simulate a disconnection ...`);

    // Disconnects the fake player's socket
    fakePlayer.socket.disconnect();

    // Sets a timeout to reconnect after a fixed downtime
    setTimeout(() => {

      // Logs the reconnection attempt
      console.log(`[${new Date().toLocaleString()}] Fake player ${fakePlayer.user_id} reconnecting...`);

      // Reconnects the fake player's socket
      fakePlayer.socket.connect();

      // Joins the room again after reconnecting
      fakePlayer.join();

      // If reconnection testing is enabled
      if (ENABLE_RECONNECT_TEST) {

        // Schedules the next random disconnect/reconnect
        randomDisconnectReconnect(fakePlayer, minMs, maxMs);
      };
    }, RECONNECT_TEST_DOWNTIME);
  }, delay);
};

// Helper function to log in a bot and retrieve its user data and token
async function loginBot(username, email) {

  // Logs the bot login attempt
  console.log(`[${new Date().toLocaleString()}] Logging in bot ${username} in ${SERVER_URL} ...`);

  // Sends a login request to the server
  const res = await axios.post(`${SERVER_URL}/api/users/login`, {
    email: `${email}`,
    password: 'DummyP@ssw0rd'
  });

  // Logs successful login
  console.log(`[${new Date().toLocaleString()}] Bot ${username} logged in successfully.`);

  // Returns the user data and token
  return res.data;
};

// Self-invoking async function to create the room and bots
(async () => {

  // Helper function to pause execution for a given duration
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

  // Initializes the room code variable
  let roomCode = FIXED_ROOM_CODE;

  // If no fixed room code is provided, create a new room
  if (!roomCode) {

    try {

      // Logins the host bot to create the room. Using the first bot as host (ID = 11).
      const hostAuth = await loginBot('ShadowAce101', 'shadowace101@uno.easysnet.es');

      // Creates a new game room via API call
      const res = await axios.post(`${SERVER_URL}/api/rooms`, {
        host_id: hostAuth.user.id,
        playersAmount: ROOM_SIZE,
        botsAmount: BOTS_AMOUNT,
        botsDifficulty: BOTS_DIFFICULTY
      }, {
        headers: { Authorization: `Bearer ${hostAuth.token}` }
      });

      // Extracts the room code from the response
      roomCode = res.data.code;

      // Logs the room creation event
      console.log(`[${new Date().toLocaleString()}] Room created with code: ${roomCode}`);

    } catch (error) {

      // Logs any error that occurs during room creation
      console.error(`[${new Date().toLocaleString()}] Error creating room: ${error.message}`);

      // Exits the function on error
      return;
    };

  } else {

    // Logs the usage of a fixed room code
    console.log(`[${new Date().toLocaleString()}] Using fixed room code: ${roomCode}`);
  };

  // For each fake player configuration
  for (let i = 0; i < (ROOM_SIZE - BOTS_AMOUNT); i++) {

    // Retrieves the fake player configuration for the current index
    const fakePlayer = FAKE_PLAYERS_CONFIG[i];

    // Creates a new BotPlayer instance
    const botPlayer = new BotPlayer(
      SERVER_URL,
      roomCode,
      fakePlayer.id,
      { difficulty: fakePlayer.difficulty, minDelayMs: fakePlayer.minDelayMs, maxDelayMs: fakePlayer.maxDelayMs },
      VERBOSE_GAMEPLAY
    );

    // Logs the fake player creation event
    console.log(`[${new Date().toLocaleString()}] Fake player ${fakePlayer.id} created with difficulty: ${botPlayer.difficulty}`);

    // If reconnection testing is enabled, starts the random disconnect/reconnect simulation
    if (ENABLE_RECONNECT_TEST) randomDisconnectReconnect(botPlayer);

    // Waits before creating the next fake player
    await sleep(DELAY_BETWEEN_JOINS);
  };
})();
