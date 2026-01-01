// src/pages/GameRoom.jsx
// Game Room component to connect client to the UNO server and handle gameplay

// Imports the required modules and hooks
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FaUser, FaUndo, FaBan } from 'react-icons/fa';
import { useSession } from '../hooks/useSession';
import { useSocket } from '../hooks/useSocket';
import './GameRoom.css';

// GameRoom component definition
export default function GameRoom() {

  // Navigation and route params
  const navigate = useNavigate();
  const { code } = useParams();

  // Session context (user + token)
  const { user, token } = useSession();

  // Socket client
  const socket = useSocket();

  // Local state for room and gameplay
  const [room, setRoom] = useState(null);
  const [players, setPlayers] = useState([]);
  const [meDeck, setMeDeck] = useState([]);
  const [turn, setTurn] = useState({ currentPlayer: null, direction: 'clockwise', topCard: null });
  const [error, setError] = useState(null);
  const [connectedCount, setConnectedCount] = useState(0);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [pendingCard, setPendingCard] = useState(null);
  const [winner, setWinner] = useState(null);
  const [unoAnimation, setUnoAnimation] = useState(null);
  const [unoVisible, setUnoVisible] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  // Effect to setup socket listeners
  useEffect(() => {

    // Connect socket if not already connected
    if (socket && !socket.connected) socket.connect();

    // Listens for snapshots of the room
    socket.on('roomSnapshot', (snap) => {

      // Updates the room state
      setRoom(snap);

      // Updates the players list
      setPlayers(snap.players);

      // Updates the turn info
      setTurn({
        currentPlayer: snap.turn_order[snap.current_turn_index],
        direction: snap.game_direction,
        topCard: snap.topCard
      });

      // Updates the connected players count (excluding bots)
      setConnectedCount(snap.players.filter(p => !p.is_bot).length);
    });

    // Listens for the game start
    socket.on('gameStarted', (data) => {

      // Updates the room state to started
      setRoom(prev => ({ ...prev, has_started: true, is_paused: false }));

      // Updates the turn info
      setTurn({
        currentPlayer: data.turn_order[data.current_turn_index],
        direction: data.game_direction,
        topCard: data.topCard
      });
    });

    // Listens for deck assignment
    socket.on('deckAssigned', ({ deck }) => {

      // Sets the player's deck
      setMeDeck(deck);
    });

    // Listens for card drawn
    socket.on('cardDrawn', ({ user_id, card }) => {

      // If tthis user drew, add card to their deck
      if (user_id === user.id) setMeDeck(prev => [...prev, card]);
    });

    // Listens for deck size updates
    socket.on('deckSizeUpdated', ({ user_id, deckSize }) => {

      // Updates the player's deck size in the players list
      setPlayers(prev => prev.map(p => p.user_id === user_id ? { ...p, deckSize } : p));
    });

    // Listens for card played events
    socket.on('cardPlayed', ({ user_id, card }) => {


        // Update the top card on the turn
        setTurn(prev => ({ ...prev, topCard: card }));

        // If this user played
        if (user_id === user.id) {

          // Set the player's deck removing the played card
          setMeDeck(prev => {

            // Find index of the played card (considering wild cards)
            const idx = prev.findIndex(c =>
              c.value === card.value &&
              (c.color === card.color || c.color === 'black')
            );

            // If found
            if (idx >= 0) {

              // Creates a new deck array
              const newDeck = [...prev];

              // Removes the card from the deck
              newDeck.splice(idx, 1);

              // Returns the new deck
              return newDeck;
            };

            // If not found, returns the previous deck
            return prev;
          });
        };
    });

    // Listens for turn changes
    socket.on('nextTurn', ({ currentPlayer, direction, topCard }) => {

      // Updates the turn info
      setTurn({ currentPlayer, direction, topCard });
    });

    // Listens for UNO declarations
    socket.on('declareUno', ({ user_id }) => {

      // Shows the UNO animation
      setUnoAnimation(user_id);

      // Shows the UNO text
      setUnoVisible(true);

      // Starts timeout to show after 2s
      setTimeout(() => setUnoVisible(false), 2000);

      // Starts timeout to clear after 3s
      setTimeout(() => setUnoAnimation(null), 3000);
    });

    // Listens for game finished events
    socket.on('gameFinished', ({ winner }) => {

      // Sets the winner state
      setWinner(winner);
    });

    // Listens for game paused events
    socket.on('gamePaused', () => {

      // Sets the paused state
      setIsPaused(true);
    });

    // Listens for game resumed events
    socket.on('gameResumed', snapshot => {

      // Sets the snapshot state
      setRoom(snapshot);

      // Sets the players state
      setPlayers(snapshot.players);

      // Sets the turn state
      setTurn({
        currentPlayer: snapshot.turn_order[snapshot.current_turn_index],
        direction: snapshot.game_direction,
        topCard: snapshot.topCard
      });
    });

    // Listens for error events and sets error state
    socket.on('errorJoin', (data) => setError(data.error));
    socket.on('errorDrawCard', (data) => setError(data.error));
    socket.on('errorPlayCard', (data) => setError(data.error));
    socket.on('errorPassTurn', (data) => setError(data.error));
    socket.on('errorUno', (data) => setError(data.error));

    //Returns cleanup function to remove listeners on unmount
    return () => {

      // Removes all socket listeners
      socket.off();
    };
  }, [socket, user]);

  // Handler to leave the room
  const handleLeave = async () => {

    try {

      // Calls the API to leave the room
      await fetch(`${import.meta.env.VITE_API_URL}/api/rooms/${code}/leave`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ user_id: user.id })
      });

      // Emits the leaveRoom event to server
      socket.emit('leaveRoom', { code, user_id: user.id });

      // Disconnects the socket
      socket.disconnect();

    } catch (err) {

      // Logs any error during leave
      console.error('Error leaving room:', err);

    } finally {

      // Navigates back to home
      navigate('/');
    };
  };

  // Helper to render card values with icons
  const renderValue = (val, color = null) => {

    // Normalizes the value to lowercase for comparison
    const lower = val.toLowerCase();

    // Reverse icon
    if (lower === 'reverse') return <FaUndo className="value-icon" />;

    // Skip icon
    if (lower === 'skip') return <FaBan className="value-icon" />;

    // Draw2 icon
    if (lower === 'draw2') return <span className="value-icon">+2</span>;

    // Wild icon
    if (lower === 'wild') {

      // Determines the text color based on the wild color
      const textColor =
        color === 'black' ? '#fff' : (color === 'yellow' ? '#000' : '#fff');
      return (
        <span
          className="value-icon"
          style={{ fontWeight: 'bold', color: textColor }}
        >
          W
        </span>
      );
    };

    // Wild Draw4 icon
    if (lower === 'wild_draw4') {

      // Determines the text color based on the wild color
      const textColor =
        color === 'black' ? '#fff' : (color === 'yellow' ? '#000' : '#fff');
      return (
        <span
          className="value-icon"
          style={{ fontWeight: 'bold', color: textColor }}
        >
          +4
        </span>
      );
    };

    // Default: returns the value as is
    return val;
  };

  // Determines if it's this player's turn
  const isMyTurn = turn.currentPlayer === user.id;

  // Determines if the player can declare UNO
  const canDeclareUno = meDeck.length === 1 && room?.has_started && !room?.is_paused && !room?.is_finished;

  // If room not started or paused
  if (!room || !room.has_started || room.is_paused || isPaused) {


    // Calculates total human players
    const totalHumans = (room?.players_amount ?? 0) - (room?.bots_amount ?? 0);

    // Determines if the game is paused
    const paused = Boolean(room?.is_paused) || Boolean(isPaused);

    // Computes the waiting text
    const waitingText = paused
      ? "Game paused — waiting for players to return"
      : (connectedCount >= totalHumans
          ? "Starting the game"
          : `Waiting for players ${connectedCount}/${totalHumans}`);

    // Renders the waiting or paused state
    return (
      <main className="page game-room waiting">
        <header className="game-header">
          <div className="room-code">Room: <span className="code">{code}</span></div>
          <div className="player-count">
            Players: {connectedCount}/{totalHumans}
          </div>
          <button className="leave-btn" onClick={handleLeave}>Leave</button>
        </header>

        <div className="game-area">
          <div className="waiting-message">
            {waitingText}
            <div className="pulse-dots">
              <span></span><span></span><span></span>
            </div>
          </div>
        </div>

        {error && <p className="error">{error}</p>}
      </main>
    );
  };

  // If the game finished
  if (winner) {

    // Renders the finished game state
    return (
      <main className="page game-room finished">
        <header className="game-header">
          <div className="room-code">Room: <span className="code">{code}</span></div>
          <button className="leave-btn" onClick={handleLeave}>Leave</button>
        </header>
        <div className="game-area">
          <div className="winner-message">
            The winner is ... <br />
            🎉 {players.find(p => p.user_id === winner)?.username || `${winner}`} 🎉<br />
            
          </div>
        </div>
      </main>
    );
  }

  // Renders the active game
  return (
    <main className="page game-room">
      <header className="game-header">
        <div className="room-code">Room: <span className="code">{code}</span></div>
        <button className="leave-btn" onClick={handleLeave}>Leave</button>
      </header>

      {/* Main game area */}
      <div className="game-area">
        <div className="board-wrapper">

          {/* Opponents */}
          {players.filter(p => p.user_id !== user.id).map((op, i) => {
            const positions = ['op-top-left', 'op-top-right', 'op-left', 'op-right'];
            const cls = positions[i] || '';
            return (
              <div key={op.user_id} className={`opponent ${cls}`}>
                <div className={`op-name ${turn.currentPlayer === op.user_id ? "active-turn" : ""}`}>
                  <FaUser /> {op.username}
                </div>
                <div className="op-back">
                  <div className="card-back-stack">
                    {Array.from({ length: op.deckSize ?? 0 }).map((_, j) => (
                      <div
                        key={j}
                        className="card-back"
                        style={{
                          transform: `translate(${j * 15}px, 0) scale(1)`,
                          zIndex: 100 - j,
                          opacity: 1 - j * 0.02
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Discard pile */}
        <div className="board-center">
        <div className="discard-pile">
            {turn.topCard && (
            <div className={`card face ${turn.topCard.color}`}>
                <div className="value">{renderValue(turn.topCard.value)}</div>
            </div>
            )}
        </div>
        </div>

        {/* My hand */}
        <div className="player-area">
          <div className={`player-name ${isMyTurn ? "active-turn" : ""}`}>
            <FaUser /> {user.username || 'You'}
          </div>
          <div className={`player-hand ${isMyTurn ? "active-hand" : "inactive-hand"}`}>
            <div className="player-cards">
              {meDeck.map((c, i) => (
                <div
                  key={i}
                  className={`card face ${c.color}`}
                  onClick={() => {
                    if (!isMyTurn) return;
                    if (c.value === 'wild' || c.value === 'wild_draw4') {
                      setPendingCard(c);
                      setShowColorPicker(true);
                    } else {
                      socket.emit('playCard', { code, user_id: user.id, card: c });
                    }
                  }}
                >
                  <div className="value">{renderValue(c.value)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
        </div>
      </div>

      {/* Fixed draw pile */}
      <div className="fixed-draw">
        <div className="draw-pile">
          <div className="card-back draw" onClick={() => isMyTurn && socket.emit('drawCard', { code, user_id: user.id, voluntary: true })} />
        </div>
      </div>

      {/* Fixed UNO + Skip buttons */}
      <div className="fixed-uno">
        <button
          className="btn uno-btn"
          disabled={!canDeclareUno}
          onClick={() => socket.emit('declareUno', { code, user_id: user.id })}
        >
          <span className="uno-logo" />
        </button>

        <button
          className="btn skip-btn"
          disabled={!isMyTurn}
          onClick={() => socket.emit('passTurn', { code, user_id: user.id })}
        >
          Skip Turn
        </button>
      </div>

      {/* Error display */}
      {error && <p className="error">{error}</p>}

      {/* Color picker modal */}
      {showColorPicker && (
      <div className="color-picker">
        <p>Choose a color:</p>
        {['red','blue','green','yellow'].map(col => (
          <button
            key={col}
            className={`color-btn ${col}`}
            onClick={() => {
              socket.emit('playCard', { code, user_id: user.id, card: { ...pendingCard, color: col } });
              setShowColorPicker(false);
              setPendingCard(null);
            }}
          >
            {col}
          </button>
        ))}
      </div>
    )}
    {unoAnimation && (
      <div className={`uno-animation ${unoVisible ? "show" : "hide"}`}>
        <span className="uno-text">UNO!</span>
      </div>
    )}
    </main>
  );
};
