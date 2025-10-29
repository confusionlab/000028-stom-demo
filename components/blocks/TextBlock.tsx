"use client";

import React from 'react';
import { parseMarkdown } from '../../lib/markdown';
import BlockWrapper from './BlockWrapper';
import { interpolateVariables } from '../../lib/variableInterpolation';
import { VariableStatus } from '../../lib/asyncAIService';

// Type for values that can be stored in variables (supports nested structures)
// Using json-serializable types with eslint-disable to allow for flexible nested structures
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type VariableValue = string | number | boolean | null | undefined | any[] | Record<string, any> | any;

interface TextBlockProps {
  content?: string;
  data?: string;
  variables?: Record<string, VariableStatus>;
  textColor?: 'white' | 'black';
}

export default function TextBlock({ content, data, variables, textColor = 'black' }: TextBlockProps) {
  const toTitleCase = (key: string) => {
    const withSpaces = key
      .replace(/_/g, ' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/\s+/g, ' ')
      .trim();
    return withSpaces
      .split(' ')
      .filter(Boolean)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };

  const formatValue = (value: VariableValue, indent: string = ''): string => {
    if (value === null || value === undefined) {
      return '';
    }

    if (typeof value === 'string') {
      const trimmed = value.trim();
      const looksLikeJson =
        (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
        (trimmed.startsWith('[') && trimmed.endsWith(']'));

      if (looksLikeJson) {
        try {
          const parsed = JSON.parse(trimmed);
          if (typeof parsed === 'object' && parsed !== null) {
            return formatValue(parsed, indent);
          }
          return String(parsed);
        } catch {
          // Fall through to return the original string if parsing fails
        }
      }

      return value;
    }

    if (Array.isArray(value)) {
      // Preserve legacy rendering for key/value arrays
      if (
        value.length > 0 &&
        typeof value[0] === 'object' &&
        value[0] !== null &&
        'key' in (value[0] as Record<string, unknown>)
      ) {
        return (value as Array<{ key: string; value?: string }>)
          .map(item => (item.value ? `${item.key}: ${item.value}` : item.key))
          .join('\n');
      }

      return formatArray(value, indent);
    }

    if (typeof value === 'object') {
      return formatObject(value as Record<string, VariableValue>, indent);
    }

    return String(value);
  };

  function formatArray(items: VariableValue[], indent: string = ''): string {
    const lines: string[] = [];

    items.forEach(item => {
      const formattedItem = formatValue(item, indent + '  ');
      if (!formattedItem) return;

      const itemLines = formattedItem.split('\n');
      lines.push(`${indent}• ${itemLines[0]}`);
      for (let i = 1; i < itemLines.length; i += 1) {
        if (itemLines[i].trim()) {
          lines.push(`${indent}  ${itemLines[i]}`);
        }
      }
    });

    return lines.join('\n');
  }

  function formatObject(obj: Record<string, VariableValue>, indent: string = ''): string {
    const lines: string[] = [];

    Object.entries(obj).forEach(([key, value]) => {
      const formattedKey = toTitleCase(key);
      const formattedValue = formatValue(value, indent + '  ');

      if (!formattedValue) {
        lines.push(`${indent}**${formattedKey}:**`);
        return;
      }

      const valueLines = formattedValue.split('\n');

      if (valueLines.length === 1) {
        lines.push(`${indent}**${formattedKey}:** ${valueLines[0]}`);
      } else {
        lines.push(`${indent}**${formattedKey}:**`);
        valueLines.forEach(line => {
          lines.push(`${indent}  ${line}`);
        });
      }
    });

    return lines.join('\n');
  }

  const getDisplayContent = () => {
    if (data && variables) {
      const variableStatus = variables[data];
      if (!variableStatus) {
        return null; // Return null to indicate loading
      }

      // Handle different variable statuses
      if (variableStatus.status === 'pending') {
        return null; // Show loading state
      }

      if (variableStatus.status === 'error') {
        return `Error: ${variableStatus.value}`;
      }

      if (variableStatus.status !== 'ready') {
        return null; // Unknown status, show loading
      }

      const dataValue = variableStatus.value;

      // If the value is already an object, format it directly
      // If it's a string, check if it contains JSON (possibly wrapped in markdown code fences)
      let valueToFormat = dataValue;
      if (typeof dataValue === 'string') {
        let cleaned = dataValue.trim();
        
        // Strip markdown code fences (```json ... ``` or ``` ... ```)
        cleaned = cleaned.replace(/^```[\w]*\n?/gm, '');
        cleaned = cleaned.replace(/\n?```$/gm, '');
        cleaned = cleaned.trim();
        
        // Try to parse as JSON if it starts with { or [
        if (cleaned.startsWith('{') || cleaned.startsWith('[')) {
          try {
            valueToFormat = JSON.parse(cleaned);
          } catch (e) {
            // If parsing fails, use the cleaned string
            valueToFormat = cleaned;
          }
        } else {
          valueToFormat = cleaned;
        }
      }

      const formatted = formatValue(valueToFormat);
      return formatted;
    }
    return content || "";
  };

  const displayContent = getDisplayContent();
  const isLoading = data && (!variables || !variables[data] || variables[data].status === 'pending');
  
  // Clean up markdown code fences (```json ... ```) that AI might return
  const cleanContent = React.useMemo(() => {
    if (!displayContent || typeof displayContent !== 'string') return displayContent;
    
    // Strip markdown code fences
    let cleaned = displayContent.trim();
    
    // Remove opening code fence (```json, ```js, ```, etc.)
    cleaned = cleaned.replace(/^```[\w]*\n?/gm, '');
    
    // Remove closing code fence
    cleaned = cleaned.replace(/\n?```$/gm, '');
    
    // Clean up any extra whitespace
    cleaned = cleaned.trim();
    
    return cleaned;
  }, [displayContent]);
  
  // Apply variable interpolation to the content
  const interpolatedContent = React.useMemo(() => {
    if (!cleanContent) return "";
    // Convert VariableStatus to legacy format for interpolation
    const legacyVariables = variables ? Object.fromEntries(
      Object.entries(variables).map(([key, status]) => [key, status.value])
    ) : undefined;
    return interpolateVariables(cleanContent, legacyVariables);
  }, [cleanContent, variables]);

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
