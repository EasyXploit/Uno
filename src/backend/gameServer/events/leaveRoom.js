// events/leaveRoom.js
// Handles a player abandoning a room

// Imports the required bot management functions
const { stopBots } = require('../bots/botManager');

// Exports the leaveRoom event handler
module.exports = (io, socket, pool, verbose) => {

    // Listens for the 'leaveRoom' event
    socket.on('leaveRoom', async ({ code, user_id }) => {

    try {

        // Looks for the room by its code in the database
        const roomRes = await pool.query('SELECT id FROM rooms WHERE code = $1', [code]);

        // If the room does not exist
        if (roomRes.rows.length === 0) {

            // Sends an error back to the client
            socket.emit('errorLeave', { error: 'Room not found' });

            // Ends the function execution
            return;
        };

        // Extracts the room ID from the query result
        const room_id = roomRes.rows[0].id;

        // Marks the room as finished without a winner
        await pool.query(
            'UPDATE rooms SET is_finished = true, winner = NULL WHERE id = $1',
            [room_id]
        );

        // Stops any bots associated with the room
        stopBots(code);

        // Notifies all clients in the room
        io.to(code).emit('gameFinished', { reason: 'abandoned', abandoning_user: user_id });

        // Logs the room abandonment event if verbose logging is enabled
        if (verbose) console.log(`[${new Date().toLocaleString()}] (${code}) Room finished due to abandonment by user ${user_id}`);

    } catch (err) {

        // Logs any errors that occur during the process
        if (verbose) console.error(`[${new Date().toLocaleString()}] (${code}) leaveRoom error:`, err);

        // Sends a generic error message back to the client
        socket.emit('errorLeave', { error: 'Internal server error' });
    };
  });
};
