/**
 * Utility function to replace ${variable} placeholders in text with actual variable values
 * @param text - The text containing ${variable} placeholders
 * @param variables - The variables object containing values to substitute
 * @returns The text with variables replaced
 */
export function interpolateVariables(
  text: string | undefined | null,
  variables?: Record<string, any>
): string {
  if (!text || !variables) return text || '';

  return text.replace(/\$\{([^}]+)\}/g, (match, rawPath) => {
    const path = String(rawPath).trim();
    if (!path) return match;

    // Support dot-path lookups like var.status or page.meta.title
    const segments = path.split('.');
    const originalLength = segments.length; // before consuming root
    const root = segments.shift() as string;
    let current: any = Object.prototype.hasOwnProperty.call(variables, root)
      ? variables[root]
      : undefined;

    for (const seg of segments) {
      if (current === undefined || current === null) break;
      current = (current as any)[seg];
    }

    let value = current;

    // If referencing a VariableStatus object directly (no dot-path), use its .value
    if (originalLength === 1 && value && typeof value === 'object' && 'value' in value && 'status' in value) {
      value = (value as any).value;
    }

    if (value === undefined || value === null || value === '') {
      // Keep the placeholder if variable not found or empty
      return match;
    }

    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return value.join(', ');
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  });
}

