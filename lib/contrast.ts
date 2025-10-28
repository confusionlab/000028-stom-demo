/**
 * Calculate relative luminance of a color (0-1)
 * Based on WCAG 2.0 formula
 */
function getLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map(val => {
    val = val / 255;
    return val <= 0.03928 ? val / 12.92 : Math.pow((val + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

/**
 * Parse hex color to RGB
 */
function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  // Remove # if present
  hex = hex.replace('#', '');
  
  // Handle 3-digit hex
  if (hex.length === 3) {
    hex = hex.split('').map(char => char + char).join('');
  }
  
  if (hex.length !== 6) return null;
  
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  
  if (isNaN(r) || isNaN(g) || isNaN(b)) return null;
  
  return { r, g, b };
}

/**
 * Parse rgb/rgba color string to RGB
 */
function parseRgbString(color: string): { r: number; g: number; b: number } | null {
  // Handle rgb() or rgba() format
  const match = color.match(/\d+/g);
  if (!match || match.length < 3) return null;
  
  const r = parseInt(match[0], 10);
  const g = parseInt(match[1], 10);
  const b = parseInt(match[2], 10);
  
  if (isNaN(r) || isNaN(g) || isNaN(b)) return null;
  
  return { r, g, b };
}

/**
 * Get contrast ratio between two colors
 * Returns value between 1 and 21 (higher = more contrast)
 */
export function getContrastRatio(color1: string, color2: string): number {
  const parseColor = (color: string) => {
    if (color.startsWith('#')) {
      return hexToRgb(color);
    } else if (color.startsWith('rgb')) {
      return parseRgbString(color);
    }
    return null;
  };
  
  const rgb1 = parseColor(color1);
  const rgb2 = parseColor(color2);
  
  if (!rgb1 || !rgb2) return 1;
  
  const lum1 = getLuminance(rgb1.r, rgb1.g, rgb1.b);
  const lum2 = getLuminance(rgb2.r, rgb2.g, rgb2.b);
  
  const lighter = Math.max(lum1, lum2);
  const darker = Math.min(lum1, lum2);
  
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Determine if text should be white or black based on background color
 * Returns 'white' or 'black' for maximum contrast
 */
export function getContrastColor(backgroundColor: string): 'white' | 'black' {
  if (!backgroundColor) return 'black';
  
  // Handle default fallback color
  if (backgroundColor === 'rgb(250 250 250)' || backgroundColor === 'rgb(250, 250, 250)') {
    return 'black';
  }
  
  // Compare contrast with white and black
  const whiteContrast = getContrastRatio(backgroundColor, '#ffffff');
  const blackContrast = getContrastRatio(backgroundColor, '#000000');
  
  return whiteContrast > blackContrast ? 'white' : 'black';
}

