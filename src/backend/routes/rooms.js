// rooms.js
// Defines routes related to room creation and management.

// Requieres the needed modules
const express = require('express');

// Imports the authentication middleware
const authenticateToken = require('../middlewares/authMiddleware');

// Creates a new router instance
const router = express.Router();

// Imports the controller functions for room operations
const {
    createRoom,
    listPlayersInRoom,
    getRoomByCode,
    leaveRoom,
} = require('../controllers/roomController');

// Defines the route for creating a new room
/**
 * @openapi
 * /api/rooms:
 *   post:
 *     summary: Create a new room
 *     tags:
 *       - Rooms
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [host_id, playersAmount]
 *             properties:
 *               host_id:
 *                 type: integer
 *                 minimum: 1        # must be > 0
 *               playersAmount:
 *                 type: integer
 *                 minimum: 2
 *                 maximum: 5
 *               botsAmount:
 *                 type: integer
 *                 minimum: 0
 *                 maximum: 4
 *                 default: 0
 *               botsDifficulty:
 *                 type: string
 *                 enum: [easy, medium, hard]
 *                 default: easy
 *     responses:
 *       201:
 *         description: Room created
 *       400:
 *         description: Invalid input
 *       404:
 *         description: Host user not found
 */
router.post('/', authenticateToken, createRoom);

// Defines the route to get a single room by code
/**
 * @openapi
 * /api/rooms/{code}:
 *   get:
 *     summary: Get room by code
 *     tags:
 *       - Rooms
 *     parameters:
 *       - in: path
 *         name: code
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Room found
 *       404:
 *         description: Room not found
 */
router.get('/:code', authenticateToken, getRoomByCode);

// Defines the route to list all players in a specific room
/**
 * @openapi
 * /api/rooms/{code}/players:
 *   get:
 *     summary: List players in a room
 *     tags:
 *       - Rooms
 *     parameters:
 *       - in: path
 *         name: code
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: List of players
 *       404:
 *         description: Room not found
 */
router.get('/:code/players', authenticateToken, listPlayersInRoom);

// Defines the route for a player to leave a room
/**
 * @openapi
 * /api/rooms/{code}/leave:
 *   post:
 *     summary: Leave a player from a room
 *     tags:
 *       - Rooms
 *     parameters:
 *       - in: path
 *         name: code
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [user_id]
 *             properties:
 *               user_id:
 *                 type: integer
 *     responses:
 *       200:
 *         description: Room marked as finished (abandoned)
 *       404:
 *         description: Room not found
 */
router.post('/:code/leave', authenticateToken, leaveRoom);

// Exports the router
module.exports = router;
