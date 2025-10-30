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
 * Find the last in_progress entry (active block waiting for input)
 */
export function findLastInProgressEntry(flowHistory: FlowHistoryEntry[]): FlowHistoryEntry | null {
  // Sort by historySeq descending
  const sorted = [...flowHistory].sort((a, b) => b.historySeq - a.historySeq);
  
  for (const entry of sorted) {
    if (entry.status === 'in_progress') {
      return entry;
    }
  }
  
  return null;
}

/**
 * Get all completed blocks (for restoration display)
 */
export function getCompletedBlocks(flowHistory: FlowHistoryEntry[]): FlowHistoryEntry[] {
  return flowHistory
    .filter(entry => entry.status === 'completed')
    .sort((a, b) => a.historySeq - b.historySeq);
}

/**
 * Get visible blocks from history (filter out invisible blocks like background)
 */
export function getVisibleBlocksFromHistory(
  flowHistory: FlowHistoryEntry[],
  flowMap: FlowMap
): Array<{ block: BlockDef; historyEntry: FlowHistoryEntry; displaySnapshot: Record<string, unknown> }> {
  const all = restoreBlocksFromHistory(flowHistory, flowMap);
  
  // Filter out invisible blocks (background blocks are not displayed)
  return all.filter(({ block }) => {
    return block.type !== 'background';
  });
}

/**
 * Convert history entry to displayable block format
 * Uses displaySnapshot as source of truth for UI rendering
 */
export function historyEntryToDisplayBlock(
  entry: FlowHistoryEntry,
  block: BlockDef
): any {
  // Merge block definition with display snapshot
  // displaySnapshot takes precedence for rendered content
  const displayBlock = {
    ...block,
    // Override block properties with displaySnapshot values
    ...(entry.displaySnapshot as any),
  };
  
  return displayBlock;
}

/**
 * Check if a block is waiting for input
 */
export function isBlockWaitingForInput(entry: FlowHistoryEntry): boolean {
  return entry.status === 'in_progress' && (
    entry.type === 'text-input' || 
    entry.type === 'select-card-stack'
  );
}

/**
 * Get the current active block (last in_progress or last completed)
 */
export function getCurrentActiveBlock(
  flowHistory: FlowHistoryEntry[]
): FlowHistoryEntry | null {
  const sorted = [...flowHistory].sort((a, b) => b.historySeq - a.historySeq);
  
  // Check for in_progress first
  const inProgress = sorted.find(e => e.status === 'in_progress');
  if (inProgress) return inProgress;
  
  // Otherwise return last completed
  return sorted.find(e => e.status === 'completed') || null;
}

