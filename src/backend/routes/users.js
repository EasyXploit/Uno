// users.js
// Defines routes related to user management.

// Requieres the needed modules
const express = require('express');

// Imports the authentication middleware
const authenticateToken = require('../middlewares/authMiddleware');

// Creates a new router instance
const router = express.Router();

// Imports the controller functions for user operations
const { createUser, loginUser, getUserById, getRoomsByUser, getPendingRoomsByUser, updateUser, deleteUser } = require('../controllers/userController');

// Defines the route for creating a new user
/**
 * @openapi
 * /api/users/register:
 *   post:
 *     summary: Create a new user
 *     tags:
 *       - Users
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - username
 *               - email
 *               - password
 *             properties:
 *               username:
 *                 type: string
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *     responses:
 *       201:
 *         description: User created
 *       400:
 *         description: Missing required fields
 *       409:
 *         description: User or email already exists
 */
router.post('/register', createUser);

// Defines the route for user login
/**
 * @openapi
 * /api/users/login:
 *   post:
 *     summary: Login a user
 *     tags:
 *       - Users
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - username
 *               - password
 *             properties:
 *               username:
 *                 type: string
 *               password:
 *                 type: string
 *     responses:
 *       200:
 *         description: Login successful
 *       400:
 *         description: Missing required fields
 *       401:
 *         description: Invalid credentials
 */
router.post('/login', loginUser);

// Defines the route for retrieving a single user by ID
/**
 * @openapi
 * /api/users/{id}:
 *   get:
 *     summary: Get a user by ID
 *     tags:
 *       - Users
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: User found
 *       400:
 *         description: Invalid ID
 *       404:
 *         description: User not found
 */
router.get('/:id', authenticateToken, getUserById);

// Defines the route to get all rooms where a user participates
/**
 * @openapi
 * /api/users/{user_id}/rooms:
 *   get:
 *     summary: Get all rooms where a user participates
 *     tags:
 *       - Users
 *     parameters:
 *       - in: path
 *         name: user_id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: List of rooms with player data
 *       404:
 *         description: No rooms found for this user
 */
router.get('/:user_id/rooms', authenticateToken, getRoomsByUser);

// Defines the route to get all paused but unfinished rooms where a user participates
/**
 * @openapi
 * /api/users/{user_id}/rooms/pending:
 *   get:
 *     summary: Get all paused but unfinished rooms where a user participates
 *     tags:
 *       - Users
 *     parameters:
 *       - in: path
 *         name: user_id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: List of paused but unfinished rooms with player data
 *       404:
 *         description: No pending rooms found for this user
 */
router.get('/:user_id/rooms/pending', authenticateToken, getPendingRoomsByUser);

// Defines the route for updating a user
/**
 * @openapi
 * /api/users/{id}:
 *   put:
 *     summary: Update a user
 *     tags:
 *       - Users
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               username: { type: string }
 *               email: { type: string }
 *               password: { type: string }
 *     responses:
 *       200:
 *         description: User updated
 *       400:
 *         description: Invalid input
 *       404:
 *         description: User not found
 *       409:
 *         description: Conflict (username/email duplicate)
 */
router.put('/:id', authenticateToken, updateUser);

// Defines the route for deleting a user
/**
 * @openapi
 * /api/users/{id}:
 *   delete:
 *     summary: Delete a user
 *     tags:
 *       - Users
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       204:
 *         description: User deleted
 *       400:
 *         description: Invalid ID
 */
router.delete('/:id', authenticateToken, deleteUser);

// Exports the router
module.exports = router;
