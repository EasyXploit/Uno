// src/pages/CreateRoom.jsx
// Create Room page component

// Imports the required modules and components
import { useState } from 'react';
import { FaQuestionCircle, FaUsers, FaRobot, FaCog, FaPlus } from 'react-icons/fa';
import { useNavigate } from 'react-router-dom';
import { useSession } from '../hooks/useSession';
import { useSocket } from '../hooks/useSocket';
import './CreateRoom.css';

// Exports the CreateRoom component
export default function CreateRoom() {

    // Navigation hook from react-router
    const navigate = useNavigate();

    // Stores session context (user + token)
    const { user, token } = useSession();

    // Socket client
    const socket = useSocket();

    // State variables for room settings
    const [players, setPlayers] = useState(2);
    const [bots, setBots] = useState(0);
    const [difficulty, setDifficulty] = useState('novice');
    const [error, setError] = useState(null);

    // Function to handle form submission
    const handleSubmit = async (submission) => {

        // Prevents default form submission behavior
        submission.preventDefault();

        // Resets any previous error
        setError(null);

        // Maps UI difficulties to API expected values
        const difficultyMap = {
            novice: 'easy',
            normal: 'medium',
            expert: 'hard'
        };

        // Prepares the API difficulty value
        const apiDifficulty = difficultyMap[difficulty] || 'easy';

        try {

            // Sends a request to create a new room via the API
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/rooms`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({
                    host_id: user.id,
                    playersAmount: players,
                    botsAmount: bots,
                    botsDifficulty: apiDifficulty
                })
            });

            // If the response is not ok
            if (!res.ok) {

                // Extracts the error message from the response
                const data = await res.json();

                // Throws an error with the message
                throw new Error(data.error || 'Failed to create room');
            };

            // Parses the created room data from the response
            const room = await res.json();

            // If the socket is not connected, connects it
            if (socket && !socket.connected) socket.connect();

            // Emits the joinRoom event
            socket.emit('joinRoom', { code: room.code, user_id: user.id });

            // Navigates to the GameRoom page with the created room data
            navigate(`/game-room/${room.code}`, { state: { room } });

        } catch (err) {

            // Sets the error state to display the error message
            setError(err.message);
        };
    };

    // Function to handle changes in the number of players selected
    const handlePlayersChange = (value) => {

        // Clamps the players count between 2 and 5
        const playersCount = Math.max(2, Math.min(5, Number(value)));

        // Updates players state
        setPlayers(playersCount);

        // Adjusts the bots amount if they exceed the new maximum allowed
        if (bots > Math.min(4, playersCount - 1)) setBots(Math.min(4, playersCount - 1));
    };

    // Function to handle changes in the number of bots
    const handleBotsChange = (value) => {

        // Maximum bots allowed based on current players count
        const maxBots = Math.min(4, players - 1);

        // Clamps the bots count between 0 and maxBots
        const botsCount = Math.max(0, Math.min(maxBots, Number(value)));

        // Updates the bots state
        setBots(botsCount);
    };

    // Renders the CreateRoom component
    return (
        <main className="page create-room-page">
            <div className="card create-room-card" role="region" aria-label="Create room card">
                <h2 className="create-room-title">Create Room</h2>
                <form className="settings-form" onSubmit={handleSubmit}>
                    <label className="field">
                        <div className="field-label">
                            <FaUsers className="field-icon" aria-hidden />
                            Number of players
                            <span className="help" tabIndex={0} aria-label="Number of players help">
                                <FaQuestionCircle className="help-icon" />
                                <span className="tooltip">Total players in the game (human + bots). Min 2, max 5.</span>
                            </span>
                        </div>
                        <input
                            type="number"
                            min="2"
                            max="5"
                            value={players}
                            onChange={(e) => handlePlayersChange(e.target.value)}
                            aria-label="Number of players"
                        />
                    </label>
                    <label className="field">
                        <div className="field-label">
                            <FaRobot className="field-icon" aria-hidden />
                            Number of bots
                            <span className="help" tabIndex={0} aria-label="Number of bots help">
                                <FaQuestionCircle className="help-icon" />
                                <span className="tooltip">A bot is an AI player. Bots occupy player slots, and can be added up to a maximum of 4.</span>
                            </span>
                        </div>
                        <input
                            type="number"
                            min="0"
                            max={Math.min(4, players - 1)}
                            value={bots}
                            onChange={(e) => handleBotsChange(e.target.value)}
                            aria-label="Number of bots"
                        />
                        <div className="hint">Available bot slots: {Math.min(4, players - 1)}</div>
                    </label>
                    <label className="field">
                        <div className="field-label">
                            <FaCog className="field-icon" aria-hidden />
                            Bots difficulty
                            <span className="help" tabIndex={0} aria-label="Bot difficulty help">
                                <FaQuestionCircle className="help-icon" />
                                <span className="tooltip">Choose the difficulty applied to all bots:<br /><ul> <li>Easy: Less aggressive, more predictable.</li> <li>Normal: Balanced behavior.</li> <li>Hard: More aggressive, less predictable.</li> </ul></span>
                            </span>
                        </div>
                        <select
                            className="difficulty-select"
                            aria-label="Bot difficulty"
                            value={difficulty}
                            onChange={(e) => setDifficulty(e.target.value)}
                        >
                            <option value="novice">Novato</option>
                            <option value="normal">Normal</option>
                            <option value="expert">Experto</option>
                        </select>
                    </label>
                    <div className="form-actions">
                        <button type="submit" className="btn create">
                            <FaPlus className="btn-icon" aria-hidden /> Create room
                        </button>
                    </div>
                </form>
                {error && <p className="error">{error}</p>}
            </div>
        </main>
    );
};
