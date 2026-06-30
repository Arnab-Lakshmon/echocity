import React from 'react';
import './SkeletonLoader.css';

export default function SkeletonLoader({ width = '100%', height = '20px', className = '' }) {
  return (
    <div
      className={`skeleton-loader ${className}`}
      style={{ width, height }}
      aria-hidden="true"
    />
  );
}
