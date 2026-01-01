// src/pages/Register.jsx
// Register page component

// Imports the required modules and components
import { useState } from 'react';
import { useNavigate, useLocation, Link, Navigate } from 'react-router-dom';
import { useSession } from '../hooks/useSession';
import './Register.css';

// Exports the Register component
export default function Register() {

    // Initializes the navigate and location hooks
    const navigate = useNavigate();

    // Gets the current location
    const location = useLocation();

    // Destructures register and isAuthenticated from useSession
    const { register, isAuthenticated } = useSession();

    // Origin route (if coming from a protected page)
    const from = location.state?.from?.pathname || '/';

    // Local state for the form fields
    const [username, setUsername] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');

    // State for showing registration errors
    const [error, setError] = useState(null);

    // If the user is already authenticated, redirects it to home
    if (isAuthenticated) return <Navigate to="/" replace />;

    // Handles register form submission
    const handleRegister = async (e) => {

        // Prevents the default form submission behavior
        e.preventDefault();

        // Calls the register function from the session hook
        const result = await register(username, email, password);

        // If the registration was successful
        if (result.success) {

            // Clears any previous error messages
            setError(null);

            // Navigates to the original route
            navigate(from, { replace: true });

        } else {

            // Sets the error message to be displayed
            setError(result.error || 'Registration failed');
        };
    };

    // Renders the register page
    return (
        <main className="page register-page">
        <div className="card register-card">
            <h2>Register</h2>
            <form onSubmit={handleRegister} className="register-form">
            <label>
                Username:
                <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                />
            </label>
            <label>
                Email:
                <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                />
            </label>
            <label>
                Password:
                <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                />
            </label>
            <button type="submit" className="btn register">Register</button>
            </form>

            {/* Shows the error message if it exists */}
            {error && <p className="error-message">{error}</p>}

            {/* Link to login page */}
            <p className="switch-auth">
            Already registered? <Link to="/login">Login here</Link>
            </p>
        </div>
        </main>
    );
};
