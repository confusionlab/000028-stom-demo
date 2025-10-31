/**
 * Data Cache System
 * Reactive KV store maintained by engine per Ultimate-Structure.md
 * - Each data-id value is an array (chronological by historySeq)
 * - By default ${data-id} provides full array
 * - ${data-id[0]} provides first, ${data-id[data-id.length-1]} provides last
 */

import { FlowHistoryEntry, DataItem } from '../types/schemas';

/**
 * Data cache: Record<data-id, array of values>
 * Values are ordered strictly chronologically by historySeq
 */
export type DataCache = Record<string, unknown[]>;

/**
 * Build data cache from flow history
 * Aggregates all data-id values into arrays, ordered chronologically
 */
export function buildDataCacheFromHistory(flowHistory: FlowHistoryEntry[]): DataCache {
  const cache: DataCache = {};
  
  // Sort by historySeq to ensure chronological order
  const sorted = [...flowHistory].sort((a, b) => a.historySeq - b.historySeq);
  
  // Iterate through all entries chronologically
  for (const entry of sorted) {
    // Process each data item in the entry
    for (const item of entry.data) {
      // Get data-id from item (using 'data-id' field)
      const dataId = (item as any)['data-id'] || (item as any).name; // Support both formats during migration
      
      if (!dataId) continue;
      
      // Initialize array if not exists
      if (!cache[dataId]) {
        cache[dataId] = [];
      }
      
      // Append value to array (maintains chronological order)
      cache[dataId].push(item.value);
    }
  }
  
  return cache;
}

/**
 * Get data-id value from cache
 * @param dataId - The data-id to retrieve
 * @param index - Optional index (0 for first, -1 or length-1 for last, undefined for full array)
 * @returns The value at index, or full array if index not specified
 */
export function getDataFromCache(cache: DataCache, dataId: string, index?: number): unknown | unknown[] {
  const array = cache[dataId];
  if (!array || array.length === 0) {
    return undefined;
  }
  
  if (index === undefined) {
    // Return full array
    return array;
  }
  
  if (index === -1 || index === array.length - 1) {
    // Return last value
    return array[array.length - 1];
  }
  
  if (index >= 0 && index < array.length) {
    // Return value at index
    return array[index];
  }
  
  return undefined;
}

/**
 * Check if a data-id exists and has values in cache
 */
export function hasDataInCache(cache: DataCache, dataId: string): boolean {
  const array = cache[dataId];
  return array !== undefined && array.length > 0;
}

/**
 * Get the latest value for a data-id (last in array)
 */
export function getLatestData(cache: DataCache, dataId: string): unknown {
  return getDataFromCache(cache, dataId, -1);
}

/**
 * Get all values for a data-id (full array)
 */
export function getAllData(cache: DataCache, dataId: string): unknown[] {
  const result = getDataFromCache(cache, dataId);
  return Array.isArray(result) ? result : [];
}

/**
 * Extract data-ids referenced in a string (for dependency detection)
 * Supports ${data-id}, ${data-id[0]}, ${data-id[data-id.length-1]} patterns
 */
export function extractDataIdsFromString(text: string): string[] {
  const dataIds = new Set<string>();
  
  // Match ${data-id}, ${data-id[0]}, ${data-id[index]}, ${data-id[data-id.length-1]}
  const pattern = /\$\{([^\[}\]]+)(?:\[([^\]]+)\])?\}/g;
  let match;
  
  while ((match = pattern.exec(text)) !== null) {
    const raw = match[1].trim();
    if (raw) {
      const root = raw.split('.')[0].trim();
      if (root) {
        dataIds.add(root);
      }
    }
  }
  
  return Array.from(dataIds);
}

