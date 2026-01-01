// src/pages/Login.jsx
// Login page component

// Imports the required modules and components
import { useState } from 'react';
import { useNavigate, useLocation, Link, Navigate } from 'react-router-dom';
import { useSession } from '../hooks/useSession';
import './Login.css';

// Exports the Login component
export default function Login() {

    // Initializes the navigate and location hooks
    const navigate = useNavigate();

    // Initializes the location hook
    const location = useLocation();

    // Destructures login and isAuthenticated from useSession
    const { login, isAuthenticated } = useSession();

    // Origin route (if coming from a protected page)
    const from = location.state?.from?.pathname || '/';

    // Local state for form fields
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');

    // State for showing login errors
    const [error, setError] = useState(null);

    // If the user is already authenticated, redirects it to home
    if (isAuthenticated) return <Navigate to="/" replace />;

    // Handles login form submission
    const handleLogin = async (e) => {

        // Prevents the default form submission behavior
        e.preventDefault();

        // Calls the login function from the session hook
        const result = await login(email, password);

        // If the login was successful
        if (result.success) {

            // Clears any previous error messages
            setError(null);

            // Navigates to the original route
            navigate(from, { replace: true });

        } else {

            // Sets the error message to be displayed
            setError(result.error || 'Invalid credentials');
        };
    };

    // Renders the login page
    return (
        <main className="page login-page">
        <div className="card login-card">
            <h2>Login</h2>
            <form onSubmit={handleLogin} className="login-form">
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
            <button type="submit" className="btn login">Login</button>
            </form>

            {/* Shows the error message if it exists */}
            {error && <p className="error-message">{error}</p>}

            {/* Link to register page */}
            <p className="switch-auth">
            Don’t have an account? <Link to="/register">Register here</Link>
            </p>
        </div>
        </main>
    );
};
