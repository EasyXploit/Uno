// src/context/SessionContext.jsx
// Session context for authentication and user session management

// Imports the required modules
import { createContext, useState, useEffect } from 'react';

// Creates the SessionContext
const SessionContext = createContext(null);

export function SessionProvider({ children }) {

  // Manages user and token state
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);

  // Effect to load user session from localStorage on mount
  useEffect(() => {

    // Load the user data from localStorage
    const storedUser = localStorage.getItem('user');

    // Load the token from localStorage
    const storedToken = localStorage.getItem('jwt');

    // If both user and token are found, updates the state
    if (storedUser && storedToken) {

      // Set the user state from localStorage
      setUser(JSON.parse(storedUser));

      // Set the token state from localStorage
      setToken(storedToken);
    };

  }, []);

  // Function to handle user login
  const login = async (email, password) => {

    try {

      // Makes a POST request to the login endpoint
      const res = await fetch(`${import.meta.env.VITE_API_URL}/api/users/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });

      // Parses the JSON response
      const data = await res.json();

      // If the response is OK
      if (res.ok) {

        // Sets the user state
        setUser(data.user);

        // Sets the token state
        setToken(data.token);

        // Stores the user data in localStorage
        localStorage.setItem('user', JSON.stringify(data.user));

        // Stores the JWT token in localStorage
        localStorage.setItem('jwt', data.token);

        // Returns success with user data
        return { success: true, user: data.user };
      };

      // If the response is not OK, returns an error
      return { success: false, error: data.error };

    } catch (err) {

      // Handles any errors during the login process
      return { success: false, error: err.message };
    };
  };

  // Function to handle user registration
  const register = async (username, email, password) => {

    try {

      // Makes a POST request to the register endpoint
      const res = await fetch(`${import.meta.env.VITE_API_URL}/api/users/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, email, password })
      });

      // Parses the JSON response
      const data = await res.json();

      // If the response is OK
      if (res.ok) {

        // Sets the user state
        setUser(data.user);

        // Sets the token state
        setToken(data.token);

        // Stores the user data in localStorage
        localStorage.setItem('user', JSON.stringify(data.user));

        // Stores the JWT token in localStorage
        localStorage.setItem('jwt', data.token);

        // Returns success with user data
        return { success: true, user: data.user };
      };

      // If the response is not OK, returns an error
      return { success: false, error: data.error };

    } catch (err) {

      // Handles any errors during the registration process
      return { success: false, error: err.message };
    };
  };

  // Function to handle user logout
  const logout = () => {

    // Sets the user state to null
    setUser(null);

    // Sets the token state to null
    setToken(null);

    // Removes the user data from localStorage
    localStorage.removeItem('user');

    // Removes the JWT token from localStorage
    localStorage.removeItem('jwt');
  };

  // Determines if the user is authenticated
  const isAuthenticated = !!user;

  // Checks if the user has a specific role
  const hasRole = (role) => user?.role === role;

  // Provides the session context values to children components
  return (
    <SessionContext.Provider
      value={{ user, token, login, register, logout, isAuthenticated, hasRole }}
    >
      {children}
    </SessionContext.Provider>
  );
};

// Exports the SessionContext
export default SessionContext;
