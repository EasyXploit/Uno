// events/connection.js
// Handles new client connections and registers event handlers

// Imports the individual event handlers
const joinRoomHandler = require('./joinRoom');
const drawCardHandler = require('./drawCard');
const playCardHandler = require('./playCard');
const passTurnHandler = require('./passTurn');
const disconnectHandler = require('./disconnect');
const leaveRoomHandler = require('./leaveRoom');
const declareUnoHandler = require('./declareUno');

// Exports a function that sets up event handlers for a new socket connection
module.exports = (io, socket, pool, verbose, roomConnections) => {

  try {

    // Checks if handlers have already been registered for this socket
    if (!socket._handlersRegistered) {

      // Logs the new connection
      console.log(`New client connected: ${socket.id}`);

      // Registers each handler for the socket
      joinRoomHandler(io, socket, pool, verbose, roomConnections);
      disconnectHandler(io, socket, pool, verbose, roomConnections);
      leaveRoomHandler(io, socket, pool, verbose);
      playCardHandler(io, socket, pool, verbose);
      drawCardHandler(io, socket, pool, verbose);
      passTurnHandler(io, socket, pool, verbose);
      declareUnoHandler(io, socket, pool, verbose);

      // Marks that handlers have been registered for this socket
      socket._handlersRegistered = true;
    };
    
  } catch (err) {

    // Logs any errors that occur during connection handling
    if (verbose) console.error('connection error:', err);
  };
};
