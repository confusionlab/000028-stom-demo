/**
 * Template Migration Script (Fixed)
 * Converts template JSON files from V1 to V2 format
 * Updates transition targets to use new node keys
 */

import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

// Import from migration utility
import { SessionData } from '../types/schemas';
import { SessionDocument, FlowMap, FlowHistoryEntry, BlockDef, NodeDef, BlockType } from '../types/schemas';

/**
 * Generate deterministic ID from string (for templates)
 */
function deterministicId(input: string): string {
  // Simple hash function for deterministic IDs
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    const char = input.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  // Convert to hex and pad
  const hex = Math.abs(hash).toString(16).padStart(8, '0');
  return hex.substring(0, 8);
}

/**
 * Generate deterministic block key
 */
function generateTemplateBlockKey(nodeId: string, blockIndex: number): string {
  return `blk-${deterministicId(`${nodeId}-${blockIndex}`)}`;
}

/**
 * Generate deterministic node key
 */
function generateTemplateNodeKey(nodeId: string): string {
  return `node-${deterministicId(nodeId)}`;
}

/**
 * Convert block to V2 format with deterministic key
 */
function migrateBlockToV2(block: any, blockKey: string): BlockDef {
  return {
    key: blockKey,
    displayName: block.displayName || block.type,
    ...block,
  } as BlockDef;
}

/**
 * Update transition to use new node keys
 */
function updateTransition(transition: any, nodeKeyMap: Map<string, string>): any {
  if (!transition) return transition;
  
  switch (transition.type) {
    case 'jump':
      return {
        ...transition,
        target: nodeKeyMap.get(transition.target) || transition.target,
      };
    case 'conditional':
      return {
        ...transition,
        conditions: transition.conditions.map((cond: any) => ({
          ...cond,
          target: nodeKeyMap.get(cond.target) || cond.target,
        })),
        default: transition.default ? (nodeKeyMap.get(transition.default) || transition.default) : undefined,
      };
    case 'loop':
      return {
        ...transition,
        target: nodeKeyMap.get(transition.target) || transition.target,
        onExit: nodeKeyMap.get(transition.onExit) || transition.onExit,
      };
    case 'return':
    case 'end':
      return transition;
    default:
      return transition;
  }
}

/**
 * Convert V1 SessionData to V2 SessionDocument (deterministic for templates)
 */
function migrateTemplateToV2(sessionData: SessionData, templateId: string): SessionDocument {
  const now = new Date().toISOString();
  
  // Generate deterministic keys for all nodes
  const nodeKeyMap = new Map<string, string>();
  const nodeDefs: Record<string, NodeDef> = {};
  
  // First pass: create all nodes with keys
  for (const [nodeId, node] of Object.entries(sessionData.nodes)) {
    const nodeKey = generateTemplateNodeKey(nodeId);
    nodeKeyMap.set(nodeId, nodeKey);
    
    // Generate deterministic keys for all blocks in this node
    const blockDefs: BlockDef[] = node.blocks.map((block, index) => {
      const blockKey = generateTemplateBlockKey(nodeId, index);
      return migrateBlockToV2(block, blockKey);
    });
    
    nodeDefs[nodeKey] = {
      key: nodeKey,
      displayName: nodeId,
      blocks: blockDefs,
      next: node.next, // Will update transitions in second pass
    };
  }
  
  // Second pass: update all transitions to use new node keys
  for (const nodeKey of Object.keys(nodeDefs)) {
    nodeDefs[nodeKey].next = updateTransition(nodeDefs[nodeKey].next, nodeKeyMap);
  }
  
  // Map startNode to new key
  const startNodeKey = nodeKeyMap.get(sessionData.startNode);
  if (!startNodeKey) {
    throw new Error(`Start node "${sessionData.startNode}" not found in nodes`);
  }
  
  // Create flowMap
  const flowMap: FlowMap = {
    version: '2.0.0',
    hash: generateFlowHash(nodeDefs, startNodeKey),
    start: startNodeKey,
    nodes: nodeDefs,
  };
  
  // Create empty flowHistory for templates (no execution history)
  const flowHistory: FlowHistoryEntry[] = [];
  
  // Create SessionDocument
  const sessionDocument: SessionDocument = {
    id: templateId,
    version: 2,
    schemaVersion: '2.0.0',
    createdAt: new Date(sessionData.metadata.created).toISOString(),
    updatedAt: new Date(sessionData.metadata.updated).toISOString(),
    flowMap,
    flowHistory,
    metadata: {
      ...sessionData.metadata,
    },
  };
  
  return sessionDocument;
}

/**
 * Generate flow hash
 */
function generateFlowHash(nodes: Record<string, NodeDef>, start: string): string {
  const content = JSON.stringify({ nodes, start });
  let hash = 0;
  for (let i = 0; i < content.length; i++) {
    const char = content.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return `hash-${Math.abs(hash).toString(16)}`;
}

/**
 * Migrate a template file
 */
function migrateTemplateFile(filePath: string) {
  console.log(`Migrating ${filePath}...`);
  
  const content = readFileSync(filePath, 'utf-8');
  const data = JSON.parse(content);
  
  // Check if already V2
  if (data.version === 2 && data.flowMap && data.flowMap.nodes) {
    // Check if transitions are already updated (have node keys)
    const firstNode = Object.values(data.flowMap.nodes)[0] as any;
    if (firstNode?.next?.target?.startsWith('node-')) {
      console.log(`⏭️  ${filePath} is already V2 with updated transitions, skipping...`);
      return;
    }
    // If V2 but transitions not updated, re-migrate
    console.log(`⚠️  ${filePath} is V2 but transitions need updating, re-migrating...`);
    // Extract V1 format from V2
    const v1Data: SessionData = {
      startNode: data.flowMap.start,
      nodes: {},
      variables: {},
      pages: {},
      metadata: data.metadata,
    };
    // Convert nodes back to V1 format for re-migration
    for (const [nodeKey, node] of Object.entries(data.flowMap.nodes)) {
      const nodeDef = node as any;
      const nodeId = nodeDef.displayName || nodeKey;
      v1Data.nodes[nodeId] = {
        blocks: nodeDef.blocks.map((b: any) => {
          const { key, displayName, ...block } = b;
          return block;
        }),
        next: nodeDef.next,
      };
      // Fix startNode if needed
      if (nodeKey === data.flowMap.start) {
        v1Data.startNode = nodeId;
      }
    }
    
    const v2Session = migrateTemplateToV2(v1Data, data.id || templateId);
    const output = {
      ...v2Session,
      editor: data.editor,
    };
    writeFileSync(filePath, JSON.stringify(output, null, 2) + '\n', 'utf-8');
    console.log(`✅ Updated ${filePath} transitions`);
    return;
  }
  
  const sessionData = data as SessionData;
  
  // Extract template ID from filename
  const templateId = filePath.split('/').pop()?.replace('.json', '') || 'template';
  
  // Migrate to V2
  const v2Session = migrateTemplateToV2(sessionData, templateId);
  
  // Preserve editor state
  const editorState = (sessionData as any).editor;
  
  // Create final output (combine V2 session with editor state)
  const output = {
    ...v2Session,
    editor: editorState, // Keep editor state separate
  };
  
  // Write back
  writeFileSync(filePath, JSON.stringify(output, null, 2) + '\n', 'utf-8');
  console.log(`✅ Migrated ${filePath} to V2 format`);
}

// Run migration
const templatesDir = join(process.cwd(), 'public', 'sessions');
const morningPath = join(templatesDir, 'morning.json');
const demoPath = join(templatesDir, 'demo-features-editor.json');

try {
  migrateTemplateFile(morningPath);
  migrateTemplateFile(demoPath);
  console.log('\n🎉 All templates migrated successfully!');
} catch (error) {
  console.error('Error migrating templates:', error);
  process.exit(1);
}
