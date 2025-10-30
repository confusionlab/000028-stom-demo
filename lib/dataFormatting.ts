/**
 * Data Formatting Utilities
 * Handles formatting data according to dataFormat specification
 */

import { DataFormat } from '../types/schemas';

export interface CardData {
  textContent: string;
  textTop?: string;
  textBottom?: string;
  bgColor?: string;
  imageUrl?: string;
}

/**
 * Format card selection data according to dataFormat
 */
export function formatCardSelection(
  selectedCards: CardData[],
  dataFormat: DataFormat = 'text'
): string | string[] | CardData[] {
  switch (dataFormat) {
    case 'text':
      // Single select: return textContent string
      // Multi-select: return newline-separated string
      return selectedCards.map(c => c.textContent).join('\n');
    
    case 'array':
      // Return array of textContent strings
      return selectedCards.map(c => c.textContent);
    
    case 'cards':
      // Return full card objects
      return selectedCards;
    
    default:
      // Fallback to text format
      return selectedCards.map(c => c.textContent).join('\n');
  }
}

/**
 * Format text input data according to dataFormat
 */
export function formatTextInput(
  input: string,
  dataFormat: DataFormat = 'text'
): string | string[] | Array<{ key: string; value?: string }> {
  switch (dataFormat) {
    case 'text':
      return input;
    
    case 'array':
      // Split by newlines, filter empty lines
      return input.split('\n').filter(line => line.trim() !== '');
    
    case 'kv':
      // Parse key-value pairs (format: "key: value" or "key")
      return input.split('\n').map(line => {
        const trimmed = line.trim();
        if (!trimmed) return null;
        
        const colonIndex = trimmed.indexOf(':');
        if (colonIndex > 0) {
          return {
            key: trimmed.slice(0, colonIndex).trim(),
            value: trimmed.slice(colonIndex + 1).trim() || undefined,
          };
        }
        return { key: trimmed };
      }).filter((kv): kv is { key: string; value?: string } => kv !== null);
    
    case 'object':
      // Try to parse as JSON, fallback to plain object
      try {
        const parsed = JSON.parse(input);
        if (typeof parsed === 'object' && parsed !== null) {
          return parsed;
        }
      } catch {
        // Not JSON, create plain object
      }
      return { content: input };
    
    case 'json':
      // Parse as JSON
      try {
        return JSON.parse(input);
      } catch {
        // Invalid JSON, return as string wrapped in object
        return { value: input };
      }
    
    default:
      return input;
  }
}

/**
 * Format AI output according to outputType
 */
export function formatAIOutput(
  output: string,
  outputType: 'text' | 'json' = 'text'
): string | unknown {
  if (outputType === 'json') {
    try {
      return JSON.parse(output);
    } catch {
      // Invalid JSON, return as string
      return output;
    }
  }
  return output;
}

