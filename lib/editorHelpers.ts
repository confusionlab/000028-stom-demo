/**
 * Helper functions for the flow editor to work with V2 SessionDocument
 * Maps between node keys (used in flowMap) and displayNames (used as ReactFlow node IDs)
 */

import { SessionDocument, FlowMap } from '../types/schemas';

/**
 * Create a mapping from node key to displayName (node ID for ReactFlow)
 */
export function createNodeKeyToDisplayNameMap(flowMap: FlowMap): Map<string, string> {
  const map = new Map<string, string>();
  for (const [nodeKey, nodeDef] of Object.entries(flowMap.nodes)) {
    map.set(nodeKey, nodeDef.displayName || nodeKey);
  }
  return map;
}

/**
 * Create a reverse mapping from displayName (node ID) to node key
 */
export function createDisplayNameToNodeKeyMap(flowMap: FlowMap): Map<string, string> {
  const map = new Map<string, string>();
  for (const [nodeKey, nodeDef] of Object.entries(flowMap.nodes)) {
    map.set(nodeDef.displayName || nodeKey, nodeKey);
  }
  return map;
}

/**
 * Convert node positions from node keys (V2 format) to displayNames (ReactFlow format)
 */
export function convertPositionsToDisplayNames(
  positions: Record<string, { x: number; y: number }>,
  flowMap: FlowMap
): Record<string, { x: number; y: number }> {
  const keyToDisplayName = createNodeKeyToDisplayNameMap(flowMap);
  const result: Record<string, { x: number; y: number }> = {};
  
  for (const [keyOrDisplayName, position] of Object.entries(positions)) {
    // If it's a node key, convert to displayName
    const displayName = keyToDisplayName.get(keyOrDisplayName) || keyOrDisplayName;
    result[displayName] = position;
  }
  
  return result;
}

/**
 * Convert node positions from displayNames (ReactFlow format) to node keys (V2 format)
 */
export function convertPositionsToNodeKeys(
  positions: Record<string, { x: number; y: number }>,
  flowMap: FlowMap
): Record<string, { x: number; y: number }> {
  const displayNameToKey = createDisplayNameToNodeKeyMap(flowMap);
  const result: Record<string, { x: number; y: number }> = {};
  
  for (const [displayName, position] of Object.entries(positions)) {
    // Convert displayName to node key
    const nodeKey = displayNameToKey.get(displayName) || displayName;
    result[nodeKey] = position;
  }
  
  return result;
}

/**
 * Convert a transition target from node key to displayName (for ReactFlow edges)
 */
export function convertTransitionTargetToDisplayName(
  target: string,
  flowMap: FlowMap
): string {
  const keyToDisplayName = createNodeKeyToDisplayNameMap(flowMap);
  return keyToDisplayName.get(target) || target;
}

/**
 * Convert a transition target from displayName to node key (for flowMap updates)
 */
export function convertTransitionTargetToNodeKey(
  target: string,
  flowMap: FlowMap
): string {
  const displayNameToKey = createDisplayNameToNodeKeyMap(flowMap);
  return displayNameToKey.get(target) || target;
}

