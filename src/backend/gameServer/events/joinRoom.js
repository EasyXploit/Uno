// events/joinRoom.js
// Handles player joining a room, starting/resuming game if conditions met

// Imports utility functions for deck operations
const { shuffle, generateFullDeck } = require('../utils/deckUtils');

// Imports the bot manager's functions
const { startBots, stopBots } = require('../bots/botManager');

// Exports the joinRoom event handler
module.exports = (io, socket, pool, verbose, roomConnections) => {

  // Listens for the 'joinRoom' event from the client
  socket.on('joinRoom', async ({ code, user_id }) => {

    // Converts the room code to uppercase for consistency
    code = code.toUpperCase();

    try {

      // Fetches room details from the database
      const roomResult = await pool.query(
        'SELECT id, turn_order, players_amount, bots_amount, has_started, is_paused, is_finished, current_turn_index, game_direction, discard_pile FROM rooms WHERE code = $1',
        [code]
      );

      // If the room does not exist
      if (roomResult.rows.length === 0) {

        // Emits an error back to the client
        socket.emit('errorJoin', { error: 'Room not found' });

        // Ends the join room process
        return;
      };

      // Logs the join attempt if verbose logging is enabled
      if (verbose) console.log(`[${new Date().toLocaleString()}] (${code}) ${user_id <= 10 ? 'Bot' : 'Player'} ${user_id} is joining the room ...`);

      // Destructures the room details
      const {
        id: room_id,
        turn_order,
        players_amount,
        bots_amount,
        has_started,
        is_paused,
        is_finished,
        current_turn_index,
        game_direction,
        discard_pile
      } = roomResult.rows[0];

      // Calculates the number of real (non-bot) players in the room
      const realPlayersAmount = players_amount - bots_amount;

      // If the game is already finished
      if (is_finished) {

        // Emits an error back to the client
        socket.emit('errorJoin', { error: 'Game already finished' });

        // Logs the failed join if verbose logging is enabled
        if (verbose) console.log(`[${new Date().toLocaleString()}] (${code}) ${user_id <= 10 ? 'Bot' : 'Player'} ${user_id} failed to join: Game already finished`);

        // Ends the join room process
        return;
      };

      // Checks if the player is already in the room, by querying the players table
      const existingPlayerResult = await pool.query(
        'SELECT id, deck FROM players WHERE room_id = $1 AND user_id = $2',
        [room_id, user_id]
      );

      // Determines if the player is already in the room based on the query result
      const alreadyInRoom = existingPlayerResult.rows.length > 0;

      // Variable to hold the player ID
      let player_id;

      // If the player is not already in the room
      if (!alreadyInRoom) {

        // Inserts the new player into the players table with an empty deck
        const playerResult = await pool.query(
          'INSERT INTO players (room_id, user_id, is_bot, deck) VALUES ($1, $2, $3, $4) RETURNING id',
          [room_id, user_id, false, JSON.stringify([])]
        );

        // Variable to hold the player ID
        player_id = playerResult.rows[0].id;

        // Determines the current turn order array
        const currentTurnOrder = Array.isArray(turn_order) ? turn_order : (turn_order || []);

        // If the user is not already in the turn order
        if (!currentTurnOrder.includes(user_id)) {

          // Appends the user ID to the turn order array in the database
          await pool.query(
            'UPDATE rooms SET turn_order = array_append(turn_order, $1) WHERE id = $2',
            [user_id, room_id]
          );
        };

      } else {

        // If the player is already in the room, retrieves its ID
        player_id = existingPlayerResult.rows[0].id;
      };

      // Joins the Socket.IO room corresponding to the game room
      socket.join(code);

      // Stores user and room IDs in the socket data for future reference
      socket.data.user_id = user_id;
      socket.data.room_id = room_id;

      try {

        // Fetches all players with deck sizes and usernames
        const playersRes = await pool.query(`
          SELECT 
            p.user_id,
            p.is_bot,
            p.has_won,
            COALESCE(jsonb_array_length(p.deck), 0) AS deck_size,
            u.username
          FROM players p
          LEFT JOIN users u ON p.user_id = u.id
          WHERE p.room_id = $1;
        `, [room_id]);

        // Parses the discard pile
        const discardPile = typeof roomResult.rows[0].discard_pile === 'string'
          ? JSON.parse(roomResult.rows[0].discard_pile)
          : (roomResult.rows[0].discard_pile || []);

        // Gets the top card of the discard pile
        const topCard = discardPile.length ? discardPile[discardPile.length - 1] : null;

        // Emits a snapshot to the joining socket only
        io.to(socket.id).emit('roomSnapshot', {
          room_id,
          code,
          players_amount,
          bots_amount,
          has_started,
          is_paused,
          is_finished,
          turn_order,
          current_turn_index,
          game_direction,
          topCard,
          players: playersRes.rows.map(r => ({
            user_id: r.user_id,
            username: r.username,
            is_bot: r.is_bot,
            has_won: r.has_won,
            deckSize: r.deck_size || 0
          }))
        });
        
        // Restores the deck of the player who just re-joined
        const myPlayerRes = await pool.query(
          'SELECT deck FROM players WHERE room_id = $1 AND user_id = $2',
          [room_id, socket.data.user_id]
        );

        // If the player is found
        if (myPlayerRes.rows.length > 0) {

          // Parses the player's deck from JSON
          const myDeck = typeof myPlayerRes.rows[0].deck === 'string'
            ? JSON.parse(myPlayerRes.rows[0].deck)
            : (myPlayerRes.rows[0].deck || []);

          // Sends the deck only to this socket
          io.to(socket.id).emit('deckAssigned', { deck: myDeck });
        };

      } catch (snapErr) {

        // Logs any errors that occur while building the room snapshot
        if (verbose) console.error(`[${new Date().toLocaleString()}] (${code}) Error building roomSnapshot:`, snapErr);
      };

      // Notifies all clients in the room that a new player has joined
      io.to(code).emit('playerJoined', { player_id, user_id });

      // Logs the successful join if verbose logging is enabled
      if (verbose) console.log(`[${new Date().toLocaleString()}] (${code}) ${user_id <= 10 ? 'Bot' : 'Player'} ${user_id} joined the room!`);

      // If no connections set exists for the room, creates one
      if (!roomConnections.has(room_id)) roomConnections.set(room_id, new Set());

      // Adds the user ID to the room's connections set
      roomConnections.get(room_id).add(user_id);

      // Also adds the socket ID to the room's connections set
      roomConnections.get(room_id).add(socket.id);

      // Fetches all player user IDs in the room
      const playersRes = await pool.query('SELECT user_id FROM players WHERE room_id = $1', [room_id]);

      // Maps the result to an array of user IDs
      const allPlayers = playersRes.rows.map(r => r.user_id);

      // Fetches all currently connected sockets in the room
      const sockets = await io.in(code).fetchSockets();

      // Maps the connected sockets to an array of user IDs
      const connectedUserIds = sockets.map(s => s.data.user_id);

      // Counts the number of players in the room
      const playersCount = allPlayers.length;

      // Checks if all players are currently connected
      const allConnected = allPlayers.every(uid => connectedUserIds.includes(uid));

      // If the game has not started because enough players have joined
      if (!has_started && connectedUserIds.length === realPlayersAmount) {

        // If there are bots to start in the room
        if (bots_amount > 0) {

          // Queries the bots in the room
          const bots = await pool.query(
            'SELECT user_id, bot_difficulty FROM players WHERE room_id = $1 AND is_bot = true',
            [room_id]
          );

          // Starts the bots for the room
          await startBots(code, bots.rows);

          // Ends the join room process
          return;
        };
      };

      // If the game has not started because enough players have joined
      if (!has_started && playersCount >= players_amount && connectedUserIds.length === players_amount) {

        // Prepare a deck
        const fullDeck = shuffle(generateFullDeck());

        // Initialize a draw pile
        const drawPile = [...fullDeck];

        // Queries all players with their IDs in the room
        const playersWithIdsRes = await pool.query('SELECT id, user_id FROM players WHERE room_id = $1', [room_id]);

        // For each of the players of the room
        for (const p of playersWithIdsRes.rows) {

          // Draw 7 cards for the player's hand
          const hand = drawPile.splice(0, 7);

          // Query to update the player's deck in the database
          await pool.query('UPDATE players SET deck = $1 WHERE id = $2', [JSON.stringify(hand), p.id]);

          // Find the socket corresponding to the player
          const target = sockets.find(s => s.data.user_id === p.user_id);

          // If the target socket is found, emit the deckAssigned event to that socket
          if (target) io.to(target.id).emit('deckAssigned', { deck: hand });
        };

        // Draw the first card for the discard pile
        let firstCard = drawPile.shift();

        // Ensures that the first card is not a wild card
        while (firstCard.value === 'wild' || firstCard.value === 'wild_draw4') {

          // Places the wild card back into the draw pile
          drawPile.push(firstCard);

          // Shuffles the draw pile again
          shuffle(drawPile);

          // Picks a new first card
          firstCard = drawPile.shift();
        };

        // Updates the discard and draw piles in the database
        await pool.query(
          'UPDATE rooms SET discard_pile = $1, draw_pile = $2 WHERE id = $3',
          [JSON.stringify([firstCard]), JSON.stringify(drawPile), room_id]
        );

        // Initializes starting player index and game direction
        let startingPlayerIndex = 0;
        let direction = game_direction;

        // If the first card is skip
        if (firstCard.value === 'skip') {

          // Sets the starting player index to 1 to skip the first player
          startingPlayerIndex = 1;

          // Updates the current turn index in the database
          await pool.query('UPDATE rooms SET current_turn_index = $1 WHERE id = $2', [startingPlayerIndex, room_id]);
        };

        // If the first card has the reverse effect
        if (firstCard.value === 'reverse') {

          // Toggles the game direction
          direction = (game_direction === 'clockwise') ? 'counterclockwise' : 'clockwise';

          // Updates the game direction in the database
          await pool.query('UPDATE rooms SET game_direction = $1 WHERE id = $2', [direction, room_id]);

          // If there are only 2 players
          if (turn_order.length === 2) {

            // Sets the starting player index to 1 to effectively skip the other player
            startingPlayerIndex = 1;

            // Updates the current turn index in the database
            await pool.query('UPDATE rooms SET current_turn_index = $1 WHERE id = $2', [startingPlayerIndex, room_id]);
          };
        };

        // If the first card has the draw2 effect
        if (firstCard.value === 'draw2') {

          // Retrieves the updated turn order from the database
          const updatedRoomRes = await pool.query('SELECT turn_order FROM rooms WHERE id = $1', [room_id]);

          // Calculates the turn order array based on the retrieved data
          const updatedTurnOrderDraw2 = Array.isArray(updatedRoomRes.rows[0].turn_order) ? updatedRoomRes.rows[0].turn_order : (updatedRoomRes.rows[0].turn_order || []);

          // Identifies the first user to draw cards
          const firstUserId = updatedTurnOrderDraw2[0];

          // Queries the player who needs to draw cards
          const targetPlayerRes = await pool.query(
            'SELECT id, deck FROM players WHERE room_id = $1 AND user_id = $2',
            [room_id, firstUserId]
          );

          // If the target player is found
          if (targetPlayerRes.rows.length > 0) {

            // Stores the target player row
            const target = targetPlayerRes.rows[0];

            // Parses the target player's deck from JSON 
            const targetDeck = typeof target.deck === 'string' ? JSON.parse(target.deck) : (target.deck || []);

            // Array to hold the drawn cards
            const drawnCards = [];

            // If the draw pile has less than 2 cards, reshuffles the discard pile into it
            if (drawPile.length < 2 && discardPile.length > 1) {

              // Keeps the top card of the discard pile
              const topCard = discardPile[discardPile.length - 1];

              // Takes the rest of the discard pile
              const rest = discardPile.slice(0, -1);

              // Shuffles the rest into a new draw pile
              drawPile = shuffle(rest);

              // Queries to update the draw and discard piles in the database
              await pool.query(
                'UPDATE rooms SET draw_pile = $1, discard_pile = $2 WHERE id = $3',
                [JSON.stringify(drawPile), JSON.stringify([topCard]), room_id]
              );
            };

            // Draws 2 cards from the draw pile
            for (let i = 0; i < 2 && drawPile.length > 0; i++) drawnCards.push(drawPile.shift());

            // Persists the updated draw pile in the database
            await pool.query('UPDATE rooms SET draw_pile = $1 WHERE id = $2', [JSON.stringify(drawPile), room_id]);

            // Updates the target player's deck with the drawn cards
            await pool.query('UPDATE players SET deck = $1 WHERE id = $2', [JSON.stringify([...targetDeck, ...drawnCards]), target.id]);

            // For each drawn card
            for (const drawnCard of drawnCards) {

              // Finds the socket corresponding to the target player
              const targetSocket = sockets.find(s => s.data.user_id === firstUserId);

              // Emits the cardDrawn event only to the target player
              if (targetSocket) io.to(targetSocket.id).emit('cardDrawn', { card: drawnCard });
            };

            // Calculates the new deck size
            const newDeckSize = targetDeck.length + drawnCards.length;

            // Emits the deckSizeUpdated event to all clients in the room
            io.to(code).emit('deckSizeUpdated', { user_id: firstUserId, deckSize: newDeckSize });

            // Sets the starting player index to 1, as the next player will start
            startingPlayerIndex = 1;

          } else {

            // This case should not happen, but just in case, logs an error
            if (verbose) console.error(`[${new Date().toLocaleString()}] (${code}) Error: Target player for draw2 not found`);

            // Emits a generic error to the client
            socket.emit('errorJoin', { error: 'Internal server error' });
          };
        };

        // Refreshes the turn order from the database
        const updatedRoomRes = await pool.query('SELECT turn_order FROM rooms WHERE id = $1', [room_id]);

        // Calculates the turn order array based on the retrieved data
        const updatedTurnOrder = Array.isArray(updatedRoomRes.rows[0].turn_order) ? updatedRoomRes.rows[0].turn_order : (updatedRoomRes.rows[0].turn_order || []);

        // Query to set the game as started in the database
        await pool.query(
          'UPDATE rooms SET has_started = true WHERE id = $1',
          [room_id]
        );

        // Builds the room snapshot to emit
        const roomRes = await pool.query(`
          SELECT id, code, players_amount, bots_amount, has_started, is_paused, is_finished,
                current_turn_index, game_direction, discard_pile, turn_order
          FROM rooms WHERE id = $1
        `, [room_id]);

        // Fetches all players with deck sizes and usernames
        const playersRes = await pool.query(`
          SELECT 
            p.user_id,
            p.is_bot,
            p.has_won,
            COALESCE(jsonb_array_length(p.deck), 0) AS deck_size,
            u.username
          FROM players p
          LEFT JOIN users u ON p.user_id = u.id
          WHERE p.room_id = $1
        `, [room_id]);

        // Constructs the room snapshot object
        const roomSnapshot = {
          room_id: roomRes.rows[0].id,
          code: roomRes.rows[0].code,
          players_amount: roomRes.rows[0].players_amount,
          bots_amount: roomRes.rows[0].bots_amount,
          has_started: roomRes.rows[0].has_started,
          is_paused: roomRes.rows[0].is_paused,
          is_finished: roomRes.rows[0].is_finished,
          current_turn_index: roomRes.rows[0].current_turn_index,
          game_direction: roomRes.rows[0].game_direction,
          topCard: roomRes.rows[0].discard_pile[0] || null,
          turn_order: roomRes.rows[0].turn_order,
          players: playersRes.rows.map(r => ({
            user_id: r.user_id,
            username: r.username,
            is_bot: r.is_bot,
            has_won: r.has_won,
            deckSize: r.deck_size || 0
          }))
        };

        // Emits the room snapshot to all clients in the room
        io.to(roomRes.rows[0].code).emit('roomSnapshot', roomSnapshot);

        // Query to get the deck of the player who just joined
        const myPlayerRes = await pool.query(
          'SELECT deck FROM players WHERE room_id = $1 AND user_id = $2',
          [room_id, socket.data.user_id]
        );

        // If the player is found
        if (myPlayerRes.rows.length > 0) {

          // Parses the player's deck from JSON
          const myDeck = typeof myPlayerRes.rows[0].deck === 'string'
            ? JSON.parse(myPlayerRes.rows[0].deck)
            : (myPlayerRes.rows[0].deck || []);

          // Sends the deck only to this socket
          io.to(socket.id).emit('deckAssigned', { deck: myDeck });
        };

        // Emits the gameStarted event to all clients in the room
        io.to(roomRes.rows[0].code).emit('gameStarted', roomSnapshot);

        // Sets the current turn index in the database
        await pool.query(
          'UPDATE rooms SET current_turn_index = $1 WHERE id = $2',
          [startingPlayerIndex, room_id]
        );

        // Identifies the starting player
        const startingPlayer = updatedTurnOrder[startingPlayerIndex];

        // Emits the next turn to all clients in the room, indicating whose turn it is, what the game direction is, and the top card on the discard pile
        io.to(code).emit('nextTurn', { currentPlayer: startingPlayer, direction, topCard: firstCard });

        // Logs the game start if verbose logging is enabled
        if (verbose) console.log(`[${new Date().toLocaleString()}] (${code}) Game started! First card is:`, firstCard, `Starting player is: ${startingPlayer}`);

        // Ends the join room process
        return;
      };

      // If the game had already started:
      if (has_started) {

        // Case A: it was paused and now all real players (no bots) are present, then join the bots (if any)
        if (is_paused && connectedUserIds.length === realPlayersAmount && bots_amount > 0) {

          // Queries the bots in the room
          const bots = await pool.query(
            'SELECT user_id, bot_difficulty FROM players WHERE room_id = $1 AND is_bot = true',
            [room_id]
          );

          // Resumes the bots in the room
          await startBots(code, bots.rows);
        };

        // Case B: it was paused and now all players (including bots) are connected
        if (is_paused && connectedUserIds.length === players_amount) {

          // Records the resuming of the game in the database
          const updated = await pool.query(
            'UPDATE rooms SET is_paused = false WHERE id = $1 AND is_paused = true RETURNING current_turn_index, game_direction, turn_order, discard_pile',
            [room_id]
          );

          // If the game was successfully resumed
          if (updated.rows.length > 0) {

            // Builds the room snapshot to emit
            const resumedRoomRes = await pool.query(`
              SELECT id, code, players_amount, bots_amount, has_started, is_paused, is_finished,
                    current_turn_index, game_direction, discard_pile, turn_order
              FROM rooms WHERE id = $1
            `, [room_id]);

            // Fetches all players with deck sizes and usernames
            const playersRes = await pool.query(`
              SELECT p.user_id, p.is_bot, p.has_won,
                    COALESCE(jsonb_array_length(p.deck), 0) AS deck_size,
                    u.username
              FROM players p
              LEFT JOIN users u ON p.user_id = u.id
              WHERE p.room_id = $1
            `, [room_id]);

            // Parses the discard pile
            const pile = typeof resumedRoomRes.rows[0].discard_pile === 'string'
              ? JSON.parse(resumedRoomRes.rows[0].discard_pile)
              : (resumedRoomRes.rows[0].discard_pile || []);

            // Gets the top card of the discard pile
            const topCard = pile.length ? pile[pile.length - 1] : null;

            // Constructs the room snapshot object
            const roomSnapshot = {
              room_id: resumedRoomRes.rows[0].id,
              code: resumedRoomRes.rows[0].code,
              players_amount: resumedRoomRes.rows[0].players_amount,
              bots_amount: resumedRoomRes.rows[0].bots_amount,
              has_started: resumedRoomRes.rows[0].has_started,
              is_paused: resumedRoomRes.rows[0].is_paused,
              is_finished: resumedRoomRes.rows[0].is_finished,
              current_turn_index: resumedRoomRes.rows[0].current_turn_index,
              game_direction: resumedRoomRes.rows[0].game_direction,
              topCard,
              turn_order: resumedRoomRes.rows[0].turn_order,
              players: playersRes.rows.map(r => ({
                user_id: r.user_id,
                username: r.username,
                is_bot: r.is_bot,
                has_won: r.has_won,
                deckSize: r.deck_size || 0
              }))
            };

            // Emits the snapshot and the resumed event
            io.to(code).emit('gameResumed', roomSnapshot);

            // Finds the player who is re-joining to restore their deck
            const myPlayerRes = await pool.query(
              'SELECT deck FROM players WHERE room_id = $1 AND user_id = $2',
              [room_id, user_id]
            );

            // If the player is found
            if (myPlayerRes.rows.length > 0) {

              // Parses the player's deck from JSON
              const myDeck = typeof myPlayerRes.rows[0].deck === 'string'
                ? JSON.parse(myPlayerRes.rows[0].deck)
                : (myPlayerRes.rows[0].deck || []);

              // Sends the cards only to that socket
              io.to(socket.id).emit('deckAssigned', { deck: myDeck });
            };

            // Logs the resuming event if verbose logging is enabled
            if (verbose) console.log(`[${new Date().toLocaleString()}] (${code}) Game resumed as all players reconnected`);

            // Retrieves the resumed game state
            const order = Array.isArray(roomSnapshot.turn_order) ? roomSnapshot.turn_order : (roomSnapshot.turn_order || []);

            // Determines the next player based on the current turn index
            const nextPlayer = order[roomSnapshot.current_turn_index];

            // Emits the next turn to all clients in the room, indicating whose turn it is, what the game direction is, and the top card on the discard pile
            io.to(code).emit('nextTurn', { currentPlayer: nextPlayer, direction: roomSnapshot.game_direction, topCard });

            // Ends the join room process
            return;
          };
        };

        // Case C: it was not paused, but NOT all are connected, then pause now
        if (!is_paused && !allConnected) {

          // Records the pausing of the game in the database
          const pausedUpdate = await pool.query(
            'UPDATE rooms SET is_paused = true WHERE id = $1 AND is_paused = false RETURNING code',
            [room_id]
          );

          // Emits the gamePaused event to all clients in the room
          if (pausedUpdate.rows.length > 0) io.to(code).emit('gamePaused', { room_id, code });

          // Stops the bots in the room
          stopBots(code);

          // Logs the pausing event
          if (verbose) console.log(`[${new Date().toLocaleString()}] (${code}) Game is paused as not all players are connected`);

          // Ends the join room process
          return;
        };

        // Case D: it was not paused and all are connected, then just emit the current turn
        if (!is_paused && allConnected) {

          // Retrieves the current state needed to emit the next turn
          const stateRes = await pool.query(
            'SELECT current_turn_index, game_direction, turn_order, discard_pile FROM rooms WHERE id = $1',
            [room_id]
          );

          // Stores the current state row
          const row = stateRes.rows[0];

          // Determines the turn order array
          const order = Array.isArray(row.turn_order) ? row.turn_order : (row.turn_order || []);

          // Determines the next player based on the current turn index
          const nextPlayer = order[row.current_turn_index];

          // Gets the discard pile
          const pile = typeof row.discard_pile === 'string' ? JSON.parse(row.discard_pile) : (row.discard_pile || []);

          // Gets the top card of the discard pile
          const topCard = pile.length ? pile[pile.length - 1] : null;

          // Emits the next turn to all clients in the room, indicating whose turn it is, what the game direction is, and the top card on the discard pile
          io.to(code).emit('nextTurn', { currentPlayer: nextPlayer, direction: row.game_direction, topCard });

          // Ends the join room process
          return;
        };
      };

    } catch (err) {

      // Logs any errors that occur during join room handling
      if (verbose) console.error(`[${new Date().toLocaleString()}] (${code}) joinRoom error:`, err);

      // Emits a generic error to the client
      socket.emit('errorJoin', { error: 'Internal server error' });
    }
  });
};
