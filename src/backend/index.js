// index.js
// Main entry point of the Express server.
// Sets up global middleware, imports route handlers, and starts the server on a custom port.

// Imports the required modules
const express = require('express');
const swaggerJsdoc = require('swagger-jsdoc');
const swaggerUi = require('swagger-ui-express');
const cors = require('cors');
const { createProxyMiddleware } = require('http-proxy-middleware');
const http = require('http');
const setupGameServer = require('./gameServer/server');

// Loads the environment variables from the .env file
require('dotenv').config({ path: '../../.env', quiet: true});

// If in development mode
if (process.env.NODE_ENV === 'development') {

  // Sets the SERVER_PUBLIC_URL as localhost for development
  process.env.SERVER_PUBLIC_URL = 'http://localhost';
};

// Initializes the Express application
const app = express();

// Configures CORS to allow requests from specific origins
const allowedOrigins = [
  'http://localhost:3500',
  'http://localhost:5173',
  process.env.SERVER_PUBLIC_URL
];

// Applies the CORS middleware with custom origin validation
app.use(cors({

  // Custom function to validate the request origin
  origin: function (origin, callback) {
    
    // If there is no origin (e.g., same-origin requests), allow it
    if (!origin) return callback(null, true);

    // If the origin is in the allowed list, allow it
    if (allowedOrigins.includes(origin)) {

      // Allows the request
      return callback(null, true);

    } else {

      // Denies the request
      return callback(new Error('Not allowed by CORS'));
    };
  },
  credentials: true
}));

// Enables parsing of JSON request bodies
app.use(express.json());

// Specifies the options for Swagger documentation
const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'UNO API Documentation',
      version: require('../../package.json').version,
      description: 'API documentation for the UNO Card Game backend',
    },
    tags: [
      { name: 'Users', description: 'Operations related to users' },
      { name: 'Rooms', description: 'Operations related to rooms' }
    ],
  },
  apis: ['./routes/*.js'],
};

// Generates the Swagger specification
const specs = swaggerJsdoc(options);

// Sets up the Swagger UI route with access restricted to localhost IPs
app.use('/api/docs', (req, res, next) => {

  // Allows access to API docs only from localhost IPs
  if (req.ip === '127.0.0.1' || req.ip === '::1') return next();

  // Denies access to API docs from non-localhost IPs
  return res.status(403).send('403 Forbidden');

}, swaggerUi.serve, swaggerUi.setup(specs));

// Imports and uses route handlers for rooms
const roomRoutes = require('./routes/rooms');
app.use('/api/rooms', roomRoutes);

// Imports and uses route handlers for users
const userRoutes = require('./routes/users');
app.use('/api/users', userRoutes);

// Stores the port number in a variable, defaulting to 3500 if not set in environment variables
const SERVER_PORT = process.env.SERVER_PORT || 3500;

// Requires the path module
const path = require('path');

// If in development mode
if (process.env.NODE_ENV === 'development') {

  // Sets up a proxy to forward requests to the Vite development server
  const viteProxy = createProxyMiddleware({
    target: `http://localhost:5173`,
    changeOrigin: true,
    ws: true,
  });

  // Applies the proxy to all routes except /api
  app.use((req, res, next) => {

    // If the request is for an API endpoint, skip the proxy
    if (req.path.startsWith('/api')) return next();

    // Forwards the request to the Vite dev server
    return viteProxy(req, res, next);
  });

} else {

  // Defines the path to the frontend build directory
  const frontendPath = path.join(__dirname, '../frontend/dist');

  // Catch-all route for handling 404 errors for undefined API routes
  app.use(/^\/api\/.*$/, (req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Serves the static files from the frontend build directory
  app.use(express.static(frontendPath));
};

// Creates an HTTP server using the currently existing Express app
const server = http.createServer(app);

// Sets up the game server (Socket.IO) over the HTTP server
const io = setupGameServer(server);

// Makes the Socket.IO instance accessible in route handlers
app.set('io', io);

// Starts the server and listens on the specified port
server.listen(SERVER_PORT, () => {

  // Logs a message indicating the server is up and running
  console.log(`\nServer is up and running!\n`);

  // Determines the game URL based on the environment
  const gameUrl = process.env.NODE_ENV === 'production' ? `${process.env.SERVER_PUBLIC_URL}` : `http://localhost:${SERVER_PORT}`;

  // Logs a message indicating the game access URL
  console.log(`Access the game at: ${gameUrl}`);

  // Logs a message indicating where the API documentation can be accessed locally
  console.log(`API docs locally available at: http://localhost:${SERVER_PORT}/api/docs\n`);
});
