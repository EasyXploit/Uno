// src/socket.js
// Shared socket client instance for the application

// Imports the required modules
import { io } from 'socket.io-client';

// Creates a socket instance to connect to the backend server
const socket = io(import.meta.env.VITE_API_URL, {
    autoConnect: false,
    transports: ['websocket']
});

// Exports the socket instance
export default socket;
