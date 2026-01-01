// src/pages/Home.jsx
// Home page component

// Imports the required modules and styles
import { FaPlus, FaLink, FaSignOutAlt, FaPlay } from 'react-icons/fa';
import { useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useSession } from '../hooks/useSession';
import { useSocket } from '../hooks/useSocket';
import unoLogo from '/uno_logo.svg';
import './Home.css';

// Exports the Home component
export default function Home() {

  // Navigation hook
  const navigate = useNavigate();

  // Session hook
  const { user, token } = useSession();

  // Socket client
  const socket = useSocket();

  // Local state for pending games
  const [pendingGames, setPendingGames] = useState([]);

  // Handler for rejoining a game
  const handleRejoin = async (code) => {

    // If no token or user ID are present, do nothing
    if (!token || !user?.id) return;

    try {

      /// Fetches room details from the API
      const res = await fetch(`${import.meta.env.VITE_API_URL}/api/rooms/${code}`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      // If the response is not ok, throws an error
      if (!res.ok) throw new Error('Room not found');

      // Parses the room data
      const room = await res.json();

      // Checks if the room is finished, and throws an error if so
      if (room.is_finished) throw new Error('Room already finished');

      // If the socket is not connected, connects it
      if (!socket.connected) socket.connect();

     // Emits the joinRoom event to the server
     socket.emit('joinRoom', { code, user_id: user.id });

      // Navigates to the GameRoom page with the room data
      navigate(`/game-room/${code}`, { state: { room } });

    } catch (err) {

      // Logs any errors that occur during the process
      console.error('Error rejoining room:', err);
    };
  };

  // Fetches pending games when user or token changes
  useEffect(() => {

    // If no token or user ID, do nothing
    if (!token || !user?.id) return;

    // Fetches the pending rooms from the API, and updates the state
    fetch(`${import.meta.env.VITE_API_URL}/api/users/${user.id}/rooms/pending`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => res.ok ? res.json() : Promise.reject(res))
      .then(data => setPendingGames(data))
      .catch(err => console.error('Error fetching pending rooms:', err));
  }, [token, user]);

  // Effect to clear pending games on logout
  useEffect(() => {

    // Clears the pending games list on logout
    if (!user || !token) setPendingGames([]);

  }, [user, token]);

  // Handler for abandoning a game
  const handleAbandon = (code) => {

    // If no token or user ID, do nothing
    if (!token || !user?.id) return;

    // Sends a request to leave the room
    fetch(`${import.meta.env.VITE_API_URL}/api/rooms/${code}/leave`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ user_id: user.id })
    })
      .then(res => {

        // If successful
        if (res.ok) {

          // Removes the game from the pending games list
          setPendingGames(prev => prev.filter(game => game.code !== code));

        // Else, if not successful
        } else {

          // Logs an error if leaving the room fails
          console.error('Failed to leave room');
        }
      })
      .catch(err => console.error('Error leaving room:', err));
  };

  // Renders the home page
  return (
    <main className="page home">
      <section className="hero">
        <div className="hero-content">
          <a href="https://corporate.mattel.com/brand-portfolio/uno" target="_blank" rel="noreferrer">
            <img src={unoLogo} className="logo" alt="UNO logo" />
          </a>
          <h1>UNO: The Card Game</h1>
          <div className="button-group">
            <button className="btn create" onClick={() => navigate('/create-room')}>
              <FaPlus className="icon" /> Create Room
            </button>
            <button className="btn join" onClick={() => navigate('/join-room')}>
              <FaLink className="icon" /> Join Room
            </button>
          </div>
          <a href="https://service.mattel.com/instruction_sheets/42001pr.pdf" className="home-guide">
            How to play UNO
          </a>
        </div>
      </section>

      {pendingGames.length > 0 && (
        <section className="pending-section">
          <h2>Pending Games</h2>
          <ul className="pending-list">
            {pendingGames.map(game => (
              <li key={game.code} className="pending-item">
                <span>{game.code}</span>
                <div className="pending-actions">
                  <button className="btn rejoin" onClick={() => handleRejoin(game.code)}>
                    <FaPlay className="icon" />
                  </button>
                  <button className="btn abandon" onClick={() => handleAbandon(game.code)}>
                    <FaSignOutAlt className="icon" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
};
