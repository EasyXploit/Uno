// gameServer/server.js
// Sets up the Socket.IO game server

// Imports the required modules
const { Server } = require('socket.io');
const pool = require('../db/configure');

// Determines verbosity level based on environment
const verbose = process.env.NODE_ENV !== 'production';

// Imports the connection handler module
const connectionHandler = require('./events/connection');

// Function to set up the game server
function setupGameServer(httpServer) {
  
  // Initializes a Socket.IO server on top of the HTTP server
  const io = new Server(httpServer, { cors: { origin: '*' } });

  // Creates a map to track room connections
  const roomConnections = new Map();

  // Delegates connection handling to the connectionHandler module
  io.on('connection', (socket) => {

    // Calls the connection handler with the necessary parameters
    connectionHandler(io, socket, pool, verbose, roomConnections);
  });

  // On server startup, mark all active rooms as paused
  (async () => {

    try {

      // Updates all rooms that have started but not finished to be paused
      await pool.query(
        'UPDATE rooms SET is_paused = true WHERE has_started = true AND is_finished = false'
      );
      
    } catch (err) {

      // Logs any errors that occur during the update
      console.error(`[${new Date().toLocaleString()}] Error pausing active rooms on server startup:`, err);
    };
  })();

  // Returns the configured Socket.IO server instance
  return io;
};

// Exports the setupGameServer function
module.exports = setupGameServer;
