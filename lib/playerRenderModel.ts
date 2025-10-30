import { FlowHistoryEntry, FlowMap } from '../types/schemas';

export type RenderItem = {
  entryId: string; // instanceId
  historySeq: number;
  blockKey: string;
  type: string;
  snapshot: Record<string, unknown>;
  interactive: boolean;
};

/**
 * Build a deterministic render model from flowHistory.
 * - Sorts by historySeq
 * - Renders strictly from displaySnapshot
 * - Marks the last in_progress entry as interactive
 */
export function buildRenderModel(flowHistory: FlowHistoryEntry[], _flowMap: FlowMap): RenderItem[] {
  if (!Array.isArray(flowHistory)) return [];
  const sorted = [...flowHistory].sort((a, b) => a.historySeq - b.historySeq);
  const lastInProgress = [...sorted].reverse().find(e => e.status === 'in_progress');

  return sorted.map(entry => ({
    entryId: entry.instanceId,
    historySeq: entry.historySeq,
    blockKey: entry.blockKey,
    type: entry.type as string,
    snapshot: entry.displaySnapshot as Record<string, unknown>,
    interactive: lastInProgress ? entry.instanceId === lastInProgress.instanceId : false,
  }));
}


