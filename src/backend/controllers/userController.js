// userController.js
// Controller for user-related operations.

// Imports the required modules
const jwt = require('jsonwebtoken');

// Requires the database connection pool
const pool = require('../db/configure');

// Requires bcrypt for password hashing
const bcrypt = require('bcrypt');

// Number of salt rounds for bcrypt
const SALT_ROUNDS = 10;

// Helper to remove sensitive fields before sending to client
const sanitizeUser = (row) => {

    // Removes password_hash from returned object for safety
    const { password_hash, ...rest } = row;

    // Returns the sanitized user object
    return rest;
};

// Function to create a new user
const createUser = async (req, res) => {

    // Extracts username, email, and password from the request body
    const { username, email, password } = req.body;

    // If any of the required fields are missing
    if (!username || !email || !password) {

        // Returns a 400 error for missing fields
        return res.status(400).json({ error: 'Username, email and password are required' });
    };

    try {

        // Hashes the password
        const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

        // Inserts a new user record into the database. Email is optional
        const result = await pool.query(
            'INSERT INTO users (username, email, password_hash) VALUES ($1, $2, $3) RETURNING *',
            [username, email, passwordHash]
        );

        // Retrieves the newly created user
        const newUser = result.rows[0];

        // Sanitizes the user object before sending to client
        const sanitizedUser = sanitizeUser(newUser);

        // Generates a JWT token for the new user
        const token = jwt.sign(
            { id: newUser.id, username: newUser.username },
            process.env.JWT_SECRET || '15$G4<q!6RIh',
            { expiresIn: '2h' }
        );

        // Returns the new user object and JWT token with a 201 status
        res.status(201).json({ user: sanitizedUser, token });

    } catch (err) {

        // Checks if the error is due to a duplicate username
        if (err.code === '23505') {

            // Returns a 409 error for conflict
            res.status(409).json({ error: 'Username or email already exists' });

        } else {

            // Logs any other errors that occur during the process
            console.error('Error creating user:', err);

            // Returns a 500 error for any other server issues
            res.status(500).json({ error: 'Internal server error' });
        };
    };
};

// Function to login a user
const loginUser = async (req, res) => {

    // Extracts the email and password from the request body
    const { email, password } = req.body;

    // Validates that both email and password are provided
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });
    
    try {

        // Queries the database for the user by email
        const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);

        // Returns 404 if user not found
        if (result.rows.length === 0) return res.status(404).json({ error: 'Invalid email or password' });

        // Retrieves the user record
        const user = result.rows[0];

        // Compares the password with bcrypt
        const match = await bcrypt.compare(password, user.password_hash);

        // If the password does not match with the stored hash, returns 401 Unauthorized
        if (!match) return res.status(401).json({ error: 'Invalid email or password' });

        // Generates a JWT token for the authenticated user
        const token = jwt.sign(
            { id: user.id, username: user.username, email: user.email },
            process.env.JWT_SECRET || '15$G4<q!6RIh',
            { expiresIn: '2h' }
        );

        // Returns the user object and JWT token on successful login
        res.status(200).json({ user: sanitizeUser(user), token });

    } catch (err) {

        // Logs any errors that occur during the login process
        console.error('Error logging in:', err);

        // Returns a 500 error for server issues
        res.status(500).json({ error: 'Internal server error' });
    };
};

// Function to get a single user by ID
const getUserById = async (req, res) => {

    // Extracts the user ID from the request parameters
    const { id } = req.params;

    // Validates that the ID is numeric
    if (isNaN(id)) {

        // Returns a 400 error for invalid input
        return res.status(400).json({ error: 'Invalid user ID' });
    };

    try {

        // Queries the users table by ID (not selecting the password_hash)
        const result = await pool.query('SELECT id, username FROM users WHERE id = $1', [id]);

        // If no user is found
        if (result.rows.length === 0) {

            // Returns a 404 error
            return res.status(404).json({ error: 'User not found' });
        }

        // Returns the user object with a 200 status
        res.status(200).json(result.rows[0]);

    } catch (error) {

        // Logs any errors that occur during the query
        console.error('Error fetching user:', error);

        // Returns a 500 error for server issues
        res.status(500).json({ error: 'Internal server error' });
    };
};

// Function to get all rooms a user is part of
const getRoomsByUser = async (req, res) => {

    // Extracts the user ID from the request parameters
    const { user_id } = req.params;

    // Validates that the user ID is numeric
    if (isNaN(user_id)) {

        // Returns a 400 error for invalid input
        return res.status(400).json({ error: 'Invalid user ID' });
    };

    // If the user provided ID is not the same as the authenticated user
    if (parseInt(user_id, 10) !== req.user.id) {

        // Returns a 403 error if the user is not authorized to view this account's rooms
        return res.status(403).json({ error: 'Forbidden. You can only view your own account\'s rooms.' });
    };

    try {

        // Queries the database to assert that the user exists
        const userResult = await pool.query('SELECT id FROM users WHERE id = $1', [user_id]);

        // If the user does not exist, return 404
        if (userResult.rows.length === 0) return res.status(404).json({ error: 'User not found' });

        // Queries the database to get all rooms where the user is a participant
        const result = await pool.query(
            `SELECT r.id,
                r.code,
                r.host_id,
                r.created_at,
                r.has_started AS "hasStarted",
                r.is_finished AS "isFinished",
                r.last_action_index AS "lastActionIndex",
                p.id AS "player_id",
                p.user_id,
                p.is_bot,
                p.bot_difficulty,
                p.joined_at
            FROM rooms r
            JOIN players p ON r.id = p.room_id
            WHERE p.user_id = $1;`,
        [user_id]
        );

        // If no rooms are found for the user, return 404
        if (result.rows.length === 0) return res.status(404).json({ error: 'No rooms found for this user' });

        // Map to hold rooms with their players
        const roomsMap = {};

        // Processes each row to build the rooms with their players
        result.rows.forEach(row => {

            // If the room is not already in the map
            if (!roomsMap[row.id]) {

                // Initializes the room entry in the map
                roomsMap[row.id] = {
                    id: row.id,
                    code: row.code,
                    hostId: row.host_id,
                    createdAt: row.created_at,
                    hasStarted: row.hasStarted,
                    isFinished: row.isFinished,
                    lastActionIndex: row.lastActionIndex,
                    players: []
                };
            };

            // Adds player info to the room's players array
            roomsMap[row.id].players.push({
                player_id: row.player_id,
                user_id: row.user_id,
                username: row.username,
                is_bot: row.is_bot,
                bot_difficulty: row.bot_difficulty,
                joined_at: row.joined_at
            });
        });

        // Converts the rooms map to an array
        const rooms = Object.values(roomsMap);

        // Returns the list of rooms with player data
        return res.status(200).json(rooms);

    } catch (err) {

        // Logs any errors that occur during the query
        console.error(err);

        // Returns a 500 error for server issues
        return res.status(500).json({ error: 'Internal server error' });
    };
};

// Function to get all pending rooms a user is part of
const getPendingRoomsByUser = async (req, res) => {

    // Extracts the user ID from the request parameters
    const { user_id } = req.params;

    // Validates that the user ID is numeric
    if (isNaN(user_id)) {

        // Returns a 400 error for invalid input
        return res.status(400).json({ error: 'Invalid user ID' });
    };

    // If the user provided ID is not the same as the authenticated user
    if (parseInt(user_id, 10) !== req.user.id) {

        // Returns a 403 error if the user is not authorized to view this account's rooms
        return res.status(403).json({ error: 'Forbidden. You can only view your own account\'s rooms.' });
    };

    try {

        // Queries the database to assert that the user exists
        const userResult = await pool.query('SELECT id FROM users WHERE id = $1', [user_id]);

        // If the user does not exist, return 404
        if (userResult.rows.length === 0) return res.status(404).json({ error: 'User not found' });

        // Queries the database to get all pending rooms where the user is a participant
        const result = await pool.query(
            `SELECT r.id,
                    r.code,
                    r.host_id AS "hostId",
                    r.created_at AS "createdAt",
                    r.has_started AS "hasStarted",
                    r.is_paused AS "isPaused",
                    r.is_finished AS "isFinished",
                    r.last_action_index AS "lastActionIndex",
                    p.id AS "player_id",
                    p.user_id,
                    u.username,
                    p.is_bot,
                    p.bot_difficulty,
                    p.joined_at
             FROM rooms r
             JOIN players p ON r.id = p.room_id
             LEFT JOIN users u ON p.user_id = u.id
             WHERE p.user_id = $1
               AND r.is_finished = false
               AND (
                     r.has_started = false
                     OR (r.has_started = true AND r.is_paused = true)
                   );`,
            [user_id]
        );

        // If no rooms are found for the user, return 404
        if (result.rows.length === 0) return res.status(404).json({ error: 'No pending rooms found for this user' });

        // Map to hold rooms with their players
        const roomsMap = {};

        // Processes each row to build the rooms with their players
        result.rows.forEach(row => {
            if (!roomsMap[row.id]) {
                roomsMap[row.id] = {
                    id: row.id,
                    code: row.code,
                    hostId: row.hostId,
                    createdAt: row.createdAt,
                    hasStarted: row.hasStarted,
                    isPaused: row.isPaused,
                    isFinished: row.isFinished,
                    lastActionIndex: row.lastActionIndex,
                    players: []
                };
            };

            // Adds player info to the room's players array
            roomsMap[row.id].players.push({
                player_id: row.player_id,
                user_id: row.user_id,
                username: row.username,
                is_bot: row.is_bot,
                bot_difficulty: row.bot_difficulty,
                joined_at: row.joined_at
            });
        });

        // Converts the rooms map to an array
        const rooms = Object.values(roomsMap);

        // Returns the list of rooms with player data
        return res.status(200).json(rooms);

    } catch (err) {

        // Logs any errors that occur during the query
        console.error(err);

        // Returns a 500 error for server issues
        return res.status(500).json({ error: 'Internal server error' });
    };
};

// Function to update a user
const updateUser = async (req, res) => {

    // Extracts the user ID from the request parameters and fields to update from the request body
    const { id } = req.params;
    const { username, email, password } = req.body;

    // If the ID is not a number
    if (isNaN(id)) {

        // Returns a 400 error for invalid input
        return res.status(400).json({ error: 'Invalid user ID' });
    };

    // If the user provided ID is not the same as the authenticated user
    if (parseInt(id, 10) !== req.user.id) {

        // Returns a 403 error if the user is not authorized to modify this account
        return res.status(403).json({ error: 'Forbidden. You can only modify your own account.' });
    };

    try {

        // Sets up the dynamic SET clause and values array
        const setClauses = [];
        const values = [];
        let idx = 1;

        // If username is provided
        if (username !== undefined) {
            
            // Sets the username
            setClauses.push(`username = $${idx++}`); values.push(username);
        };

        // If email is provided
        if (email !== undefined) {
            
            // Sets the email
            setClauses.push(`email = $${idx++}`); values.push(email);
        };

        // If password is provided
        if (password !== undefined) {

            // Hashes the new password
            const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

            // Adds the hashed password to the SET clause
            setClauses.push(`password_hash = $${idx++}`);

            // Adds the hashed password to the values array
            values.push(passwordHash);
        };

        // If no fields to update
        if (setClauses.length === 0) {

            // Returns a 400 error if no fields are provided for update
            return res.status(400).json({ error: 'No fields to update' });
        };

        // Adds the user ID to the values array for the WHERE clause
        values.push(id);

        // Constructs the final UPDATE query
        const query = `UPDATE users SET ${setClauses.join(', ')} WHERE id = $${idx} RETURNING id, username, email, created_at`;

        // Executes the query with the provided values
        const result = await pool.query(query, values);

        // If no user is found
        if (result.rows.length === 0) {

            // Returns a 404 error if the user is not found
            return res.status(404).json({ error: 'User not found' });
        };

        // Returns the updated user object with a 200 status
        res.status(200).json(result.rows[0]);

    } catch (err) {

        // If the error is due to a duplicate username
        if (err.code === '23505') {

            // Handles unique constraint violations (e.g., duplicate username/email)
            return res.status(409).json({ error: 'Username or email already exists' });
        };

        // Logs any other errors that occur during the process
        console.error('Error updating user:', err);

        // Returns a 500 error for server issues
        res.status(500).json({ error: 'Internal server error' });
    };
};

// Function to delete a user
const deleteUser = async (req, res) => {

    // Extracts the user ID from the request parameters
    const { id } = req.params;

    // If the ID is not a number
    if (isNaN(id)) {

        // Returns a 400 error for invalid input
        return res.status(400).json({ error: 'Invalid user ID' });
    };

    // If the user provided ID is not the same as the authenticated user
    if (parseInt(id, 10) !== req.user.id) {

        // Returns a 403 error if the user is not authorized to delete this account
        return res.status(403).json({ error: 'Forbidden. You can only delete your own account.' });
    };

    try {

        // Finds all rooms where the user is the host
        const roomsRes = await pool.query('SELECT id FROM rooms WHERE host_id = $1', [id]);

        // If the user is host of any rooms
        if (roomsRes.rows.length > 0) {

            // For each room where the user is host
            for (const room of roomsRes.rows) {

                // Find another player in the room to reassign as host
                const playerRes = await pool.query(
                    'SELECT user_id FROM players WHERE room_id = $1 AND user_id <> $2 LIMIT 1',
                    [room.id, id]
                );

                // If another player is found, reassign host
                if (playerRes.rows.length > 0) {

                    // Gets the new host's user ID
                    const newHostId = playerRes.rows[0].user_id;

                    // Updates the room to set the new host
                    await pool.query('UPDATE rooms SET host_id = $1 WHERE id = $2', [newHostId, room.id]);
                
                // If no other player is found
                } else {

                    // Assigns host to a default system user
                    await pool.query('UPDATE rooms SET host_id = 1 WHERE id = $1', [room.id]);
                };
            };
        };

        // Deletes the user from the database
        await pool.query('DELETE FROM users WHERE id = $1', [id]);

        // Returns a 204 No Content status on successful deletion
        res.status(204).send();

    } catch (err) {

        // Logs any other errors that occur during the process
        console.error('Error deleting user:', err);

        // Returns a 500 error for server issues
        res.status(500).json({ error: 'Internal server error' });
    };
};

// Exports the controller functions
module.exports = { createUser, loginUser, getUserById, getRoomsByUser, getPendingRoomsByUser, updateUser, deleteUser };
