/**
 * Safe condition evaluator for flow transitions
 * Supports simple comparisons and boolean operators without arbitrary JS execution
 */

import { interpolateVariables } from './variableInterpolation';

type ComparisonOperator = '===' | '!==' | '>' | '<' | '>=' | '<=';
type BooleanOperator = '&&' | '||';

interface ConditionNode {
  type: 'comparison' | 'boolean';
  value?: boolean;
  operator?: BooleanOperator;
  left?: ConditionNode;
  right?: ConditionNode;
  comparison?: {
    left: string;
    operator: ComparisonOperator;
    right: string;
  };
}

/**
 * Safely evaluate a condition string with variable interpolation
 * Supports: ===, !==, >, <, >=, <=, &&, ||, ! (with parentheses support)
 * 
 * Examples:
 * - "${sentiment} === 'negative'"
 * - "${count} > 5 && ${flag} === true"
 * - "!${empty} || ${value} !== ''"
 */
export function evaluateCondition(
  condition: string,
  variables: Record<string, any>
): boolean {
  if (!condition.trim()) {
    return false;
  }

  // Interpolate variables first
  const interpolated = interpolateVariables(condition, variables);
  
  // Parse and evaluate the condition
  try {
    const node = parseCondition(interpolated);
    return evaluateConditionNode(node);
  } catch (error) {
    console.error('Condition evaluation error:', error, 'for condition:', condition);
    return false;
  }
}

/**
 * Parse condition string into AST
 */
function parseCondition(condition: string): ConditionNode {
  // Remove whitespace
  condition = condition.replace(/\s+/g, ' ').trim();
  
  // Handle negation
  if (condition.startsWith('!')) {
    const inner = parseCondition(condition.substring(1).trim());
    return {
      type: 'boolean',
      operator: '&&', // We'll invert in evaluation
      left: inner,
      value: true, // Mark as negation
    };
  }

  // Handle parentheses (simple matching)
  if (condition.includes('(')) {
    const parenMatch = condition.match(/^\((.+)\)$/);
    if (parenMatch) {
      return parseCondition(parenMatch[1]);
    }
    // More complex paren handling - find matching pair
    const result = parseWithParens(condition);
    if (result) return result;
  }

  // Handle boolean operators (lower precedence than comparisons)
  const andIndex = findOutsideParens(condition, '&&');
  const orIndex = findOutsideParens(condition, '||');
  
  if (andIndex !== -1 && (orIndex === -1 || andIndex < orIndex)) {
    return {
      type: 'boolean',
      operator: '&&',
      left: parseCondition(condition.substring(0, andIndex)),
      right: parseCondition(condition.substring(andIndex + 2)),
    };
  }
  
  if (orIndex !== -1) {
    return {
      type: 'boolean',
      operator: '||',
      left: parseCondition(condition.substring(0, orIndex)),
      right: parseCondition(condition.substring(orIndex + 2)),
    };
  }

  // Parse comparison
  return parseComparison(condition);
}

/**
 * Handle parentheses in conditions
 */
function parseWithParens(condition: string): ConditionNode | null {
  let depth = 0;
  let start = -1;
  
  for (let i = 0; i < condition.length; i++) {
    if (condition[i] === '(') {
      if (depth === 0) start = i;
      depth++;
    } else if (condition[i] === ')') {
      depth--;
      if (depth === 0 && start !== -1) {
        const inner = condition.substring(start + 1, i);
        const before = condition.substring(0, start);
        const after = condition.substring(i + 1);
        
        const innerNode = parseCondition(inner);
        
        if (!before && !after) {
          return innerNode;
        }
        
        // Find operator outside parentheses
        const operator = findOperator(before, after);
        if (!operator) return null;
        
        if (operator.before) {
          return {
            type: 'boolean',
            operator: operator.op === '&&' ? '&&' : '||',
            left: parseComparison(before.replace(/[\s&|]+$/, '')),
            right: innerNode,
          };
        } else {
          return {
            type: 'boolean',
            operator: operator.op === '&&' ? '&&' : '||',
            left: innerNode,
            right: parseComparison(after.replace(/^[\s&|]+/, '')),
          };
        }
      }
    }
  }
  
  return null;
}

function findOperator(before: string, after: string): { op: string; before: boolean } | null {
  if (before.trim().endsWith('&&') || before.trim().endsWith('&')) {
    return { op: '&&', before: true };
  }
  if (before.trim().endsWith('||') || before.trim().endsWith('|')) {
    return { op: '||', before: true };
  }
  if (after.trim().startsWith('&&') || after.trim().startsWith('&')) {
    return { op: '&&', before: false };
  }
  if (after.trim().startsWith('||') || after.trim().startsWith('|')) {
    return { op: '||', before: false };
  }
  return null;
}

function findOutsideParens(condition: string, operator: string): number {
  let depth = 0;
  for (let i = 0; i < condition.length - operator.length + 1; i++) {
    if (condition[i] === '(') depth++;
    else if (condition[i] === ')') depth--;
    else if (depth === 0 && condition.substring(i, i + operator.length) === operator) {
      return i;
    }
  }
  return -1;
}

/**
 * Parse a simple comparison expression
 */
function parseComparison(condition: string): ConditionNode {
  const operators: ComparisonOperator[] = ['===', '!==', '>=', '<=', '>', '<'];
  
  for (const op of operators) {
    const index = condition.indexOf(op);
    if (index !== -1) {
      const left = condition.substring(0, index).trim();
      const right = condition.substring(index + op.length).trim();
      
      // Remove quotes from string literals
      const cleanRight = right.replace(/^['"]|['"]$/g, '');
      
      return {
        type: 'comparison',
        comparison: {
          left,
          operator: op,
          right: cleanRight,
        },
      };
    }
  }
  
  // If no operator found, treat as boolean value
  const lower = condition.toLowerCase();
  if (lower === 'true') {
    return { type: 'comparison', comparison: { left: 'true', operator: '===', right: 'true' } };
  }
  if (lower === 'false') {
    return { type: 'comparison', comparison: { left: 'false', operator: '===', right: 'false' } };
  }
  
  // Default: treat as truthy check
  return {
    type: 'comparison',
    comparison: {
      left: condition,
      operator: '!==',
      right: '',
    },
  };
}

/**
 * Evaluate condition node recursively
 */
function evaluateConditionNode(node: ConditionNode): boolean {
  if (node.type === 'comparison' && node.comparison) {
    const { left, operator, right } = node.comparison;
    
    // Try to parse as numbers first
    const leftNum = parseFloat(left);
    const rightNum = parseFloat(right);
    const areNums = !isNaN(leftNum) && !isNaN(rightNum);
    
    if (areNums) {
      switch (operator) {
        case '===': return leftNum === rightNum;
        case '!==': return leftNum !== rightNum;
        case '>': return leftNum > rightNum;
        case '<': return leftNum < rightNum;
        case '>=': return leftNum >= rightNum;
        case '<=': return leftNum <= rightNum;
      }
    }
    
    // String comparison
    const leftLower = left.toLowerCase();
    const rightLower = right.toLowerCase();
    
    // Handle boolean strings
    if (leftLower === 'true' || leftLower === 'false') {
      const leftBool = leftLower === 'true';
      const rightBool = rightLower === 'true' || right === '1' || right === 'true';
      switch (operator) {
        case '===': return leftBool === rightBool;
        case '!==': return leftBool !== rightBool;
        default: return false;
      }
    }
    
    // Regular string comparison
    switch (operator) {
      case '===': return left === right || leftLower === rightLower;
      case '!==': return left !== right && leftLower !== rightLower;
      case '>': return left > right;
      case '<': return left < right;
      case '>=': return left >= right;
      case '<=': return left <= right;
    }
  }
  
  if (node.type === 'boolean') {
    if (node.value === true) {
      // This is a negation
      return !evaluateConditionNode(node.left!);
    }
    
    const leftVal = node.left ? evaluateConditionNode(node.left) : true;
    const rightVal = node.right ? evaluateConditionNode(node.right) : true;
    
    if (node.operator === '&&') {
      return leftVal && rightVal;
    } else if (node.operator === '||') {
      return leftVal || rightVal;
    }
  }
  
  return false;
}

