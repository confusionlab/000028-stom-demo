"use client";

import React from 'react';

interface TextBlockProps {
  content: string;
}

export default function TextBlock({ content }: TextBlockProps) {
  return (
    <>
      {content.split('\n').map((line, lineIndex) => (
        <span key={lineIndex}>
          {line}
          {lineIndex < content.split('\n').length - 1 && <br />}
        </span>
      ))}
    </>
  );
}
