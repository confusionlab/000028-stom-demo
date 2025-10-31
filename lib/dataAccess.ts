/**
 * Data Access Helper for Flow History
 * Implements the data access patterns from the refactor spec:
 * - data.<name>.latest, data.<name>.globalLatest, data.<name>.all, data.<name>.nth[N]
 * - block.<key>.data.<name>.latest (block-scoped)
 * - Loop-scoped resolution (defaults to innermost loop context)
 */

import { FlowHistoryEntry, DataItem, BlockType } from '../types/schemas';

export type DataReadStrategy =
  | { kind: 'latest'; scope?: 'local' | 'global' }
  | { kind: 'globalLatest' }
  | { kind: 'all' }
  | { kind: 'nth'; index: number }
  | { kind: 'latestFromBlock'; blockKey: string }
  | { kind: 'latestFromLoop'; loopContextId: string };

export interface DataReadOptions {
  scope?: {
    blockKey?: string;
    loopContextId?: string;
  };
  strategy?: DataReadStrategy;
  expectedType?: 'string' | 'number' | 'boolean' | 'json' | 'file' | 'ref';
}

export interface DataAccessContext {
  currentBlockKey?: string;
  currentLoopContextId?: string;
  activeLoopContexts?: string[]; // Stack of loop contexts (innermost last)
}

/**
 * Get data from flow history with scoping and strategy
 */
export function getData(
  name: string,
  flowHistory: FlowHistoryEntry[],
  options?: DataReadOptions,
  context?: DataAccessContext
): unknown | unknown[] {
  // Resolve scope
  let scope: {
    blockKey?: string;
    loopContextId?: string;
  } = options?.scope || {};

  // Default to innermost loop context if not explicitly specified
  if (!scope.loopContextId && context?.activeLoopContexts && context.activeLoopContexts.length > 0) {
    scope.loopContextId = context.activeLoopContexts[context.activeLoopContexts.length - 1];
  }

  // Determine strategy
  const strategy = options?.strategy || { kind: 'latest', scope: scope.loopContextId ? 'local' : 'global' };

  // Filter history entries by scope
  let filteredEntries = flowHistory.filter((entry) => {
    // Filter by data-id (support both 'data-id' and 'name' for migration)
    const hasData = entry.data.some((item) => {
      const itemDataId = (item as any)['data-id'] || (item as any).name;
      return itemDataId === name;
    });
    if (!hasData) return false;

    // Filter by block key if specified
    if (scope.blockKey && entry.blockKey !== scope.blockKey) {
      return false;
    }

    // Filter by loop context if specified
    if (scope.loopContextId && entry.loopContextId !== scope.loopContextId) {
      return false;
    }

    return true;
  });

  // Sort by historySeq (chronological order)
  filteredEntries.sort((a, b) => a.historySeq - b.historySeq);

  // Extract data items matching the name (support both 'data-id' and 'name' for migration)
  const allDataItems: Array<{ entry: FlowHistoryEntry; item: DataItem }> = [];
  for (const entry of filteredEntries) {
    for (const item of entry.data) {
      const itemDataId = (item as any)['data-id'] || (item as any).name;
      if (itemDataId === name) {
        allDataItems.push({ entry, item });
      }
    }
  }

  // Apply strategy
  switch (strategy.kind) {
    case 'latest':
      if (strategy.scope === 'global') {
        // Get latest globally (ignore loop context)
        const globalItems = allDataItems.filter((di) => !di.entry.loopContextId || scope.loopContextId === undefined);
        if (globalItems.length === 0) return undefined;
        return globalItems[globalItems.length - 1].item.value;
      } else {
        // Get latest in scope (loop context if available)
        if (allDataItems.length === 0) return undefined;
        return allDataItems[allDataItems.length - 1].item.value;
      }

    case 'globalLatest':
      // Force global scope
      const globalItems = allDataItems.filter((di) => !di.entry.loopContextId || scope.loopContextId === undefined);
      if (globalItems.length === 0) return undefined;
      return globalItems[globalItems.length - 1].item.value;

    case 'all':
      // Return all values as array
      return allDataItems.map((di) => di.item.value);

    case 'nth':
      // Return nth value (0-indexed)
      if (allDataItems.length === 0 || strategy.index < 0 || strategy.index >= allDataItems.length) {
        return undefined;
      }
      return allDataItems[strategy.index].item.value;

    case 'latestFromBlock':
      // Get latest from specific block
      const blockItems = allDataItems.filter((di) => di.entry.blockKey === strategy.blockKey);
      if (blockItems.length === 0) return undefined;
      return blockItems[blockItems.length - 1].item.value;

    case 'latestFromLoop':
      // Get latest from specific loop context
      const loopItems = allDataItems.filter((di) => di.entry.loopContextId === strategy.loopContextId);
      if (loopItems.length === 0) return undefined;
      return loopItems[loopItems.length - 1].item.value;

    default:
      return undefined;
  }
}

/**
 * Parse data access expression into strategy
 * Supports:
 * - data.<name>.latest
 * - data.<name>.globalLatest
 * - data.<name>.all
 * - data.<name>.nth[N]
 * - block.<key>.data.<name>.latest
 */
export function parseDataAccess(
  expression: string
): { name: string; blockKey?: string; strategy: DataReadStrategy } | null {
  // Match: data.<name>.latest, data.<name>.globalLatest, data.<name>.all, data.<name>.nth[N]
  const dataMatch = expression.match(/^data\.([^.]+)\.(latest|globalLatest|all|nth\[(\d+)\])$/);
  if (dataMatch) {
    const [, name, strategyType, index] = dataMatch;
    let strategy: DataReadStrategy;
    if (strategyType === 'latest') {
      strategy = { kind: 'latest' };
    } else if (strategyType === 'globalLatest') {
      strategy = { kind: 'globalLatest' };
    } else if (strategyType === 'all') {
      strategy = { kind: 'all' };
    } else if (strategyType.startsWith('nth[')) {
      strategy = { kind: 'nth', index: parseInt(index, 10) };
    } else {
      return null;
    }
    return { name, strategy };
  }

  // Match: block.<key>.data.<name>.latest
  const blockMatch = expression.match(/^block\.([^.]+)\.data\.([^.]+)\.(latest|globalLatest|all|nth\[(\d+)\])$/);
  if (blockMatch) {
    const [, blockKey, name, strategyType, index] = blockMatch;
    let strategy: DataReadStrategy;
    if (strategyType === 'latest') {
      strategy = { kind: 'latestFromBlock', blockKey };
    } else if (strategyType === 'globalLatest') {
      strategy = { kind: 'globalLatest' };
    } else if (strategyType === 'all') {
      strategy = { kind: 'all' };
    } else if (strategyType.startsWith('nth[')) {
      strategy = { kind: 'nth', index: parseInt(index, 10) };
    } else {
      return null;
    }
    return { name, blockKey, strategy };
  }

  return null;
}

/**
 * Resolve data access expression to value
 */
export function resolveDataAccess(
  expression: string,
  flowHistory: FlowHistoryEntry[],
  context?: DataAccessContext
): unknown {
  const parsed = parseDataAccess(expression);
  if (!parsed) {
    return undefined;
  }

  const options: DataReadOptions = {
    strategy: parsed.strategy,
    scope: parsed.blockKey ? { blockKey: parsed.blockKey } : undefined,
  };

  return getData(parsed.name, flowHistory, options, context);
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
 * Extract active loop contexts from flow history
 * Returns array of loopContextIds, innermost last
 */
export function extractActiveLoopContexts(flowHistory: FlowHistoryEntry[]): string[] {
  const contexts: string[] = [];
  const seen = new Set<string>();

  // Sort by historySeq
  const sorted = [...flowHistory].sort((a, b) => a.historySeq - b.historySeq);

  for (const entry of sorted) {
    if (entry.loopContextId && !seen.has(entry.loopContextId)) {
      contexts.push(entry.loopContextId);
      seen.add(entry.loopContextId);
    }
  }

  return contexts;
}

