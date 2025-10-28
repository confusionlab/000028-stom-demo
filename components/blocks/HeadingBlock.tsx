"use client";

import React, { useEffect, useRef, useState } from 'react';
import BlockWrapper from './BlockWrapper';
import { interpolateVariables } from '../../lib/variableInterpolation';

interface HeadingBlockProps {
  topText: string;
  mainText: string;
  variables?: Record<string, string | string[] | Record<string, any>>;
  textColor?: 'white' | 'black';
}

export default function HeadingBlock({ topText, mainText, variables, textColor = 'black' }: HeadingBlockProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [paddingTop, setPaddingTop] = useState(0);
  
  // Apply variable interpolation
  const interpolatedTopText = React.useMemo(() => {
    return interpolateVariables(topText, variables);
  }, [topText, variables]);
  
  const interpolatedMainText = React.useMemo(() => {
    return interpolateVariables(mainText, variables);
  }, [mainText, variables]);

  useEffect(() => {
    const calculatePadding = () => {
      if (containerRef.current) {
        const windowHeight = window.innerHeight;
        const headingHeight = containerRef.current.offsetHeight;
        // Calculate padding to center the heading in the viewport
        const calculatedPadding = Math.max(0, (windowHeight - headingHeight) / 2);
        setPaddingTop(calculatedPadding);
      }
    };

    // Calculate padding on mount
    calculatePadding();

    // Recalculate on window resize
    const handleResize = () => {
      calculatePadding();
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <BlockWrapper>
      <div 
        ref={containerRef}
        className="text-center space-y-2"
        style={{ paddingTop: `${paddingTop}px` }}
      >
        <div 
          className="text-sm uppercase tracking-wider"
          style={{ 
            color: textColor === 'white' ? 'rgba(255, 255, 255, 0.75)' : 'rgba(55, 65, 81, 0.9)',
            transition: 'color 0.3s ease'
          }}
        >
          {interpolatedTopText}
        </div>
        <div 
          className="text-7xl"
          style={{ 
            color: textColor === 'white' ? '#ffffff' : '#111827',
            transition: 'color 0.3s ease'
          }}
        >
          {interpolatedMainText}
        </div>
      </div>
    </BlockWrapper>
  );
}
