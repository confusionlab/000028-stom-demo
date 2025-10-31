/**
 * Migration Utilities for V1 → V2 Flow Data Refactor
 * Converts legacy SessionData format to new SessionDocument format with FlowMap and FlowHistory
 */

import { SessionData, SessionMetadata, DataItem } from '../types/schemas';
import { SessionDocument, FlowMap, FlowHistoryEntry, BlockDef, NodeDef, BlockType } from '../types/schemas';
import { generateBlockKey, generateNodeKey, generateInstanceId, generateHistorySeq } from './idGenerator';
import { interpolateVariables } from './variableInterpolation';

/**
 * Convert V1 SessionData to V2 SessionDocument
 * This migration:
 * 1. Extracts flowMap from nodes/startNode
 * 2. Generates keys for all blocks and nodes
 * 3. Creates flowHistory from renderedPositions
 * 4. Extracts displaySnapshot from block definitions + variables
 */
export function migrateV1ToV2(sessionData: SessionData, sessionId?: string, userId?: string): SessionDocument {
  const now = new Date().toISOString();
  
  // Generate keys for all nodes
  const nodeKeyMap = new Map<string, string>();
  const nodeDefs: Record<string, NodeDef> = {};
  
  for (const [nodeId, node] of Object.entries(sessionData.nodes)) {
    const nodeKey = generateNodeKey();
    nodeKeyMap.set(nodeId, nodeKey);
    
    // Generate keys for all blocks in this node
    const blockDefs: BlockDef[] = node.blocks.map((block) => {
      const blockKey = generateBlockKey();
      return migrateBlockToV2(block, blockKey);
    });
    
    nodeDefs[nodeKey] = {
      key: nodeKey,
      displayName: nodeId, // Use nodeId as displayName initially
      blocks: blockDefs,
      next: node.next,
    };
  }
  
  // Map startNode to new key
  const startNodeKey = nodeKeyMap.get(sessionData.startNode);
  if (!startNodeKey) {
    throw new Error(`Start node "${sessionData.startNode}" not found in nodes`);
  }
  
  // Create flowMap
  const flowMap: FlowMap = {
    version: '2.0.0',
    hash: generateFlowHash(nodeDefs, startNodeKey), // Simple hash for now
    start: startNodeKey,
    nodes: nodeDefs,
  };
  
  // Create flowHistory from renderedPositions
  const flowHistory: FlowHistoryEntry[] = [];
  const renderedPositions = sessionData.metadata.renderedPositions || [];
  const blockKeyMap = new Map<string, string>(); // nodeId:blockIndex -> blockKey
  
  // Build block key map
  for (const [nodeId, node] of Object.entries(sessionData.nodes)) {
    const nodeKey = nodeKeyMap.get(nodeId)!;
    const nodeDef = nodeDefs[nodeKey];
    node.blocks.forEach((block, index) => {
      const key = `${nodeId}:${index}`;
      blockKeyMap.set(key, nodeDef.blocks[index].key);
    });
  }
  
  // Create history entries from renderedPositions
  let historySeq = generateHistorySeq();
  for (const pos of renderedPositions) {
    const nodeKey = nodeKeyMap.get(pos.nodeId);
    if (!nodeKey) continue;
    
    const nodeDef = nodeDefs[nodeKey];
    const block = nodeDef.blocks[pos.blockIndex];
    if (!block) continue;
    
    const key = `${pos.nodeId}:${pos.blockIndex}`;
    const blockKey = blockKeyMap.get(key);
    if (!blockKey) continue;
    
    // Create display snapshot from block + variables
    const displaySnapshot = createDisplaySnapshot(block, sessionData.variables, sessionData.metadata);
    
    // Create data items from variables referenced by this block
    const dataItems = extractDataItems(block, sessionData.variables);
    
    const historyEntry: FlowHistoryEntry = {
      instanceId: generateInstanceId(),
      historySeq: historySeq++,
      blockKey,
      type: block.type as BlockType,
      startedAt: now, // Approximate - we don't have exact timestamps
      status: 'complete', // Assume all rendered positions are complete
      data: dataItems as DataItem[],
      displaySnapshot,
    };
    
    flowHistory.push(historyEntry);
  }
  
  // Create SessionDocument
  const sessionDocument: SessionDocument = {
    id: sessionId || generateInstanceId(),
    version: 2,
    schemaVersion: '2.0.0',
    sessionId,
    userId,
    createdAt: new Date(sessionData.metadata.created).toISOString(),
    updatedAt: new Date(sessionData.metadata.updated).toISOString(),
    flowMap,
    flowHistory,
    metadata: {
      // Preserve any additional metadata
      ...sessionData.metadata,
    },
  };
  
  return sessionDocument;
}

/**
 * Migrate a single block to V2 format (add key and displayName)
 */
function migrateBlockToV2(block: any, blockKey: string): BlockDef {
  return {
    key: blockKey,
    displayName: block.displayName || block.type,
    ...block,
  } as BlockDef;
}

/**
 * Create display snapshot from block definition and variables
 */
function createDisplaySnapshot(
  block: BlockDef,
  variables: Record<string, any>,
  metadata: SessionMetadata
): Record<string, unknown> {
  const snapshot: Record<string, unknown> = {};
  
  switch (block.type) {
    case 'text-input':
      snapshot.prompt = interpolateVariables(block.prompt || '', variables);
      // Try to get response from variables (using data-id)
      const dataId = (block as any)['data-id'] || (block as any).dataWrite;
      if (dataId) {
        snapshot.response = variables[dataId] || '';
      }
      break;
      
    case 'heading':
      snapshot.topText = interpolateVariables(block.topText || '', variables);
      snapshot.renderedContent = interpolateVariables(block.mainText || '', variables);
      break;
      
    case 'text':
      if (block.content) {
        snapshot.renderedContent = interpolateVariables(block.content, variables);
      }
      break;
      
    case 'background':
      snapshot.color = block.color;
      snapshot.image = block.image;
      break;
      
    case 'ai-process':
    case 'ai-branch':
      snapshot.prompt = interpolateVariables(block.prompt || '', variables);
      // Try to get AI response from data-id
      const aiDataId = (block as any)['data-id'] || (block as any).dataWrite;
      if (aiDataId) {
        snapshot.response = variables[aiDataId] || '';
      }
      break;
      
      case 'card-stack': {
        const cardDataIdRead = (block as any)['data-id-read'] || (block as any).dataRead;
        if (cardDataIdRead) {
          snapshot.data = variables[cardDataIdRead] || [];
        }
        break;
      }
      
      case 'select-card-stack': {
        const selectDataIdRead = (block as any)['data-id-read'] || (block as any).dataRead;
        if (selectDataIdRead) {
          snapshot.data = variables[selectDataIdRead] || [];
        }
        const selectPrompt = (block as any).prompt;
        if (selectPrompt) {
          snapshot.prompt = interpolateVariables(selectPrompt, variables);
        }
        break;
      }
      
      case 'page':
      snapshot.pageId = block.pageId;
      snapshot.action = block.action;
      break;
  }
  
  return snapshot;
}

/**
 * Extract data items from block and variables (using data-id)
 */
function extractDataItems(block: BlockDef, variables: Record<string, any>): Array<{
  'data-id': string;
  value: unknown;
  type: 'string' | 'number' | 'boolean' | 'json' | 'file' | 'ref';
  source: 'user' | 'ai' | 'system' | 'runtime';
  createdAt: string;
}> {
  const dataItems: Array<{
    'data-id': string;
    value: unknown;
    type: 'string' | 'number' | 'boolean' | 'json' | 'file' | 'ref';
    source: 'user' | 'ai' | 'system' | 'runtime';
    createdAt: string;
  }> = [];
  const now = new Date().toISOString();
  
  // Extract data references from block (using data-id field)
  const dataRefs = new Set<string>();
  
  // Get data-id for writing
  const dataId = (block as any)['data-id'];
  if (dataId && typeof dataId === 'string') {
    dataRefs.add(dataId);
  }
  
  // Get data-id-read for reading
  const dataIdRead = (block as any)['data-id-read'];
  if (dataIdRead && typeof dataIdRead === 'string') {
    dataRefs.add(dataIdRead);
  }
  
  // Legacy support: check for old dataRead/dataWrite fields
  const legacyDataRead = (block as any).dataRead;
  const legacyDataWrite = (block as any).dataWrite;
  if (legacyDataRead && !dataIdRead) {
    dataRefs.add(legacyDataRead);
  }
  if (legacyDataWrite && !dataId) {
    dataRefs.add(legacyDataWrite);
  }
  
  // Create data items with data-id field
  for (const dataIdName of Array.from(dataRefs)) {
    const value = variables[dataIdName];
    if (value !== undefined) {
      const dataType = inferDataType(value);
      const dataSource = inferDataSource(block.type);
      dataItems.push({
        'data-id': dataIdName,
        value,
        type: dataType,
        source: dataSource,
        createdAt: now,
      });
    }
  }
  
  return dataItems;
}

/**
 * Infer data type from value
 */
function inferDataType(value: unknown): 'string' | 'number' | 'boolean' | 'json' | 'file' | 'ref' {
  if (typeof value === 'string') return 'string';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  if (Array.isArray(value) || (typeof value === 'object' && value !== null)) return 'json';
  return 'string';
}

/**
 * Infer data source from block type
 */
function inferDataSource(blockType: string): 'user' | 'ai' | 'system' | 'runtime' {
  if (blockType === 'text-input' || blockType === 'select-card-stack') return 'user';
  if (blockType === 'ai-process' || blockType === 'ai-branch') return 'ai';
  return 'system';
}

/**
 * Generate a simple hash for flowMap (for integrity checking)
 * In production, use a proper hash function like SHA-256
 */
function generateFlowHash(nodes: Record<string, NodeDef>, start: string): string {
  // Simple hash - in production use crypto.subtle.digest or similar
  const content = JSON.stringify({ nodes, start });
  let hash = 0;
  for (let i = 0; i < content.length; i++) {
    const char = content.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  return `hash-${Math.abs(hash).toString(16)}`;
}


