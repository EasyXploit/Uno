// events/passTurn.js
// Handles a player passing their turn

// Exports a function that sets up the 'passTurn' event listener
module.exports = (io, socket, pool, verbose) => {

  // Listens for 'passTurn' event from the client
  socket.on('passTurn', async ({ code, user_id }) => {

    try {

      // Fetches the room details from the database
      const roomRes = await pool.query(
        `SELECT id, turn_order, current_turn_index, discard_pile, game_direction,
                has_started, is_finished, is_paused
        FROM rooms
        WHERE code=$1`,
        [code]
      );

      // If the room does not exist, exit early
      if (roomRes.rows.length === 0) {

        // Emits an error back to the client
        socket.emit('errorPassTurn', { error: 'Room not found' });

        // Ends the process
        return;
      }

      // Extracts the room information
      const room = roomRes.rows[0];

      // If the game has not started
      if (!room.has_started) {

        // Emits an error back to the client
        socket.emit('errorPassTurn', { error: 'Game has not started yet' });

        // Ends the process
        return;
      };

      // If the game is finished
      if (room.is_finished) {

        // Emits an error back to the client
        socket.emit('errorPassTurn', { error: 'Game already finished' });

        // Ends the process
        return;
      };

      // If the game is paused
      if (room.is_paused) {

        // Emits an error back to the client
        socket.emit('errorPassTurn', { error: 'Game is paused, waiting for all players' });

        // Ends the process
        return;
      };

      // Parses the turn order
      const len = room.turn_order.length;

      // If it's not the player's turn
      if (room.turn_order[room.current_turn_index] !== user_id) {

        // Emits an error back to the client
        socket.emit('errorPassTurn', { error: 'Not your turn' });

        // Ends the process
        return;
      };

      // Stores the next turn index
      let nextIndex;

      // If the game direction is clockwise
      if (room.game_direction === 'clockwise') {

        // Calculates the next turn index in a clockwise manner
        nextIndex = (room.current_turn_index + 1) % len;

      // If the game direction is counterclockwise
      } else {

        // Calculates the next turn index in a counterclockwise manner
        nextIndex = (room.current_turn_index - 1 + len) % len;
      };

      // Updates the last action index for the room
      const seqRes = await pool.query(
        'UPDATE rooms SET last_action_index = last_action_index + 1 WHERE id = $1 RETURNING last_action_index',
        [room.id]
      );

      // Extracts the new sequence number
      const seq = seqRes.rows[0].last_action_index;

      // Queryes the last action to prevent duplicates
      const lastAction = await pool.query(
        'SELECT * FROM room_actions WHERE room_id=$1 AND sequence_number=$2',
        [room.id, seq]
      );

      // If a duplicate action is found
      if (lastAction.rows.length > 0) {

        // Emits an error back to the client
        socket.emit('errorPassTurn', { error: 'Duplicate action detected' });

        // Ends the process
        return;
      };

      // Inserts the pass turn action into the room actions log
      await pool.query(
        `INSERT INTO room_actions (room_id, sequence_number, player_id, action_type, payload)
        VALUES ($1, $2, (SELECT id FROM players WHERE room_id=$1 AND user_id=$3), $4, $5)`,
        [room.id, seq, user_id, 'PASS_TURN', '{}']
      );

      // Updates the current turn index in the database
      await pool.query(
        'UPDATE rooms SET current_turn_index=$1 WHERE id=$2',
        [nextIndex, room.id]
      );

      // Parses the discard pile
      const pile = typeof room.discard_pile === 'string' ? JSON.parse(room.discard_pile) : (room.discard_pile || []);

      // Determines the top card of the discard pile
      const topCard = pile.length ? pile[pile.length - 1] : null;

      // Emits the nextTurn event to all clients in the room
      io.to(code).emit('nextTurn', {
        currentPlayer: room.turn_order[nextIndex],
        direction: room.game_direction,
        topCard,
        sequence_number: seq
      });

      // Logs the pass turn action if verbose mode is enabled
      if (verbose) console.log(`[${new Date().toLocaleString()}] (${code}) ${user_id <= 10 ? 'Bot' : 'Player'} ${user_id} passed the turn. Next player is player ${room.turn_order[nextIndex]}`);

    } catch (err) {

      // Logs the error if verbose mode is enabled
      if (verbose) console.error(`[${new Date().toLocaleString()}] (${code}) passTurn error:`, err);

      // Emits a generic error back to the client
      socket.emit('errorPassTurn', { error: 'Internal server error' });
    };
  });
};
