"use client";

import React from 'react';

interface HeadingBlockProps {
  topText: string;
  mainText: string;
}

export default function HeadingBlock({ topText, mainText }: HeadingBlockProps) {
  return (
    <div className="text-center space-y-2">
      <div className="text-sm text-gray-700 dark:text-gray-400 uppercase tracking-wider">
        {topText}
      </div>
      <div className="text-7xl text-gray-900 dark:text-gray-100">
        {mainText}
      </div>
    </div>
  );
}
