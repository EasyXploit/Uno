// events/declareUno.js
// Handles a player declaring UNO or other players pointing out omission

// Import the necessary utilities
const { shuffle } = require('../utils/deckUtils');

// Export the event handler
module.exports = (io, socket, pool, verbose) => {

    // Listens for the 'declareUno' event
    socket.on('declareUno', async ({ code, user_id, target_user_id }) => {

        try {

            // Fetches the room details from the database
            const roomRes = await pool.query(
                'SELECT id, is_finished, is_paused, has_started, draw_pile, discard_pile FROM rooms WHERE code=$1',
                [code]
            );

            // If the room does not exist, emits an error
            if (roomRes.rows.length === 0) return socket.emit('errorUno', { error: 'Room not found' });

            // Extracts the room information
            const room = roomRes.rows[0];

            // Extracts the room ID
            const room_id = room.id;

            // If the game is not active, emits an error
            if (!room.has_started || room.is_finished || room.is_paused) return socket.emit('errorUno', { error: 'Game not active' });

            // Case A: player declares UNO
            if (!target_user_id || target_user_id === user_id) {

                // Fetches the player's details from the database
                const playerRes = await pool.query(
                    'SELECT id, deck FROM players WHERE room_id=$1 AND user_id=$2',
                    [room_id, user_id]
                );

                // If the player does not exist, returns
                if (playerRes.rows.length === 0) return;

                // Extracts the player information
                const player = playerRes.rows[0];

                // Parses the player's deck
                const deck = typeof player.deck === 'string' ? JSON.parse(player.deck) : (player.deck || []);

                // If the player has exactly 1 card
                if (deck.length === 1) {

                    // Emits the UNO declaration to all players in the room
                    io.to(code).emit('declareUno', { code: code, user_id: user_id });

                    // Logs the UNO declaration
                    console.log(`[${new Date().toLocaleString()}] (${code}) Player ${user_id} declared UNO`);

                // If the player does not have exactly 1 card
                } else {

                    // Emits an error
                    socket.emit('errorUno', { error: 'UNO can only be declared with 1 card left' });
                };

                // Ends processing for Case A
                return;
            };

            // Case B: Another player points out omission
            const targetRes = await pool.query(
                'SELECT id, deck FROM players WHERE room_id=$1 AND user_id=$2',
                [room_id, target_user_id]
            );

            // If the target player does not exist, returns
            if (targetRes.rows.length === 0) return;

            // Fetches all sockets in the room
            const sockets = await io.in(code).fetchSockets();

            // Finds the target player's socket
            const targetSocket = sockets.find(s => s.data.user_id === target_user_id);

            // If the target player is not connected
            if (!targetSocket) {

                // Emits an error
                socket.emit('errorUno', { error: 'Target player not connected' });

                // Ends processing
                return;
            };

            // Extracts the target player's information
            const targetPlayer = targetRes.rows[0];

            // Parses the player's deck
            const targetDeck = typeof targetPlayer.deck === 'string' ? JSON.parse(targetPlayer.deck) : (targetPlayer.deck || []);

            // If the target player has exactly 1 card
            if (targetDeck.length === 1) {

                // Logs the UNO penalty action if verbose mode is enabled
                if (verbose) console.log(`[${new Date().toLocaleString()}] (${code}) Player ${target_user_id} penalized for not declaring UNO.`);

                // Emits the penalty event to all clients
                io.to(code).emit('unoPenalty', { penalized: target_user_id });

                // Prepares to draw 2 penalty cards
                let drawPile = typeof room.draw_pile === 'string' ? JSON.parse(room.draw_pile) : (room.draw_pile || []);

                // Parses the discard pile
                let discardPile = typeof room.discard_pile === 'string' ? JSON.parse(room.discard_pile) : (room.discard_pile || []);

                // Array to hold the penalty cards
                const penaltyCards = [];

                // If the draw pile has less than 2 cards
                if (drawPile.length < 2 && discardPile.length > 1) {

                    // Saves the top card of the discard pile
                    const topCard = discardPile.pop();

                    // Reshuffles the discard pile into the draw pile
                    drawPile = shuffle(discardPile);

                    // Resets the discard pile with the top card
                    await pool.query(
                        'UPDATE rooms SET draw_pile=$1, discard_pile=$2 WHERE id=$3',
                        [JSON.stringify(drawPile), JSON.stringify([topCard]), room_id]
                    );
                };

                // Draws up to 2 cards
                for (let i = 0; i < 2 && drawPile.length > 0; i++) {

                    // Draws a card from the draw pile
                    const card = drawPile.shift();

                    // Adds the card to the penalty cards
                    penaltyCards.push(card);

                    // Emits the drawn card to the target player's socket
                    io.to(targetSocket.id).emit('cardDrawn', { user_id: target_user_id, card });
                };

                // Updates the draw pile in the database
                await pool.query('UPDATE rooms SET draw_pile=$1 WHERE id=$2', [JSON.stringify(drawPile), room_id]);

                // Updates the target player's deck in the database
                await pool.query('UPDATE players SET deck=$1 WHERE id=$2', [JSON.stringify([...targetDeck, ...penaltyCards]), targetPlayer.id]);

                // Emits the updated deck size to all players
                io.to(code).emit('deckSizeUpdated', { user_id: target_user_id, deckSize: targetDeck.length + penaltyCards.length });

            } else {

                // Emits an error
                socket.emit('errorUno', { error: 'Target player cannot be penalized' });
            };

        } catch (err) {

            // If verbose mode is enabled, logs the error
            if (verbose) console.error(`[${new Date().toLocaleString()}] (${code}) declareUno error:`, err);

            // Emits a generic error message
            socket.emit('errorUno', { error: 'Internal server error' });
        };
    });
};
