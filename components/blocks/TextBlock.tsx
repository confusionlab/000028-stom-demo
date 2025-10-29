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
        return null; // Return null to indicate loading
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
  const isLoading = data && (!variables || variables[data] === undefined || variables[data] === null);
  
  // Apply variable interpolation to the content
  const interpolatedContent = React.useMemo(() => {
    if (!displayContent) return "";
    return interpolateVariables(displayContent, variables);
  }, [displayContent, variables]);

  // Show loading state if waiting for AI/variable
  if (isLoading) {
    return (
      <BlockWrapper>
        <div className="py-10" style={textColor === 'white' ? { color: '#ffffff80' } : { color: '#9ca3af' }}>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-current animate-pulse"></div>
            <div className="w-2 h-2 rounded-full bg-current animate-pulse" style={{ animationDelay: '0.2s' }}></div>
            <div className="w-2 h-2 rounded-full bg-current animate-pulse" style={{ animationDelay: '0.4s' }}></div>
          </div>
        </div>
      </BlockWrapper>
    );
  }

  if (!interpolatedContent && !content) {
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
