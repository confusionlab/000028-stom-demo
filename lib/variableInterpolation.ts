/**
 * Utility function to replace ${variable} placeholders in text with actual variable values
 * @param text - The text containing ${variable} placeholders
 * @param variables - The variables object containing values to substitute
 * @returns The text with variables replaced
 */
export function interpolateVariables(
  text: string | undefined | null,
  variables?: Record<string, string | string[] | Record<string, any>>
): string {
  if (!text || !variables) return text || '';
  
  return text.replace(/\$\{([^}]+)\}/g, (match, variableName) => {
    const value = variables[variableName];
    if (value === undefined || value === null || value === '') {
      return match; // Keep the placeholder if variable not found or empty
    }
    
    // Handle different value types
    if (typeof value === 'string') {
      return value;
    } else if (Array.isArray(value)) {
      return value.join(', ');
    } else if (typeof value === 'object') {
      return JSON.stringify(value);
    }
    
    return String(value);
  });
}

