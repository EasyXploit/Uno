// src/components/Navbar.jsx
// Navigation bar component

// Imports the required modules and components
import { useNavigate } from 'react-router-dom';
import { useSession } from '../hooks/useSession';
import { FaUser } from 'react-icons/fa';
import unoLogo from '/uno_logo.svg';
import './Navbar.css';

// Exports the navbar component
export default function Navbar() {

  // Obtains the session context
  const { user, logout } = useSession();

  // Navigation hook from react-router
  const navigate = useNavigate();

  // Renders the navbar component
  return (
    <header className="navbar">
      <div className="navbar-left">
        <img
          src={unoLogo}
          className="logo-small"
          alt="UNO logo"
          onClick={() => navigate('/')}
          style={{ cursor: 'pointer' }}
        />
        <span
          className="navbar-title"
          onClick={() => navigate('/')}
          style={{ cursor: 'pointer' }}
        >
          UNO: The Card Game
        </span>
      </div>
      <div className="navbar-right">
        <nav className="desktop-actions" aria-label="main actions">
          {user ? (
            <div className="navbar-user-info">
              <FaUser className="icon" /> {user.username}
              <button className="btn" onClick={logout} style={{ marginLeft: '0.5rem' }}>
                Logout
              </button>
            </div>
          ) : (
            <>
              <button className="btn login" onClick={() => navigate('/login')}>Login</button>
              <button className="btn register" onClick={() => navigate('/register')}>Register</button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
};
