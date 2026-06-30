import React from 'react';
import './SplitTextCSS.css';

function SplitTextCSS({ text }) {
  return (
    <span aria-label={text} className="split-text-wrapper">
      {text.split('').map((char, index) => (
        <span
          key={index}
          className="split-char"
          style={{ '--char-index': index }}
          aria-hidden="true"
        >
          {char === ' ' ? '\u00A0' : char}
        </span>
      ))}
    </span>
  );
}

export default React.memo(SplitTextCSS);
