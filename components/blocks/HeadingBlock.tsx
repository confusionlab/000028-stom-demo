"use client";

import React, { useEffect, useRef, useState } from 'react';
import BlockWrapper from './BlockWrapper';

interface HeadingBlockProps {
  topText: string;
  mainText: string;
}

export default function HeadingBlock({ topText, mainText }: HeadingBlockProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [paddingTop, setPaddingTop] = useState(0);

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
          {topText}
        </div>
        <div className="text-7xl text-gray-900 dark:text-gray-100">
          {mainText}
        </div>
      </div>
    </BlockWrapper>
  );
}
