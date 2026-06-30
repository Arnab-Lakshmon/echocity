import React from 'react';
import './HoverButton.css';

export default function HoverButton({ children, onClick = undefined, className = '', ...props }) {
  return (
    <button className={`hover-button ${className}`} onClick={onClick} {...props}>
      {children}
    </button>
  );
}
