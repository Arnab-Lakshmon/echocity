import React from 'react';
import './FuzzyText.css';

export default function FuzzyText({ children, className = '' }) {
  return (
    <span className={`fuzzy-text ${className}`}>
      {children}
    </span>
  );
}
