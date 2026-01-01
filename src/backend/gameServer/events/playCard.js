// events/playCard.js
// Handles a player playing a card

// Imports the necessary utilities
const { shuffle, isValidPlay } = require('../utils/deckUtils');

// Imports the bot manager's functions
const { stopBots } = require('../bots/botManager');

// Exports the playCard event handler
module.exports = (io, socket, pool, verbose) => {

  // Listens for the playCard event
  socket.on('playCard', async ({ code, user_id, card }) => {

    try {

      // Queries the room information from the database
      const roomResult = await pool.query(
        'SELECT id, turn_order, has_started, is_finished, is_paused, current_turn_index, game_direction, discard_pile, draw_pile FROM rooms WHERE code = $1',
        [code]
      );

      // If the room does not exist, throws an error
      if (roomResult.rows.length === 0) {

        // Emits an error back to the client
        socket.emit('errorPlayCard', { error: 'Room not found' });

        // Ends the process
        return;
      };

      // Destructures the room information
      const {
        id: room_id,
        turn_order,
        has_started,
        is_finished,
        is_paused,
        current_turn_index,
        game_direction,
        discard_pile,
        draw_pile
      } = roomResult.rows[0];

      // If the game has not started
      if (!has_started) {

        // Emits an error back to the client
        socket.emit('errorPlayCard', { error: 'Game has not started yet' });

        // Ends the process
        return;
      };

      // If the game is already finished
      if (is_finished) {

        // Emits an error back to the client
        socket.emit('errorPlayCard', { error: 'Game already finished' });

        // Ends the process 
        return;
      };

      // If the game is paused
      if (is_paused) {

        // Emits an error back to the client
        socket.emit('errorPlayCard', { error: 'Game is paused, waiting for all players' });

        // Ends the process
        return;
      };

      // Queries the player's information from the database
      const playerResult = await pool.query(
        'SELECT id, deck FROM players WHERE room_id = $1 AND user_id = $2',
        [room_id, user_id]
      );

      // If the player is not found in the room
      if (playerResult.rows.length === 0) {

        // Emits an error back to the client
        socket.emit('errorPlayCard', { error: 'Player not in the room' });

        // Ends the process
        return;
      };

      // Destructures the player's information
      const playerRow = playerResult.rows[0];
      const playerRowId = playerRow.id;

      // If it's not the player's turn
      if (turn_order[current_turn_index] !== user_id) {

        // Emits an error back to the client
        socket.emit('errorPlayCard', { error: 'Not your turn' });

        // Ends the process
        return;
      };

      // Parses the discard pile from the database
      const discardPile = typeof discard_pile === 'string' ? JSON.parse(discard_pile) : (discard_pile || []);

      // Gets the top card of the discard pile
      const topCard = discardPile.length ? discardPile[discardPile.length - 1] : null;

      // If the card is a wild card, it must have a chosen color
      if ((card.value === 'wild' || card.value === 'wild_draw4') && card.color === 'black') {

        // Emits an error back to the client
        socket.emit('errorPlayCard', { error: 'Wild must have a chosen color' });

        // Ends the process
        return;
      };

      // If the play is not valid according to the game rules
      if (!isValidPlay(card, topCard)) {

        // Emits an error back to the client
        socket.emit('errorPlayCard', { error: 'Play against the rules' });

        // Logs the invalid play attempt
        if (verbose) console.log(`[${new Date().toLocaleString()}] (${code}) Invalid play by user ${user_id}:`, card, 'against top card:', topCard);

        // Ends the process
        return;
      };

      // Parses the player's deck from the database
      const deck = typeof playerRow.deck === 'string' ? JSON.parse(playerRow.deck) : (playerRow.deck || []);

      // Checks if the player has the card in its deck
      const hasCard = deck.some(deckCard => {


        // If the card is a wild card and matches
        if (deckCard.value === card.value && (deckCard.color === 'black' || deckCard.color === card.color)) {

          // Matches a wild card in the player's deck
          return true;
        };

        // If the card is a non-wild card and matches
        if (deckCard.color === card.color && deckCard.value === card.value) {

          // Matches a non-wild card in the player's deck
          return true;
        }

        // Does not match this card
        return false;
      });

      // If the player does not have the card
      if (!hasCard) {

        // Emits an error back to the client
        socket.emit('errorPlayCard', { error: 'Card not in your deck' });

        // Logs the invalid play attempt
        if (verbose) console.warn(`[${new Date().toLocaleString()}] (${code}) User ${user_id} tried to play a card not in its deck:`, card);

        // Ends the process
        return;
      };

      // Stores the new deck after playing the card
      const newDeck = [];

      // Stores whether the card has been removed
      let removed = false;

      // For each card in the player's deck
      for (const deckCard of deck) {

        // If the card has not been removed yet
        if (!removed) {

          // If the card matches the played card (wild)
          if ((deckCard.value === card.value) && (deckCard.color === 'black' || deckCard.color === card.color)) {

            // Marks the card as removed
            removed = true;

            // Skips adding this card to the new deck
            continue;
          };

          // If the card matches the played card (non-wild)
          if (deckCard.color === card.color && deckCard.value === card.value) {

            // Marks the card as removed
            removed = true;

            // Skips adding this card to the new deck
            continue;
          };
        };

        // Adds the card to the new deck if it hasn'targetPlayer been removed
        newDeck.push(deckCard);
      };

      // Generates the new discard pile with the played card added
      const newDiscardPile = [...discardPile, card];

      // Updates the discard pile in the database
      await pool.query('UPDATE rooms SET discard_pile = $1 WHERE id = $2', [JSON.stringify(newDiscardPile), room_id]);

      // Updates the action sequence and logs the play action
      const seqResult = await pool.query(
        'UPDATE rooms SET last_action_index = last_action_index + 1 WHERE id = $1 RETURNING last_action_index',
        [room_id]
      );

      // Gets the new sequence number
      const seq = seqResult.rows[0].last_action_index;

      // Gets the last action from the database
      const lastAction = await pool.query(
        'SELECT * FROM room_actions WHERE room_id=$1 AND sequence_number=$2 AND player_id=$3 AND action_type=$4',
        [room_id, seq, playerRowId, 'PLAY_CARD']
      );

      // If a duplicate action is found
      if (lastAction.rows.length > 0) {

        // Emits an error back to the client
        socket.emit('errorPlayCard', { error: 'Duplicate action detected' });

        // Logs the duplicate action attempt
        if (verbose) console.warn(`[${new Date().toLocaleString()}] (${code}) Duplicate playCard detected for user ${user_id} (sequence: ${seq})`);

        // Ends the process
        return;
      };

      // Inserts the play action into the room actions log
      await pool.query(
        `INSERT INTO room_actions (room_id, sequence_number, player_id, action_type, payload)
         VALUES ($1, $2, $3, $4, $5)`,
        [room_id, seq, playerRowId, 'PLAY_CARD', JSON.stringify(card)]
      );

      // Updates the player's deck in the database
      await pool.query('UPDATE players SET deck = $1 WHERE id = $2', [JSON.stringify(newDeck), playerRowId]);

      // Gets the new deck size of the player that played the card
      const newDeckSize = newDeck.length;

      // Logs a message indicating the card played by the player, the new deck size and the action sequence number
      if (verbose) console.log(`[${new Date().toLocaleString()}] (${code}) ${user_id <= 10 ? 'Bot' : 'Player'} ${user_id} played a card:`, card, `(new deck size: ${newDeckSize}) (sequence: ${seq})`);

      // Stores how many positions to advance the turn
      let advance = 1;

      // Stores the current game direction
      let direction = game_direction;

      // Stores the new target player's deck size, only in case of draw cards
      let newTargetDeckSize;

      // If the played card is a skip, advance by 2
      if (card.value === 'skip') advance = 2;

      // If the played card is a reverse
      if (card.value === 'reverse') {

        // Toggles the game direction
        direction = (game_direction === 'clockwise') ? 'counterclockwise' : 'clockwise';

        // Updates the game direction in the database
        await pool.query('UPDATE rooms SET game_direction = $1 WHERE id = $2', [direction, room_id]);

        // If there are only two players, a reverse acts like a skip
        if (turn_order.length === 2) {

          // Advances the turn by 2
          advance = 2;
        };
      };

      // If the played card is a draw2 or wild_draw4
      if (card.value === 'draw2' || card.value === 'wild_draw4') {

        // Calculates the turn order length
        const turnOrderLength = turn_order.length;

        // Determines the target index based on the game direction
        const targetIndex = (game_direction === 'clockwise') ? (current_turn_index + 1) % turnOrderLength : (current_turn_index - 1 + turnOrderLength) % turnOrderLength;

        // Gets the target user ID
        const targetUserId = turn_order[targetIndex];

        // Queries the target player's information from the database
        const targetPlayerRes = await pool.query(
          'SELECT id, deck FROM players WHERE room_id = $1 AND user_id = $2',
          [room_id, targetUserId]
        );

        // If the target player is found
        if (targetPlayerRes.rows.length > 0) {

          // Stores the drawn cards
          const drawnCards = [];

          // Parses the draw pile from the database
          let drawPile = typeof draw_pile === 'string' ? JSON.parse(draw_pile) : (draw_pile || []);

          // Determines how many cards are needed to draw
          const needed = card.value === 'draw2' ? 2 : 4;

          // Creates a copy of the discard pile
          const discardPileNow = [...newDiscardPile];

          // If the draw pile does not have enough cards
          if (drawPile.length < needed && discardPileNow.length > 1) {

            // Saves the top card of the discard pile
            const topCard = discardPileNow.pop();

            // Shuffles the discard pile (except the top card) back into the draw pile
            drawPile = shuffle(discardPileNow);

            // Updates the draw and discard piles in the database
            await pool.query(
              'UPDATE rooms SET draw_pile = $1, discard_pile = $2 WHERE id = $3',
              [JSON.stringify(drawPile), JSON.stringify([topCard]), room_id]
            );
          };

          // For the number of needed cards to draw
          for (let i = 0; i < needed && drawPile.length > 0; i++) {

            // Draws a card from the draw pile
            drawnCards.push(drawPile.shift());
          };

          // If not enough cards could be drawn
          if (drawnCards.length < needed) {

            // Logs a warning if not enough cards could be drawn
            if (verbose) console.warn(`[${new Date().toLocaleString()}] (${code}) WARNING: ${user_id <= 10 ? 'Bot' : 'Player'} ${targetUserId} needed ${needed} cards but only drew ${drawnCards.length}. Draw pile exhausted. The game will finish.`);

            // Marks the game as finished in the database
            await pool.query('UPDATE rooms SET is_finished = true WHERE id = $1', [room_id]);

            // Emits the gameFinished event to all clients in the room
            io.to(code).emit('gameFinished', { reason: 'Deck exhausted' });

            // Stops all bots in the room
            stopBots(code);

            // Ends the process
            return;
          };

          // Updates the draw pile in the database
          await pool.query('UPDATE rooms SET draw_pile = $1 WHERE id = $2', [JSON.stringify(drawPile), room_id]);

          // Destructures the target player's information
          const targetPlayer = targetPlayerRes.rows[0];

          // Parses the target player's deck from the database
          const targetPlayerDeck = typeof targetPlayer.deck === 'string' ? JSON.parse(targetPlayer.deck) : (targetPlayer.deck || []);

          // Updates the target player's deck in the database with the drawn cards added
          await pool.query('UPDATE players SET deck = $1 WHERE id = $2', [JSON.stringify([...targetPlayerDeck, ...drawnCards]), targetPlayer.id]);

          // Sets the new deck size of the target player
          newTargetDeckSize = targetPlayerDeck.length + drawnCards.length;
          
          // Fetches all sockets in the room
          const sockets = await io.in(code).fetchSockets();

          // Finds the target player's socket
          const targetSocket = sockets.find(s => s.data.user_id === targetUserId);

          // If the target player's socket is found
          if (targetSocket) {

            // For each drawn card
            for (const drawnCard of drawnCards) {

              // Emits the cardDrawn event only to the target player
              io.to(targetSocket.id).emit('cardDrawn', { user_id: targetUserId, card: drawnCard });

              // Logs the card drawn action if verbose mode is enabled
              if (verbose) console.log(`[${new Date().toLocaleString()}] (${code}) ${user_id <= 10 ? 'Bot' : 'Player'} ${targetUserId} drew a card:`, drawnCard);
            };

            // Advances the turn by 2 for draw cards, because the next player is skipped after drawing
            advance = 2;

          } else {

            // Logs a message if the target player's socket is not found, which should not normally happen
            if (verbose) console.log(`[${new Date().toLocaleString()}] (${code}) Target player's socket for draw not found:`, targetUserId);

            // Emits an error back to the client
            socket.emit('errorPlayCard', { error: 'Internal server error' });

            // Ends the process
            return;
          };

        } else {

          // Logs a message if the target player is not found, which should not normally happen
          if (verbose) console.log(`[${new Date().toLocaleString()}] (${code}) Target player for draw not found:`, targetUserId);

          // Emits an error back to the client
          socket.emit('errorPlayCard', { error: 'Internal server error' });

          // Ends the process
          return;
        };
      };

      // Stores the turn order length
      const turnOrderLength = turn_order.length;

      // Stores the next turn index
      let nextIndex;

      // If the game direction is clockwise
      if (direction === 'clockwise') {

        // Calculates the next turn index in a clockwise direction
        nextIndex = (current_turn_index + advance) % turnOrderLength;

      // If the game direction is counterclockwise
      } else {

        // Calculates the next turn index in a counterclockwise direction
        nextIndex = (current_turn_index - advance + turnOrderLength) % turnOrderLength;
      };

      // Updates the current turn index in the database
      await pool.query('UPDATE rooms SET current_turn_index = $1 WHERE id = $2', [nextIndex, room_id]);

      // Emits the deckSizeUpdated event for the player who played the card to all clients in the room
      io.to(code).emit('deckSizeUpdated', { user_id, deckSize: newDeckSize });

      // Emits the cardPlayed event to all clients in the room
      io.to(code).emit('cardPlayed', { user_id, card, sequence_number: seq });

      // Emits the deckSizeUpdated event for the player to all clients in the room, only if the deck size changed
      if (card.value.includes('draw')) io.to(code).emit('deckSizeUpdated', { user_id, deckSize: newTargetDeckSize });

      // If the player has won (no cards left)
      if (newDeckSize === 0) {

        // Updates the player's has_won status in the database
        await pool.query('UPDATE players SET has_won = true WHERE id = $1', [playerRowId]);

        // Updates the room's is_finished status and winner in the database
        await pool.query(
          'UPDATE rooms SET is_finished = true, winner = $1 WHERE id = $2',
          [user_id, room_id]
        );

        // Emits the gameFinished event to all clients in the room
        io.to(code).emit('gameFinished', { reason: 'Winner detected', winner: user_id });

        // Logs the game finish
        if (verbose) console.log(`[${new Date().toLocaleString()}] (${code}) Game finished. Winner: ${user_id <= 10 ? 'Bot' : 'Player'} ${user_id}`);

        // Stops all bots in the room
        stopBots(code);

        // Ends the process
        return;
      };

      // Gets the new top card of the discard pile
      const topCardNow = newDiscardPile[newDiscardPile.length - 1];

      // Emits the nextTurn event to all clients in the room
      io.to(code).emit('nextTurn', {
        currentPlayer: turn_order[nextIndex],
        direction,
        topCard: topCardNow
      });

    } catch (err) {

      // Logs the error if verbose mode is enabled
      if (verbose) console.error(`[${new Date().toLocaleString()}] (${code}) playCard error:`, err);

      // Emits an error back to the client
      socket.emit('errorPlayCard', { error: 'Internal server error' });
    };
  });
};
