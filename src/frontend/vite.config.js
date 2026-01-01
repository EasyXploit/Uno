// src/frontend/vite.config.js
// Vite configuration file

// Imports the necessary modules
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

// Exports the Vite configuration
export default defineConfig(({ mode }) => {

  // Loads environment variables based on the current mode
  const env = loadEnv(mode, path.resolve(__dirname, '../../'), '');

  // Determines the base URL for the API, depending on the environment
  const apiUrl = env.NODE_ENV === 'production' ? `${env.SERVER_PUBLIC_URL}` : `http://localhost:${env.SERVER_PORT}`;

  // Returns the Vite configuration object
  return {
    plugins: [react()],
    server: {
      host: true,
      port: 5173
    },
    define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(apiUrl)
    }
  };
});
