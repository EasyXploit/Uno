// authMiddleware.js
// Middleware to authenticate requests using JWT tokens.

// Requires the jsonwebtoken module
const jwt = require('jsonwebtoken');


// Middleware function to authenticate JWT tokens
function authenticateToken(req, res, next) {

    // Retrieves the Authorization header from the request
    const authHeader = req.headers['authorization'];

    // Extracts the token from the Authorization header (Bearer token format)
    const token = authHeader && authHeader.split(' ')[1];

    // If no token is provided, returns a 401 Unauthorized response
    if (!token) return res.status(401).json({ error: 'Token required' });

    // Verifies the token using the secret key
    jwt.verify(token, process.env.JWT_SECRET || '15$G4<q!6RIh', (err, user) => {

        // If the token is invalid or verification fails, returns a 403 Forbidden response
        if (err) return res.status(403).json({ error: 'Invalid token' });

        // Attaches the user information to the request object
        req.user = user;

        // Proceeds to the next middleware/route handler
        next();
    });
};

// Exports the middleware function
module.exports = authenticateToken;
