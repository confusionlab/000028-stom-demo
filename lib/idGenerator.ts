/**
 * ID Generation Utilities
 * Provides functions for generating unique IDs for blocks, nodes, and history entries
 */

/**
 * Generate a unique ID using crypto.randomUUID() (UUID v4)
 * Used for instanceId, blockKey, nodeKey
 */
export function generateId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  // Fallback for environments without crypto.randomUUID
  // Simple UUID v4 implementation
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Generate a monotonic sequence number for historySeq
 * Uses timestamp + counter for ordering
 * For better ordering, consider using ULID library in the future
 */
let historySeqCounter = 0;
let lastTimestamp = Date.now();

export function generateHistorySeq(): number {
  const now = Date.now();
  if (now > lastTimestamp) {
    lastTimestamp = now;
    historySeqCounter = 0;
  }
  // Combine timestamp (ms) with counter for uniqueness
  // Format: timestamp * 1000 + counter (max 999 per ms)
  return lastTimestamp * 1000 + (historySeqCounter++ % 1000);
}

/**
 * Reset history sequence counter (useful for testing)
 */
export function resetHistorySeq(): void {
  historySeqCounter = 0;
  lastTimestamp = Date.now();
}

/**
 * Generate a block key (auto-generated unique ID)
 * Format: blk-{UUID}
 */
export function generateBlockKey(): string {
  return `blk-${generateId()}`;
}

/**
 * Generate a node key (auto-generated unique ID)
 * Format: node-{UUID}
 */
export function generateNodeKey(): string {
  return `node-${generateId()}`;
}

/**
 * Generate an instance ID (unique ID for each block execution)
 * Format: inst-{UUID}
 */
export function generateInstanceId(): string {
  return `inst-${generateId()}`;
}

/**
 * Generate a loop context ID (groups iterations)
 * Format: loop-{UUID}
 */
export function generateLoopContextId(): string {
  return `loop-${generateId()}`;
}

