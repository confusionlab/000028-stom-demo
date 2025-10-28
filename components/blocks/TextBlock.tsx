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
        // Handle array data (bullet points as array)
        return dataValue.join('\n');
      } else if (typeof dataValue === 'object') {
        // Handle KV object data
        if (Array.isArray(dataValue) || dataValue.key !== undefined) {
          // This is a KV object array
          return dataValue.map((item: any) => {
            if (typeof item === 'object' && item.key !== undefined) {
              return item.value ? `${item.key}: ${item.value}` : item.key;
            }
            return String(item);
          }).join('\n');
        } else {
          // Regular object, stringify it
          return JSON.stringify(dataValue, null, 2);
        }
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
