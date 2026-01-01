// src/hooks/useSession.js
// Custom hook to access session context

// Imports the required modules
import { useContext } from 'react';
import SessionContext from '../context/SessionContext';

// Exports the useSession hook
export function useSession() {

    // Returns the session context value
    return useContext(SessionContext);
};
