/**
 * Variable Interpolation V2
 * Supports both legacy ${variable} syntax and new data.<name>.* syntax
 * Uses flowHistory for data access with scoping
 */

import { FlowHistoryEntry } from '../types/schemas';
import { resolveDataAccess, DataAccessContext, extractActiveLoopContexts } from './dataAccess';

/**
 * Interpolate variables in text using both legacy and new syntax
 * Legacy: ${variable} - reads from variables object
 * New: {{data.<name>.*}} - reads from flowHistory with scoping
 */
export function interpolateVariablesV2(
  text: string | undefined | null,
  options: {
    variables?: Record<string, any>;
    flowHistory?: FlowHistoryEntry[];
    context?: DataAccessContext;
    currentBlockKey?: string;
  } = {}
): string {
  if (!text) return text || '';

  const { variables = {}, flowHistory = [], context, currentBlockKey } = options;

  // Build context if not provided
  let dataContext: DataAccessContext = context || {};
  if (!dataContext.activeLoopContexts && flowHistory.length > 0) {
    dataContext.activeLoopContexts = extractActiveLoopContexts(flowHistory);
  }
  if (currentBlockKey && !dataContext.currentBlockKey) {
    dataContext.currentBlockKey = currentBlockKey;
  }

  // First, handle new syntax: {{data.<name>.*}}
  let result = text.replace(/\{\{([^}]+)\}\}/g, (match, expression) => {
    const trimmed = expression.trim();
    
    // Try data access pattern
    const dataValue = resolveDataAccess(trimmed, flowHistory, dataContext);
    if (dataValue !== undefined) {
      return valueToString(dataValue);
    }
    
    // Fallback: return placeholder if not found
    return match;
  });

  // Then, handle legacy syntax: ${variable}
  result = result.replace(/\$\{([^}]+)\}/g, (match, rawPath) => {
    const path = String(rawPath).trim();
    if (!path) return match;

    // Check if it's a data access pattern (should have been handled above)
    if (path.startsWith('data.') || path.startsWith('block.')) {
      // Try data access again (in case it wasn't wrapped in {{}})
      const dataValue = resolveDataAccess(path, flowHistory, dataContext);
      if (dataValue !== undefined) {
        return valueToString(dataValue);
      }
    }

    // Legacy variable lookup
    const segments = path.split('.');
    const originalLength = segments.length;
    const root = segments.shift() as string;
    let current: any = Object.prototype.hasOwnProperty.call(variables, root)
      ? variables[root]
      : undefined;

    for (const seg of segments) {
      if (current === undefined || current === null) break;
      current = (current as any)[seg];
    }

    let value = current;

    // If referencing a VariableStatus object directly, use its .value
    if (originalLength === 1 && value && typeof value === 'object' && 'value' in value && 'status' in value) {
      value = (value as any).value;
    }

    if (value === undefined || value === null || value === '') {
      return match;
    }

    return valueToString(value);
  });

  return result;
}

/**
 * Convert value to string for interpolation
 */
function valueToString(value: unknown): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.join(', ');
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }
  return String(value);
}

/**
 * Backward compatibility: Keep original function for legacy code
 */
export function interpolateVariables(
  text: string | undefined | null,
  variables?: Record<string, any>
): string {
  return interpolateVariablesV2(text, { variables });
}

