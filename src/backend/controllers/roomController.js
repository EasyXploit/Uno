// roomController.js
// Controller for room-related operations.

// Requires the database connection pool
const pool = require('../db/configure');

// Requires bot management utilities
const { stopBots } = require('../gameServer/bots/botManager');

// Function to generate a unique room code
const generateRoomCode = () => {

    // Generates and returns a random room code
    return Math.random().toString(36).substring(2, 10).toUpperCase();
};

// Helper to map DB row (snake_case) to API object (camelCase)
const mapRoomRow = (row) => {
    return {
        id: row.id,
        code: row.code,
        hostId: row.host_id,
        createdAt: row.created_at,
        hasStarted: row.has_started,
        isFinished: row.is_finished,
        lastActionIndex: row.last_action_index
    };
};

// Function to create a new room
const createRoom = async (req, res) => {

    // Extracts the required fields from the request body
    const { host_id, hasStarted = false, isFinished = false, playersAmount, botsAmount = 0, botsDifficulty = 'easy' } = req.body;

    // Validates the required fields
    if (!host_id) return res.status(400).json({ error: 'host_id is required' });
    if (!playersAmount) return res.status(400).json({ error: 'playersAmount is required' });
    if (botsAmount < 0) return res.status(400).json({ error: 'botsAmount must be >= 0' });
    if (botsAmount >= playersAmount) return res.status(400).json({ error: 'At least 1 real player required' });
    if (!['easy', 'medium', 'hard'].includes(botsDifficulty)) return res.status(400).json({ error: 'Invalid botsDifficulty: must be easy, medium or hard' });

    try {

        // Verifies that the host user exists
        const hostCheck = await pool.query('SELECT id FROM users WHERE id = $1', [host_id]);

        // If the host user does not exist
        if (hostCheck.rows.length === 0) {

            // Returns a 404 error if the host user is not found
            return res.status(404).json({ error: 'Host user not found' });
        };

    } catch (err) {

        // Logs any errors that occur during the process
        console.error('Error checking host user:', err);

        // Returns a 500 error for any other server issues
        return res.status(500).json({ error: 'Internal server error' });
    };

    // If playersAmount is not provided
    if (!playersAmount) {

        // Returns a 400 error if playersAmount is not provided
        return res.status(400).json({ error: 'playersAmount is required' });
    };

    // Maximum attempts to generate a unique code
    const MAX_ATTEMPTS = 5;

    // Attempt counter
    let attempt = 0;

    try {

        // While we have attempts left
        while (attempt < MAX_ATTEMPTS) {

            // Generates a new room code
            const code = generateRoomCode();

            try {
                
                // Starts a query transaction
                await pool.query('BEGIN');

                // Inserts the new room into the database
                const roomResult = await pool.query(
                    'INSERT INTO rooms (code, host_id, has_started, is_finished, players_amount, bots_amount) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
                    [code, host_id, hasStarted, isFinished, playersAmount, botsAmount]
                );

                // Maps the room row to the API object
                const roomRow = roomResult.rows[0];

                // Inserts the host player
                await pool.query(
                    'INSERT INTO players (room_id, user_id, is_bot) VALUES ($1, $2, false)',
                    [roomRow.id, host_id]
                );

                // Updates the turn order to include the host as the first player
                await pool.query(
                    'UPDATE rooms SET turn_order = array_append(turn_order, $1) WHERE id = $2',
                    [host_id, roomRow.id]
                );

                // For each bot to add
                for (let i = 0; i < botsAmount; i++) {

                    // Calculates the bot user ID (1 to 4)
                    const botUserId = i + 1;

                    // Inserts the bot player into the players table
                    await pool.query(
                        'INSERT INTO players (room_id, user_id, is_bot, bot_difficulty) VALUES ($1, $2, true, $3)',
                        [roomRow.id, botUserId, botsDifficulty]
                    );

                    // Updates the turn order to include the bot
                    await pool.query(
                        'UPDATE rooms SET turn_order = array_append(turn_order, $1) WHERE id = $2',
                        [botUserId, roomRow.id]
                    );
                };

                // Commits the transaction
                await pool.query('COMMIT');

                // Maps the room row to the API object
                const mapped = mapRoomRow(roomRow);

                // Fetches the players in the newly created room
                const playersQuery = await pool.query(
                    `SELECT
                        p.id AS player_id,
                        p.user_id,
                        u.username,
                        p.is_bot,
                        p.bot_difficulty,
                        p.joined_at
                    FROM players p
                    LEFT JOIN users u ON p.user_id = u.id
                    WHERE p.room_id = $1
                    ORDER BY p.id`,
                   [roomRow.id]
               );

               // Attaches the players to the room object
               mapped.players = playersQuery.rows;

               // Returns the newly created room object with a 201 status
               return res.status(201).json(mapped);

            } catch (err) {

                // Rollback on error inside transaction
                try { await pool.query('ROLLBACK'); } catch (e) { /* ignore rollback errors */ };
                
                // If the error is a unique violation on code
                if (err.code === '23505') {

                    // Increments the attempt counter
                    attempt++;

                    // Tries again with a new code
                    continue;
                };

                // Rethrow other errors
                throw err;
            };
        };

        // If exhausted attempts, returns an error asking the client to retry
        return res.status(500).json({ error: 'Unable to generate unique room code, please try again' });

    } catch (err) {

        // Logs any errors that occur during the process
        console.error('Error creating room:', err);

        // Returns a 500 error for any other server issues
        res.status(500).json({ error: 'Internal server error' });
    };
};

// Function to get a single room by code
const getRoomByCode = async (req, res) => {

    // Extracts the room code from the request parameters
    const { code } = req.params;

    // Validates that the code is a non-empty string
    if (!code || typeof code !== 'string') {

        // Returns a 400 error for invalid input
        return res.status(400).json({ error: 'Invalid room code' });
    };

    try {

        // Queries the rooms table by code
        const result = await pool.query('SELECT * FROM rooms WHERE code = $1', [code]);

        // If no room is found
        if (result.rows.length === 0) {

            // Returns a 404 error
            return res.status(404).json({ error: 'Room not found' });
        };

        // Returns the room object with a 200 status
        res.status(200).json(mapRoomRow(result.rows[0]));

    } catch (err) {

        // Logs any errors that occur during the query
        console.error('Error fetching room:', err);

        // Returns a 500 error for server issues
        res.status(500).json({ error: 'Internal server error' });
    };
};

// Function to list all players in a room
const listPlayersInRoom = async (req, res) => {

    // Extracts the room code from the request parameters
    const { code } = req.params;

    try {

        // Searches for the room by its code in the database, to get its ID
        const roomResult = await pool.query('SELECT id FROM rooms WHERE code = $1', [code]);

        // If the room does not exist
        if (roomResult.rows.length === 0) {

            // Returns a 404 error
            return res.status(404).json({ error: 'Room not found' });
        };

        // Obtains the room ID from the query result
        const room_id = roomResult.rows[0].id;

        // Select players and linked user information when present
        const playersResult = await pool.query(
            `SELECT
                players.id AS player_id,
                players.user_id,
                users.username,
                players.is_bot,
                players.bot_difficulty,
                players.joined_at
            FROM players
            LEFT JOIN users ON players.user_id = users.id
            WHERE players.room_id = $1
            ORDER BY players.id`,
            [room_id]
        );

        // Returns the list of players with a 200 status
        res.status(200).json(playersResult.rows);

    } catch (err) {

        // Logs any errors that occur during the process
        console.error('Error fetching players:', err);

        // Returns a 500 error for any other server issues
        res.status(500).json({ error: 'Internal server error' });
    };
};

// Function to handle a player leaving a room
const leaveRoom = async (req, res) => {

    // Extracts the room code from the request parameters and user_id from the body
    const { code } = req.params;
    const authUserId = req.user.id;

    // Validates the required fields and returns errors if missing
    if (!code) return res.status(400).json({ error: 'Room code is required' });

    try {

        // Fetches the room by its code
        const roomRes = await pool.query(
            'SELECT id FROM rooms WHERE code = $1',
            [code]
        );

        // If the room does not exist in the database, returns a 404 error
        if (roomRes.rows.length === 0) return res.status(404).json({ error: 'Room not found' });

        // Parses the room ID from the query result
        const room_id = roomRes.rows[0].id;

        // Queries the players table to check if the user is a player in the room
        const playerRes = await pool.query(
            'SELECT id FROM players WHERE room_id = $1 AND user_id = $2',
            [room_id, authUserId]
        );

        // If the user is not a player in the room, returns a 404 error
        if (playerRes.rows.length === 0) return res.status(404).json({ error: 'User is not a player in the room' });

        // Marks the room as finished without a winner
        await pool.query(
            'UPDATE rooms SET is_finished = true, winner = NULL WHERE id = $1',
            [room_id]
        );

        // Stops any bots associated with the room
        try { stopBots(code); } catch (e) { /* Ignores errors */ }

        // Gets the Socket.io instance from the app context
        const io = req.app.get('io');

        // Notifies all clients in the room that the game has finished due to abandonment
        if (io) io.to(code).emit('gameFinished', { reason: 'abandoned', abandoning_user: authUserId });
        else console.warn('Socket.io instance not found in app context');

        // Returns a success message with a 200 status
        return res.status(200).json({ message: 'Room abandoned and finished successfully' });

    } catch (err) {

        // Logs any errors that occur during the process
        console.error(`Error leaving room: ${err}`);

        // Returns a 500 error for any other server issues
        return res.status(500).json({ error: 'Internal server error' });
    };
};

// Exports the controller functions
module.exports = { createRoom, getRoomByCode, listPlayersInRoom, leaveRoom };
