// src/components/ProtectedRoute.jsx
// Component to protect routes that require authentication

// Imports the required modules and hooks
import { Navigate, useLocation } from 'react-router-dom';
import { useSession } from '../hooks/useSession';

// Exports the ProtectedRoute component
export default function ProtectedRoute({ children }) {

  // Gets authentication status from session hook
  const { isAuthenticated } = useSession();

  // Gets current location to redirect after login
  const location = useLocation();

  // If not authenticated, redirect to login page
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location }} />;

  // If authenticated, renders the child components
  return children;
};
