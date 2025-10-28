"use client";

import React from 'react';
import { parseMarkdown } from '../../lib/markdown';

interface TextBlockProps {
  content?: string;
  data?: string;
  variables?: Record<string, string | string[] | Record<string, any>>;
}

export default function TextBlock({ content, data, variables }: TextBlockProps) {
  const getDisplayContent = () => {
    if (data && variables) {
      const dataValue = variables[data];
      if (dataValue === undefined || dataValue === null) {
        return "";
      }
      
      if (typeof dataValue === 'string') {
        return dataValue;
      } else if (Array.isArray(dataValue)) {
        return dataValue.join('\n');
      } else if (typeof dataValue === 'object') {
        return JSON.stringify(dataValue, null, 2);
      }
      return String(dataValue);
    }
    return content || "";
  };

  const displayContent = getDisplayContent();

  if (!displayContent) {
    return null;
  }

  return (
    <div className="py-10">
      {parseMarkdown(displayContent)}
    </div>
  );
}
