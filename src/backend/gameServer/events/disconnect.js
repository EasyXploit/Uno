// events/disconnect.js
// Handles disconnection of existing socket connections

// Imports the bot manager's functions
const { stopBots } = require('../bots/botManager');

// Exports a function that sets up the disconnect event handler for a socket
module.exports = (io, socket, pool, verbose, roomConnections) => {

  // Disconnection event: handles client disconnection
  socket.on('disconnect', async () => {

    try {

      // Logs the disconnection event
      console.log(`Client disconnected: ${socket.id}`);

      // Extracts the room_id and the user_id from the socket's stored data, if available
      let { room_id, user_id } = socket.data || {};

      // If no room_id is stored in socket data
      if (!room_id) {

        // For each entry in the roomConnections map
        for (const [rid, set] of roomConnections.entries()) {

          // If the set of connections for this room contains the socket ID
          if (set.has(socket.id)) {

            // Assigns the found room ID to room_id
            room_id = rid;

            // Stops searching once found
            break;
          };
        };
      };

      // If no room_id is found, exit
      if (!room_id) return;

      // Retrieves the set of connections for the room
      const set = roomConnections.get(room_id);

      // If a set of connections exists for the room
      if (set) {

        // Removes the socket ID from the set
        set.delete(socket.id);

        // If user_id is known, removes it from the set as well
        if (user_id) set.delete(user_id);
      };

      // Queries the room's current status from the database
      const roomResult = await pool.query(
        'SELECT is_finished, is_paused FROM rooms WHERE id = $1',
        [room_id]
      );

      // Extracts the room data from the query result
      const room = roomResult.rows[0];

      // If the room does not exist
      if (!room) {

        // Logs a message if verbose logging is enabled
        if (verbose) console.error(`[${new Date().toLocaleString()}] (DB_ID: ${room_id}) Room not found during disconnect handling. It may have been deleted`);

        // Exits the handler
        return;
      };

      // If the room is finished, no further action is needed
      if (room.is_finished) return;

      // Updates the room to paused state if not already paused
      const pausedUpdate = await pool.query(
        'UPDATE rooms SET is_paused = true WHERE id = $1 AND is_paused = false RETURNING code',
        [room_id]
      );

      // If the room was successfully paused
      if (pausedUpdate.rows.length > 0) {

        // Retrieves the room code from the update result
        const code = pausedUpdate.rows[0].code;

        // Notifies all clients in the room that the game is paused
        io.to(code).emit('gamePaused', { room_id, code, missingPlayer: user_id });

        // Stops the bots in the room
        stopBots(code);

        // Logs the game pause event if verbose logging is enabled
        if (verbose) console.log(`[${new Date().toLocaleString()}] (${code}) Game paused due to a missing player`);
      };

    } catch (err) {

      // Logs any errors that occur during disconnection handling
      if (verbose) console.error('disconnect error:', err);
    };
  });
};
