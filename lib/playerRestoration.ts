/**
 * Player Restoration Helper
 * Utilities for restoring and displaying blocks from flowHistory
 */

import { FlowHistoryEntry, FlowMap, BlockDef } from '../types/schemas';

/**
 * Restore blocks from flowHistory for display
 * Returns blocks in chronological order with their display snapshots
 */
export function restoreBlocksFromHistory(
  flowHistory: FlowHistoryEntry[],
  flowMap: FlowMap
): Array<{ block: BlockDef; historyEntry: FlowHistoryEntry; displaySnapshot: Record<string, unknown> }> {
  // Sort by historySeq
  const sorted = [...flowHistory].sort((a, b) => a.historySeq - b.historySeq);
  
  const restored: Array<{ block: BlockDef; historyEntry: FlowHistoryEntry; displaySnapshot: Record<string, unknown> }> = [];
  
  for (const entry of sorted) {
    // Find block definition from flowMap
    const block = findBlockByKey(entry.blockKey, flowMap);
    if (!block) {
      console.warn(`Block not found for key: ${entry.blockKey}`);
      continue;
    }
    
    restored.push({
      block,
      historyEntry: entry,
      displaySnapshot: entry.displaySnapshot,
    });
  }
  
  return restored;
}

/**
 * Find block definition by key in flowMap
 */
export function findBlockByKey(blockKey: string, flowMap: FlowMap): BlockDef | null {
  for (const node of Object.values(flowMap.nodes)) {
    const block = node.blocks.find(b => b.key === blockKey);
    if (block) return block;
  }
  return null;
}

/**
 * Find the last active entry (active block waiting for input)
 */
export function findLastActiveEntry(flowHistory: FlowHistoryEntry[]): FlowHistoryEntry | null {
  // Sort by historySeq descending
  const sorted = [...flowHistory].sort((a, b) => b.historySeq - a.historySeq);
  
  for (const entry of sorted) {
    if (entry.status === 'active') {
      return entry;
    }
  }
  
  return null;
}

/**
 * Get all complete blocks (for restoration display)
 */
export function getCompletedBlocks(flowHistory: FlowHistoryEntry[]): FlowHistoryEntry[] {
  return flowHistory
    .filter(entry => entry.status === 'complete')
    .sort((a, b) => a.historySeq - b.historySeq);
}

/**
 * Get visible blocks from history (filter per Ultimate-Structure.md renderer rules)
 * - processing: no rendering (AI blocks)
 * - pending: show three dots (waiting for data)
 * - active: display (for both display and input)
 * - complete: display (dimmed 40% opacity)
 * - error: display error message
 */
export function getVisibleBlocksFromHistory(
  flowHistory: FlowHistoryEntry[],
  flowMap: FlowMap
): Array<{ block: BlockDef; historyEntry: FlowHistoryEntry; displaySnapshot: Record<string, unknown> }> {
  const all = restoreBlocksFromHistory(flowHistory, flowMap);
  
  // Filter per Ultimate-Structure.md:
  // - Only display/input blocks (not AI)
  // - Filter out background blocks (handled separately)
  // - Filter out processing status (AI, no rendering)
  return all.filter(({ block, historyEntry }) => {
    // Skip background blocks (handled separately)
    if (block.type === 'background') {
      return false;
    }
    
    // Skip processing status (AI blocks, no rendering)
    if (historyEntry.status === 'processing') {
      return false;
    }
    
    // All other statuses (pending, active, complete, error) are rendered
    return true;
  });
}

/**
 * Convert history entry to displayable block format
 * Uses displaySnapshot as source of truth for UI rendering
 * @param entry - The history entry with displaySnapshot
 * @param block - The block definition
 * @param isHistorical - Whether this block is from history (true) or current execution (false)
 */
export function historyEntryToDisplayBlock(
  entry: FlowHistoryEntry,
  block: BlockDef,
  isHistorical: boolean = true
): any {
  // Merge block definition with display snapshot
  // displaySnapshot takes precedence for rendered content
  const displayBlock = {
    ...block,
    // Override block properties with displaySnapshot values
    ...(entry.displaySnapshot as any),
    // Mark as historical ONLY if this is from history restoration
    // Current execution blocks should use live variables
    ...(isHistorical ? { _isHistorical: true } : {}),
  };
  
  return displayBlock;
}

/**
 * Check if a block is waiting for input
 */
export function isBlockWaitingForInput(entry: FlowHistoryEntry): boolean {
  return entry.status === 'active' && (
    entry.type === 'text-input' || 
    entry.type === 'select-card-stack'
  );
}

/**
 * Get the current active block (last active/pending or last complete)
 */
export function getCurrentActiveBlock(
  flowHistory: FlowHistoryEntry[]
): FlowHistoryEntry | null {
  const sorted = [...flowHistory].sort((a, b) => b.historySeq - a.historySeq);
  
  // Check for active/pending first
  const active = sorted.find(e => e.status === 'active' || e.status === 'pending');
  if (active) return active;
  
  // Otherwise return last complete
  return sorted.find(e => e.status === 'complete') || null;
}

