/**
 * Flow Validator
 * Validates variable dependencies across flow paths
 * Ensures variables are written before they are read
 */

import { SessionData, Block, FlowNode } from '../types/schemas';

export interface ValidationError {
  type: 'missing_variable' | 'circular_dependency' | 'unreachable_code';
  message: string;
  block?: Block;
  nodeId?: string;
  variableName?: string;
}

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: ValidationError[];
}

/**
 * Variable dependency information
 */
interface VariableDependency {
  name: string;
  writtenIn: Array<{ nodeId: string; blockIndex: number; block: Block }>;
  readIn: Array<{ nodeId: string; blockIndex: number; block: Block }>;
}

/**
 * Flow path information
 */
interface FlowPath {
  nodes: string[];
  blocks: Array<{ nodeId: string; blockIndex: number; block: Block }>;
}

/**
 * Validate variable dependencies in a session
 */
export function validateVariableDependencies(sessionData: SessionData): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationError[] = [];

  // Build dependency graph
  const dependencies = buildDependencyGraph(sessionData);
  
  // Find all possible execution paths
  const paths = findAllExecutionPaths(sessionData);
  
  // Validate each variable
  for (const [variableName, dependency] of Object.entries(dependencies)) {
    validateVariable(variableName, dependency, paths, errors, warnings);
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Build dependency graph from session data
 */
function buildDependencyGraph(sessionData: SessionData): Record<string, VariableDependency> {
  const dependencies: Record<string, VariableDependency> = {};

  // Initialize dependencies for all variables found
  const allVariables = new Set<string>();
  
  // Scan all blocks to find variable references
  Object.entries(sessionData.nodes).forEach(([nodeId, node]) => {
    node.blocks.forEach((block, blockIndex) => {
      // Find variables written to
      const writtenVars = getVariablesWritten(block);
      writtenVars.forEach(varName => allVariables.add(varName));
      
      // Find variables read from
      const readVars = getVariablesRead(block);
      readVars.forEach(varName => allVariables.add(varName));
    });
  });

  // Initialize dependency objects
  allVariables.forEach(varName => {
    dependencies[varName] = {
      name: varName,
      writtenIn: [],
      readIn: [],
    };
  });

  // Populate dependency information
  Object.entries(sessionData.nodes).forEach(([nodeId, node]) => {
    node.blocks.forEach((block, blockIndex) => {
      // Track where variables are written
      const writtenVars = getVariablesWritten(block);
      writtenVars.forEach(varName => {
        dependencies[varName].writtenIn.push({ nodeId, blockIndex, block });
      });
      
      // Track where variables are read
      const readVars = getVariablesRead(block);
      readVars.forEach(varName => {
        dependencies[varName].readIn.push({ nodeId, blockIndex, block });
      });
    });
  });

  return dependencies;
}

/**
 * Get variables written by a block (using data-id field)
 */
function getVariablesWritten(block: Block): string[] {
  const written: string[] = [];
  const dataId = (block as any)['data-id'];
  
  // Blocks that write data-id
  if (dataId && (block.type === 'text-input' || block.type === 'select-card-stack' || block.type === 'ai-process' || block.type === 'ai-branch')) {
    written.push(dataId);
      }
  
  // Legacy support: check for old dataWrite field
  const legacyDataWrite = (block as any).dataWrite;
  if (legacyDataWrite && !dataId) {
    written.push(legacyDataWrite);
  }
  
  return written;
}

/**
 * Get variables read by a block (using data-id-read field)
 */
function getVariablesRead(block: Block): string[] {
  const read: string[] = [];
  const dataIdRead = (block as any)['data-id-read'];
  
  // Blocks that read data-id-read
  if (dataIdRead && (block.type === 'ai-process' || block.type === 'ai-branch' || block.type === 'card-stack' || block.type === 'select-card-stack')) {
    read.push(dataIdRead);
      }
  
  // Legacy support: check for old dataRead field
  const legacyDataRead = (block as any).dataRead;
  if (legacyDataRead && !dataIdRead) {
    read.push(legacyDataRead);
  }
  
  // Also check for variable interpolation in prompts/content (${data-id} syntax)
  if (block.prompt) {
    const interpolatedVars = extractInterpolatedVariables(block.prompt);
    read.push(...interpolatedVars);
  }
  
  if (block.content) {
    const interpolatedVars = extractInterpolatedVariables(block.content);
    read.push(...interpolatedVars);
  }
  
  return read;
}

/**
 * Extract variable names from interpolated strings (${variableName})
 */
function extractInterpolatedVariables(text: string): string[] {
  const matches = text.match(/\$\{([^}]+)\}/g);
  if (!matches) return [];
  
  return matches.map(match => match.slice(2, -1)); // Remove ${ and }
}

/**
 * Find all possible execution paths through the flow
 */
function findAllExecutionPaths(sessionData: SessionData): FlowPath[] {
  const paths: FlowPath[] = [];
  const visited = new Set<string>();
  
  function traversePath(currentNode: string, currentPath: string[]): void {
    if (visited.has(currentNode)) {
      // Circular reference - stop here
      return;
    }
    
    visited.add(currentNode);
    const newPath = [...currentPath, currentNode];
    
    const node = sessionData.nodes[currentNode];
    if (!node) {
      // Invalid node reference
      return;
    }
    
    // Add blocks for this node
    const blocks: Array<{ nodeId: string; blockIndex: number; block: Block }> = [];
    node.blocks.forEach((block, blockIndex) => {
      blocks.push({ nodeId: currentNode, blockIndex, block });
    });
    
    // Check if this is an end node
    if (node.next.type === 'end') {
      paths.push({
        nodes: newPath,
        blocks: blocks,
      });
      visited.delete(currentNode);
      return;
    }
    
    // Continue to next node(s)
    if (node.next.type === 'jump') {
      traversePath(node.next.target, newPath);
    } else if (node.next.type === 'conditional') {
      // Add all possible conditional paths
      node.next.conditions.forEach(condition => {
        traversePath(condition.target, newPath);
      });
      if (node.next.default) {
        traversePath(node.next.default, newPath);
      }
    }
    
    visited.delete(currentNode);
  }
  
  traversePath(sessionData.startNode, []);
  return paths;
}

/**
 * Validate a single variable's dependencies
 */
function validateVariable(
  variableName: string,
  dependency: VariableDependency,
  paths: FlowPath[],
  errors: ValidationError[],
  warnings: ValidationError[]
): void {
  // Check if variable is read but never written
  if (dependency.readIn.length > 0 && dependency.writtenIn.length === 0) {
    dependency.readIn.forEach(readLocation => {
      errors.push({
        type: 'missing_variable',
        message: `Variable "${variableName}" is read but never written`,
        block: readLocation.block,
        nodeId: readLocation.nodeId,
        variableName,
      });
    });
    return;
  }
  
  // Check if variable is written but never read
  if (dependency.writtenIn.length > 0 && dependency.readIn.length === 0) {
    dependency.writtenIn.forEach(writeLocation => {
      warnings.push({
        type: 'missing_variable',
        message: `Variable "${variableName}" is written but never read`,
        block: writeLocation.block,
        nodeId: writeLocation.nodeId,
        variableName,
      });
    });
  }
  
  // Check if variable is read before written in any execution path
  for (const path of paths) {
    const pathWrites = dependency.writtenIn.filter(write => 
      path.nodes.includes(write.nodeId)
    );
    const pathReads = dependency.readIn.filter(read => 
      path.nodes.includes(read.nodeId)
    );
    
    for (const readLocation of pathReads) {
      const readNodeIndex = path.nodes.indexOf(readLocation.nodeId);
      const readBlockIndex = readLocation.blockIndex;
      
      // Check if there's a write before this read in the same path
      const hasWriteBefore = pathWrites.some(writeLocation => {
        const writeNodeIndex = path.nodes.indexOf(writeLocation.nodeId);
        const writeBlockIndex = writeLocation.blockIndex;
        
        // Write is before read if:
        // 1. Write is in an earlier node, OR
        // 2. Write is in the same node but earlier block
        return writeNodeIndex < readNodeIndex || 
               (writeNodeIndex === readNodeIndex && writeBlockIndex < readBlockIndex);
      });
      
      if (!hasWriteBefore) {
        errors.push({
          type: 'missing_variable',
          message: `Variable "${variableName}" is read before it is written in execution path: ${path.nodes.join(' → ')}`,
          block: readLocation.block,
          nodeId: readLocation.nodeId,
          variableName,
        });
      }
    }
  }
}

/**
 * Validate a single session file (convenience function)
 */
export function validateSessionFile(sessionData: SessionData): ValidationResult {
  return validateVariableDependencies(sessionData);
}

/**
 * Get validation summary for display
 */
export function getValidationSummary(result: ValidationResult): string {
  if (result.isValid) {
    return `✅ Flow validation passed${result.warnings.length > 0 ? ` (${result.warnings.length} warnings)` : ''}`;
  }
  
  const errorCount = result.errors.length;
  const warningCount = result.warnings.length;
  
  return `❌ Flow validation failed: ${errorCount} errors${warningCount > 0 ? `, ${warningCount} warnings` : ''}`;
}
