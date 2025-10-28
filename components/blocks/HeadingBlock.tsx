"use client";

import React, { useEffect, useRef, useState } from 'react';
import BlockWrapper from './BlockWrapper';
import { interpolateVariables } from '../../lib/variableInterpolation';

interface HeadingBlockProps {
  topText: string;
  mainText: string;
  variables?: Record<string, string | string[] | Record<string, any>>;
}

export default function HeadingBlock({ topText, mainText, variables }: HeadingBlockProps) {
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
        <div className="text-sm text-gray-700 dark:text-gray-400 uppercase tracking-wider">
          {interpolatedTopText}
        </div>
        <div className="text-7xl text-gray-900 dark:text-gray-100">
          {interpolatedMainText}
        </div>
      </div>
    </BlockWrapper>
  );
}
