// botManager.js
// Manages the starting and stopping of BotPlayer instances in game rooms

// Imports the BotPlayer class
const BotPlayer = require('./botPlayer');

// Generates the server URL from environment variables
const serverPort = process.env.SERVER_PORT || 3500;
const serverBaseUrl = process.env.SERVER_PUBLIC_URL || 'http://localhost';
const serverUrl = process.env.NODE_ENV === 'development' ? `http://localhost:${serverPort}` : serverBaseUrl;

// Map to keep track of active bots in each room
const activeBots = new Map();

// Helper function to pause execution for a given duration
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Function to start a set of bots in a specified room
async function startBots(roomCode, bots) {

  // Array to hold the BotPlayer instances
  const instances = [];

  // Iterates over each bot configuration received
  for (let i = 0; i < bots.length; i++) {

    // Introduces a short delay between starting each bot
    await sleep(2000);

    // Extracts the bot configuration
    const bot = bots[i];

    // Logs the bot starting event
    console.log(`[${new Date().toLocaleString()}] (${roomCode}) Starting bot ${bot.user_id} ...`);

    // Creates a new BotPlayer instance
    const botPlayer = new BotPlayer(
      serverUrl,
      roomCode,
      bot.user_id,
      { difficulty: bot.bot_difficulty, minDelayMs: 3000, maxDelayMs: 5000 },
      false
    );

    // Joins the bot to the room
    botPlayer.join();

    // Adds the bot instance to the array
    instances.push(botPlayer);

    // Stores the active bots for the room
    activeBots.set(roomCode, instances);
  };

  // Returns the array of BotPlayer instances
  return instances;
};


// Function to stop all bots in a specified room
function stopBots(roomCode) {

  // Retrieves the list of active bots for the room
  const bots = activeBots.get(roomCode) || [];

  // If there are no bots, exits the function
  if (bots.length === 0) return;

  // For each bot in the room
  bots.forEach(bot => {

    // If the bot's socket is connected
    if (bot.socket && bot.socket.connected) {

      // Disconnects the bot's socket from the server
      bot.socket.disconnect();
    };
  });

  // Removes the room entry from the activeBots map
  activeBots.delete(roomCode);

  // Logs the bots stopping event
  console.log(`[${new Date().toLocaleString()}] (${roomCode}) All bots leaved the room`);
};

// Exports the startBots and stopBots functions
module.exports = { startBots, stopBots };
