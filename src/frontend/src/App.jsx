// src/App.jsx
// Main application component

// Imports the required modules and components
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { useState, useEffect  } from 'react';
import { SessionProvider } from './context/SessionContext';
import ProtectedRoute from './components/ProtectedRoute';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import Home from './pages/Home';
import CreateRoom from './pages/CreateRoom';
import GameRoom from './pages/GameRoom';
import Login from './pages/Login';
import Register from './pages/Register';
import JoinRoom from './pages/JoinRoom';
import './App.css';

// Exports the main App component
export default function App() {

  // State to manage footer visibility
  const [footerHidden, setFooterHidden] = useState(() => {

    // Check localStorage for footer visibility state
    return localStorage.getItem('footerHidden') === 'true';
  });

  // Handler to hide the footer when close button is clicked
  const handleFooterClose = () => {

    // Updates the state to hide the footer
    setFooterHidden(true);

    // Persist the footer hidden state in localStorage
    localStorage.setItem('footerHidden', 'true');
  };

  // Minimum dimensions for the application
  const MIN_WIDTH = 1600;
  const MIN_HEIGHT = 800;

  // State to track if the screen size is too small
  const [isTooSmall, setIsTooSmall] = useState(false);

  // Effect to monitor window size changes
  useEffect(() => {

    // Function to check the current window size
    const checkSize = () => {

      // Updates the state based on current window dimensions
      setIsTooSmall(window.innerWidth < MIN_WIDTH || window.innerHeight < MIN_HEIGHT);
    };

    // Initial size check
    checkSize();

    // Add event listener to check size on window resize
    window.addEventListener('resize', checkSize);

    // Cleanup event listener on component unmount
    return () => window.removeEventListener('resize', checkSize);
  }, []);

  // If the screen is too small
  if (isTooSmall) {

    // Renders a message indicating the device is not supported
    return (
      <div style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        height: '100vh',
        backgroundColor: '#0b0b0b',
        color: '#fff',
        textAlign: 'center',
        padding: '2rem'
      }}>
        <div>
          <h1>⚠️</h1>
          <h1>Device not supported</h1>
          <p>
            This application is not adapted for mobile devices or small screens.<br />
            Please use a desktop or a larger display (min {MIN_WIDTH}×{MIN_HEIGHT}).
          </p>
        </div>
      </div>
    );
  };

  // Renders the main application JSX
  return (
    <SessionProvider>
      <Router>
        <Navbar />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/create-room" element={<ProtectedRoute><CreateRoom /></ProtectedRoute>} />
          <Route path="/game-room/:code" element={<ProtectedRoute><GameRoom /></ProtectedRoute>} />
          <Route path="/join-room" element={<ProtectedRoute><JoinRoom /></ProtectedRoute>} />
        </Routes>
        <Footer hidden={footerHidden} onClose={handleFooterClose} />
      </Router>
    </SessionProvider>
  );
};
