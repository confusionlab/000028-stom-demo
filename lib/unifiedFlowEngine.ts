/**
 * Unified Flow Engine Wrapper
 * Supports both V1 (SessionData) and V2 (SessionDocument) formats
 * Provides backward compatibility during migration
 */

import { SessionData, SessionDocument } from '../types/schemas';
import { FlowEngine } from './flowEngine';
import { FlowEngineV2, FlowEngineV2Result, AIActionType } from './flowEngineV2';
import { migrateV1ToV2, convertV2ToV1 } from './migration';
import { restoreBlocksFromHistory, getVisibleBlocksFromHistory } from './playerRestoration';
import { Block } from '../types/schemas';

export type UnifiedSession = SessionData | SessionDocument;

export interface UnifiedEngineResult {
  blocks: Block[];
  nextNode: string | null;
  needsInput: boolean;
  waiting?: boolean;
  waitingOn?: string[];
  historyEntry?: any; // FlowHistoryEntry for V2
}

export class UnifiedFlowEngine {
  private engine: FlowEngine | FlowEngineV2;
  private isV2: boolean;
  private session: UnifiedSession;

  constructor(
    session: UnifiedSession,
    aiAction?: AIActionType,
    onHistoryEntryAdded?: (entry: any) => void,
    onHistoryEntryUpdated?: (entry: any) => void
  ) {
    this.session = session;
    
    // Detect V2 format
    this.isV2 = 'version' in session && session.version === 2;
    
    if (this.isV2) {
      // Use FlowEngineV2
      const sessionDoc = session as SessionDocument;
      this.engine = new FlowEngineV2(
        sessionDoc,
        onHistoryEntryAdded,
        onHistoryEntryUpdated,
        aiAction
      );
    } else {
      // Use legacy FlowEngine
      const sessionData = session as SessionData;
      this.engine = new FlowEngine(sessionData);
    }
  }

  /**
   * Execute current block/node
   */
  async executeCurrent(): Promise<UnifiedEngineResult> {
    if (this.isV2) {
      const engineV2 = this.engine as FlowEngineV2;
      const result = await engineV2.executeCurrentBlock();
      
      // Convert V2 result to unified format
      const sessionDoc = this.session as SessionDocument;
      const block = result.historyEntry 
        ? this.findBlockByKey(result.historyEntry.blockKey, sessionDoc.flowMap)
        : null;
      
      return {
        blocks: block ? [this.historyEntryToBlock(result.historyEntry, block)] : [],
        nextNode: result.nextNodeKey,
        needsInput: result.needsInput,
        waiting: result.waiting,
        waitingOn: result.waitingOn,
        historyEntry: result.historyEntry,
      };
    } else {
      const engineV1 = this.engine as FlowEngine;
      const result = await engineV1.executeCurrentNode();
      
      return {
        blocks: result.blocks,
        nextNode: result.nextNode,
        needsInput: result.needsInput,
        waiting: result.waiting,
        waitingOn: result.waitingOn,
      };
    }
  }

  /**
   * Complete an input block (call when user submits input)
   */
  async completeInput(blockKey: string, userResponse: string): Promise<UnifiedEngineResult> {
    if (this.isV2) {
      const engineV2 = this.engine as FlowEngineV2;
      const result = await engineV2.completeInputBlock(blockKey, userResponse);
      
      const sessionDoc = this.session as SessionDocument;
      const block = result.historyEntry
        ? this.findBlockByKey(result.historyEntry.blockKey, sessionDoc.flowMap)
        : null;
      
      return {
        blocks: block ? [this.historyEntryToBlock(result.historyEntry, block)] : [],
        nextNode: result.nextNodeKey,
        needsInput: result.needsInput,
        waiting: result.waiting,
        waitingOn: result.waitingOn,
        historyEntry: result.historyEntry,
      };
    } else {
      // V1 doesn't have this method - use executeCurrent instead
      return this.executeCurrent();
    }
  }

  /**
   * Get all displayed blocks (for restoration)
   */
  getDisplayedBlocks(): Block[] {
    if (this.isV2) {
      const sessionDoc = this.session as SessionDocument;
      const restored = getVisibleBlocksFromHistory(
        sessionDoc.flowHistory,
        sessionDoc.flowMap
      );
      
      // Convert to Block format
      return restored.map(({ block, displaySnapshot }) => {
        return this.displaySnapshotToBlock(block, displaySnapshot);
      });
    } else {
      const engineV1 = this.engine as FlowEngine;
      return engineV1.replayBlocks();
    }
  }

  /**
   * Get current session data (for saving)
   */
  getSessionData(): UnifiedSession {
    if (this.isV2) {
      const engineV2 = this.engine as FlowEngineV2;
      return engineV2.getSessionDocument();
    } else {
      const engineV1 = this.engine as FlowEngine;
      return engineV1.getSessionData();
    }
  }

  /**
   * Update session (for sync)
   */
  updateSession(session: UnifiedSession): void {
    this.session = session;
    
    if (this.isV2) {
      // Recreate engine with new session
      const sessionDoc = session as SessionDocument;
      const engineV2 = this.engine as FlowEngineV2;
      // Note: FlowEngineV2 doesn't have updateSession, so we'd need to recreate
      // For now, just update the internal reference
      (this.engine as any).sessionDocument = sessionDoc;
      (this.engine as any).flowMap = sessionDoc.flowMap;
    } else {
      const engineV1 = this.engine as FlowEngine;
      (engineV1 as any).session = session;
    }
  }

  /**
   * Check if session is V2 format
   */
  isV2Format(): boolean {
    return this.isV2;
  }

  /**
   * Migrate to V2 format
   */
  migrateToV2(sessionId?: string, userId?: string): SessionDocument {
    if (this.isV2) {
      return this.session as SessionDocument;
    }
    
    return migrateV1ToV2(this.session as SessionData, sessionId, userId);
  }

  /**
   * Set variable (for backward compatibility)
   */
  setVariable(key: string, value: any): void {
    if (this.isV2) {
      // For V2, we need to complete the input block instead
      // This is handled by completeInput method
      const engineV2 = this.engine as FlowEngineV2;
      (engineV2 as any).setVariableReady(key, value);
    } else {
      const engineV1 = this.engine as FlowEngine;
      engineV1.setVariable(key, value);
    }
  }

  /**
   * Get variable status (for backward compatibility)
   */
  getVariableStatus(key: string): any {
    if (this.isV2) {
      const engineV2 = this.engine as FlowEngineV2;
      const state = engineV2.getState();
      return state.variables[key];
    } else {
      const engineV1 = this.engine as FlowEngine;
      return engineV1.getVariableStatus(key);
    }
  }

  /**
   * Advance block index (for V1 compatibility)
   */
  advanceBlockIndex(): void {
    if (this.isV2) {
      // V2 doesn't need this - blocks are tracked via historySeq
      // But we can implement it if needed for backward compatibility
      console.warn('[UnifiedFlowEngine] advanceBlockIndex called on V2 engine - no-op');
      return;
    } else {
      const engineV1 = this.engine as FlowEngine;
      engineV1.advanceBlockIndex();
    }
  }

  /**
   * Get state (for backward compatibility - use getSessionData instead)
   */
  getState(): any {
    if (this.isV2) {
      const engineV2 = this.engine as FlowEngineV2;
      return engineV2.getState();
    } else {
      const engineV1 = this.engine as FlowEngine;
      return engineV1.getState();
    }
  }

  // Helper methods

  private findBlockByKey(blockKey: string, flowMap: any): any {
    for (const node of Object.values(flowMap.nodes)) {
      const block = (node as any).blocks.find((b: any) => b.key === blockKey);
      if (block) return block;
    }
    return null;
  }

  private historyEntryToBlock(entry: any, blockDef: any): Block {
    // Merge block definition with display snapshot
    const block: any = {
      ...blockDef,
      ...entry.displaySnapshot,
    };
    
    // Remove V2-specific fields
    delete block.key;
    delete block.displayName;
    delete block.dataDefs;
    delete block.exports;
    delete block.schemaVersion;
    
    return block as Block;
  }

  private displaySnapshotToBlock(blockDef: any, displaySnapshot: Record<string, unknown>): Block {
    // Merge block definition with display snapshot
    const block: any = {
      ...blockDef,
      ...displaySnapshot,
    };
    
    // Remove V2-specific fields
    delete block.key;
    delete block.displayName;
    delete block.dataDefs;
    delete block.exports;
    delete block.schemaVersion;
    
    return block as Block;
  }
}

/**
 * Migrate session if needed and create unified engine
 */
export function createUnifiedEngine(
  session: UnifiedSession,
  aiAction?: AIActionType,
  onHistoryEntryAdded?: (entry: any) => void,
  onHistoryEntryUpdated?: (entry: any) => void,
  autoMigrate: boolean = true
): UnifiedFlowEngine {
  let finalSession = session;
  
  // Auto-migrate V1 to V2 if enabled
  if (autoMigrate) {
    // Check if it's V1 format (has startNode/nodes but no flowMap)
    const isV1 = 'startNode' in session && 'nodes' in session && !('flowMap' in session);
    // Check if it's already V2 format
    const isV2 = 'version' in session && (session as any).version === 2;
    
    console.log('[UnifiedFlowEngine] Session check:', { isV1, isV2, hasStartNode: 'startNode' in session, hasFlowMap: 'flowMap' in session });
    
    if (isV1 && !isV2) {
      console.log('[UnifiedFlowEngine] Auto-migrating V1 session to V2');
      finalSession = migrateV1ToV2(session as SessionData) as UnifiedSession;
      console.log('[UnifiedFlowEngine] Migration complete, V2 format:', 'version' in finalSession && (finalSession as any).version === 2);
    }
  }
  
  return new UnifiedFlowEngine(
    finalSession,
    aiAction,
    onHistoryEntryAdded,
    onHistoryEntryUpdated
  );
}

