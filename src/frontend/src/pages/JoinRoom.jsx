// src/pages/JoinRoom.jsx
// Join Room page component

// Imports the required modules and styles
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSession } from '../hooks/useSession';
import { useSocket } from '../hooks/useSocket';
import './JoinRoom.css';

// Exports the JoinRoom component
export default function JoinRoom() {

  // State variables for room code and error message
  const [roomCode, setRoomCode] = useState('');
  const [error, setError] = useState(null);

  // Navigation hook from react-router
  const navigate = useNavigate();

  // Stores session context (user + token)
  const { user, token } = useSession();

  // Socket client
  const socket = useSocket();

  // Function to handle form submission
  const handleSubmit = async (e) => {

    // Prevents default form submission behavior
    e.preventDefault();

    // Resets any previous error
    setError(null);

    try {

      // Fetches room details from the API
      const res = await fetch(`${import.meta.env.VITE_API_URL}/api/rooms/${roomCode}`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      // If the response is not ok, throws an error
      if (!res.ok) throw new Error('Room not found');

      // Parses the room data from the response
      const room = await res.json();

      // If the room is finished, throws an error
      if (room.is_finished) throw new Error('Room already finished');

      // If the socket is not connected, connects it
      if (socket && !socket.connected) socket.connect();

      // Emits the joinRoom event
      socket.emit('joinRoom', { code: roomCode, user_id: user.id });

      // Navigates to the GameRoom page with the room data
      navigate(`/game-room/${roomCode}`, { state: { room } });

    } catch (err) {

      // Sets the error state to display the error message
      setError(err.message);
    };
  };

  // Effect to handle socket events
  useEffect(() => {

    // If no socket, do nothing
    if (!socket) return;

    // Handles errors sent by the server
    socket.on('errorJoin', (data) => {

      // Sets the error state with the received message
      setError(data.error);
    });

    // Handles successful player join
    socket.on('playerJoined', (data) => {

      // Logs the joined player data
      console.log('Player joined:', data);
    });

    // Cleans up the socket event listeners on unmount
    return () => {
      socket.off('errorJoin');
      socket.off('playerJoined');
    };
  }, [socket]);

  // Renders the join room page
  return (
    <main className="page join-room-page">
      <div className="card join-room-card">
        <h2>Join Room</h2>
        <form onSubmit={handleSubmit} className="join-room-form">
          <label>
            Room Code:
            <input
              type="text"
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value)}
              placeholder="Enter room code"
              required
            />
          </label>
          <button type="submit" className="btn join">Join</button>
        </form>
        {error && <p className="error">{error}</p>}
      </div>
    </main>
  );
};
