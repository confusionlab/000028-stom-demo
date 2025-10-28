"use client";

import React, { forwardRef } from 'react';

interface BackgroundBlockProps {
  color?: string;
  image?: string;
}

const BackgroundBlock = forwardRef<HTMLDivElement, BackgroundBlockProps>(
  ({ color, image }, ref) => {
    // This block is invisible and acts as a scroll marker
    // It doesn't take up space in the flow - zero height but positioned
    return (
      <div 
        ref={ref}
        className="relative w-full h-0 pointer-events-none"
        data-background-color={color || ""}
        data-background-image={image || ""}
        aria-hidden="true"
      />
    );
  }
);

BackgroundBlock.displayName = "BackgroundBlock";

export default BackgroundBlock;

