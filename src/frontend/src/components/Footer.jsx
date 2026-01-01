// src/components/Footer.jsx
// Footer component

// Imports the required modules and styles
import './Footer.css';

// Exports the footer component
export default function Footer({ hidden = false, onClose = () => {} }) {

  // Returns null if hidden by prop
  if (hidden) return null

  // Renders the footer JSX
  return (
    <div className="footer-text" role="status" aria-live="polite">
      <div className="footer-message">
        This project was developed solely for academic purposes as part of a university assignment. It is not intended for commercial use or public distribution. All trademarks, characters, names, images, patents, and other intellectual property related to Mattel® are the exclusive property of their respective owners.
      </div>
      <button type="button" className="footer-close" aria-label="Close message" onClick={onClose}>×</button>
    </div>
  )
};
