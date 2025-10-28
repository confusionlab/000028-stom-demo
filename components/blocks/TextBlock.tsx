"use client";

import React from 'react';
import { parseMarkdown } from '../../lib/markdown';
import BlockWrapper from './BlockWrapper';
import { interpolateVariables } from '../../lib/variableInterpolation';

interface TextBlockProps {
  content?: string;
  data?: string;
  variables?: Record<string, string | string[] | Record<string, any>>;
  textColor?: 'white' | 'black';
}

export default function TextBlock({ content, data, variables, textColor = 'black' }: TextBlockProps) {
  const getDisplayContent = () => {
    if (data && variables) {
      const dataValue = variables[data];
      if (dataValue === undefined || dataValue === null) {
        return "";
      }
      
      if (typeof dataValue === 'string') {
        return dataValue;
      } else if (Array.isArray(dataValue)) {
        // Array could be an array of strings or array of KV objects
        if (dataValue.length > 0 && typeof dataValue[0] === 'object' && (dataValue[0] as any).key !== undefined) {
          // KV object array
          return (dataValue as Array<{ key: string; value?: string }>)
            .map((item) => (item.value ? `${item.key}: ${item.value}` : item.key))
            .join('\n');
        }
        // Plain string array (bullet points)
        return (dataValue as string[]).join('\n');
      } else if (typeof dataValue === 'object') {
        // Single object - stringify for now
        return JSON.stringify(dataValue, null, 2);
      }
      return String(dataValue);
    }
    return content || "";
  };

  const displayContent = getDisplayContent();
  
  // Apply variable interpolation to the content
  const interpolatedContent = React.useMemo(() => {
    return interpolateVariables(displayContent, variables);
  }, [displayContent, variables]);

  if (!interpolatedContent) {
    return null;
  }

  const textColorStyle = textColor === 'white' 
    ? { color: '#ffffff', transition: 'color 0.3s ease' } 
    : { color: '#1f2937', transition: 'color 0.3s ease' };

  return (
    <BlockWrapper>
      <div className="py-10" style={textColorStyle}>
        {parseMarkdown(interpolatedContent)}
      </div>
    </BlockWrapper>
  );
}
