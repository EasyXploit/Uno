// events/drawCard.js
// Handles a player drawing a card from the draw pile

// Imports the utility to shuffle the deck
const { shuffle } = require('../utils/deckUtils');

// Export the event handler
module.exports = (io, socket, pool, verbose) => {

  // Listens for the 'drawCard' event
  socket.on('drawCard', async ({ code, user_id, voluntary }) => {

    try {

      // Fetches the room details from the database
      const roomRes = await pool.query(
        'SELECT id, draw_pile, discard_pile, has_started, is_finished, is_paused, game_direction FROM rooms WHERE code=$1',
        [code]
      );

      // If the room does not exist
      if (roomRes.rows.length === 0) {

        // Emits an error back to the client
        socket.emit('errorDrawCard', { error: 'Room not found' });

        // Ends the process
        return;
      };

      // Extracts the room information
      const room = roomRes.rows[0];

      // If the game has not started
      if (!room.has_started) {

        // Emits an error back to the client
        socket.emit('errorDrawCard', { error: 'Game has not started yet' });

        // Ends the process
        return;
      };

      // If the game is finished
      if (room.is_finished) {

        // Emits an error back to the client
        socket.emit('errorDrawCard', { error: 'Game already finished' });

        // Ends the process
        return;
      };

      // If the game is paused
      if (room.is_paused) {

        // Emits an error back to the client
        socket.emit('errorDrawCard', { error: 'Game is paused, waiting for all players' });

        // Ends the process
        return;
      };

      // Extracts the room ID
      const room_id = room.id;

      // Parses the draw pile
      let drawPile = typeof room.draw_pile === 'string' ? JSON.parse(room.draw_pile) : (room.draw_pile || []);

      // Fetches turn order and current turn index
      const turnOrderRes = await pool.query(
        'SELECT turn_order, current_turn_index FROM rooms WHERE id = $1',
        [room_id]
      );

      // Extracts turn order and current turn index
      const { turn_order, current_turn_index } = turnOrderRes.rows[0];

      // If it's not the player's turn
      if (turn_order[current_turn_index] !== user_id) {

        // Emits an error back to the client
        socket.emit('errorDrawCard', { error: 'Not your turn' });

        // Ends the process
        return;
      };

      // Fetches the player's details from the database
      const playerRes = await pool.query(
        'SELECT id, deck FROM players WHERE room_id = $1 AND user_id = $2',
        [room_id, user_id]
      );

      // If the player is not found in the room
      if (playerRes.rows.length === 0) {

        // Emits an error back to the client
        socket.emit('errorDrawCard', { error: 'Player not in room' });

        // Ends the process
        return;
      };

      // Extracts the player information
      const player = playerRes.rows[0];

      // Parses the player's deck
      const deck = typeof player.deck === 'string' ? JSON.parse(player.deck) : (player.deck || []);

      // If no cards left in drawPile
      if (drawPile.length === 0) {

        // Parses the discard pile
        const discardPile = typeof room.discard_pile === 'string' ? JSON.parse(room.discard_pile) : (room.discard_pile || []);

        // If there are enough cards to reshuffle
        if (discardPile.length > 1) {

          // Keeps the top card
          const topCard = discardPile[discardPile.length - 1];

          // Takes the rest of the discard pile
          const rest = discardPile.slice(0, -1);

          // Shuffles the rest into a new draw pile
          drawPile = shuffle(rest);

          // Updates the database with the new piles
          await pool.query(
            'UPDATE rooms SET draw_pile = $1, discard_pile = $2 WHERE id = $3',
            [JSON.stringify(drawPile), JSON.stringify([topCard]), room_id]
          );

        } else {

          // Emits an error back to the client
          socket.emit('errorDrawCard', { error: 'No cards left to draw' });

          // Ends the process
          return;
        };
      };

      // Draws the top card from the draw pile
      const drawn = drawPile.shift();

      // If no card could be drawn (should not happen here)
      if (!drawn) {

        // Logs a warning if verbose mode is enabled
        if (verbose) console.warn(`[${new Date().toLocaleString()}] (${code}) WARNING: No card could be drawn, draw pile exhausted after recycle. The game state may be inconsistent.`);

        // Emits an error back to the client
        socket.emit('errorDrawCard', { error: 'No cards available to draw' });

        // Ends the process
        return;
      };

      // Updates the draw pile in the database
      await pool.query(
        'UPDATE rooms SET draw_pile = $1 WHERE id = $2',
        [JSON.stringify(drawPile), room_id]
      );

      // Adds the drawn card to the player's deck
      await pool.query(
        'UPDATE players SET deck = $1 WHERE id = $2',
        [JSON.stringify([...deck, drawn]), player.id]
      );

      // Calculates the new deck size for the player
      const newDeckSize = deck.length + 1;

      // Emits the drawn card to the player privately
      io.to(socket.id).emit('cardDrawn', { user_id, card: drawn, deckSize: newDeckSize });

      // Emits the updated deck size to other players in the room
      io.to(code).emit('deckSizeUpdated', { user_id, deckSize: newDeckSize });

      // Updates the last action index for the room
      const seqResult = await pool.query(
        'UPDATE rooms SET last_action_index = last_action_index + 1 WHERE id = $1 RETURNING last_action_index',
        [room_id]
      );

      // Extracts the new sequence number
      const seq = seqResult.rows[0].last_action_index;

      // Queries the last action to check for duplicates
      const lastAction = await pool.query(
        'SELECT * FROM room_actions WHERE room_id=$1 AND sequence_number=$2',
        [room_id, seq]
      );

      // If a duplicate action is found
      if (lastAction.rows.length > 0) {

        // Emits an error back to the client
        socket.emit('errorDrawCard', { error: 'Duplicate action detected' });

        // Ends the process
        return;
      };

      // Inserts the draw action into the room actions log
      await pool.query(
        `INSERT INTO room_actions (room_id, sequence_number, player_id, action_type, payload)
        VALUES ($1, $2, $3, $4, $5)`,
        [room_id, seq, player.id, 'DRAW_CARD', JSON.stringify(drawn)]
      );

      // If the draw was voluntary, check if the player can play
      if (voluntary) {
        
        // Fetches the updated player's deck
        const updatedPlayerRes = await pool.query(
          'SELECT deck FROM players WHERE room_id = $1 AND user_id = $2',
          [room_id, user_id]
        );

        // Parses the updated deck
        const updatedDeck = typeof updatedPlayerRes.rows[0].deck === 'string'
          ? JSON.parse(updatedPlayerRes.rows[0].deck)
          : (updatedPlayerRes.rows[0].deck || []);

        // Parses the discard pile
        const discardPile = typeof room.discard_pile === 'string'
          ? JSON.parse(room.discard_pile)
          : (room.discard_pile || []);

        // Gets the top card of the discard pile
        const topCard = discardPile.length ? discardPile[discardPile.length - 1] : null;

        // Checks if the player can play any card
        const canPlay = updatedDeck.some(c =>
          c.color === topCard.color ||
          c.value === topCard.value ||
          c.color === 'black'
        );

        // If the player cannot play
        if (!canPlay) {
          
          // Calculates the length of the turn order
          const turnOrderLength = turn_order.length;

          // Stores the next index
          let nextIndex;

          // If the game direction is clockwise
          if (room.game_direction === 'clockwise') {

            // Calculates the next index
            nextIndex = (current_turn_index + 1) % turnOrderLength;

          // If the game direction is counter-clockwise
          } else {

            // Calculates the next index
            nextIndex = (current_turn_index - 1 + turnOrderLength) % turnOrderLength;
          };

          // Updates the current turn index in the database
          await pool.query('UPDATE rooms SET current_turn_index=$1 WHERE id=$2', [nextIndex, room_id]);

          // Emits the next turn to all players in the room
          io.to(code).emit('nextTurn', {
            currentPlayer: turn_order[nextIndex],
            direction: room.game_direction,
            topCard,
            sequence_number: seq
          });
        };
        
      } else {

        // Stores the length of the turn order
        const turnOrderLength = turn_order.length;

        // Stores the next index
        let nextIndex;

        // If the game direction is clockwise
        if (room.game_direction === 'clockwise') {

          // Calculates the next index
          nextIndex = (current_turn_index + 1) % turnOrderLength;

        // If the game direction is counter-clockwise
        } else {

          // Calculates the next index
          nextIndex = (current_turn_index - 1 + turnOrderLength) % turnOrderLength;
        };

        // Updates the current turn index in the database
        await pool.query('UPDATE rooms SET current_turn_index=$1 WHERE id=$2', [nextIndex, room_id]);

        // Parses the discard pile
        const discardPile = typeof room.discard_pile === 'string'
          ? JSON.parse(room.discard_pile)
          : (room.discard_pile || []);
        const topCard = discardPile.length ? discardPile[discardPile.length - 1] : null;

        // Emits the next turn to all players in the room
        io.to(code).emit('nextTurn', {
          currentPlayer: turn_order[nextIndex],
          direction: room.game_direction,
          topCard,
          sequence_number: seq
        });
      };

      // Logs the draw action if verbose mode is enabled
      if (verbose) console.log(`[${new Date().toLocaleString()}] (${code}) ${user_id <= 10 ? 'Bot' : 'Player'} ${user_id} drew a card:`, drawn, `(new deck size: ${newDeckSize}) (sequence: ${seq})`);

    } catch (err) {

      // Logs the error if verbose mode is enabled
      if (verbose) console.error(`[${new Date().toLocaleString()}] (${code}) drawCard error:`, err);

      // Emits a generic error back to the client
      socket.emit('errorDrawCard', { error: 'Internal server error' });
    };
  });
};
