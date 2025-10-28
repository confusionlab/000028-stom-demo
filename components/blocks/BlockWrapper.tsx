"use client";

import React from 'react';

interface BlockWrapperProps {
  children: React.ReactNode;
  className?: string;
  maxWidth?: 'default' | 'full' | 'none';
}

export default function BlockWrapper({ 
  children, 
  className = '', 
  maxWidth = 'default' 
}: BlockWrapperProps) {
  const getMaxWidthClass = () => {
    switch (maxWidth) {
      case 'full':
        return 'w-full';
      case 'none':
        return 'w-full';
      case 'default':
      default:
        return 'w-full max-w-4xl mx-auto';
    }
  };

  return (
    <div className={`${getMaxWidthClass()} ${className}`}>
      {children}
    </div>
  );
}
