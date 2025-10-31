/**
 * Flow Engine V2 - Works with SessionDocument (FlowMap + FlowHistory)
 * 
 * Refactored per Ultimate-Structure.md:
 * - flowMap: Immutable blueprint (nodes with blocks that have keys)
 * - flowHistory: Append-only log of executed block instances
 * - Data cache: Reactive KV store maintaining arrays per data-id
 * - Status: pending | processing | active | complete | error
 * - Execution order per Ultimate-Structure.md FlowEngine section
 */

import { SessionDocument, FlowMap, FlowHistoryEntry, BlockDef, NodeDef, BlockType, DataItem } from '../types/schemas';
import { generateInstanceId, generateHistorySeq } from './idGenerator';
import { evaluateCondition } from './conditionEvaluator';
import { interpolateVariablesV2 } from './variableInterpolationV2';
import { getFlowType } from './blockMetadata';
import { DataAccessContext, extractActiveLoopContexts } from './dataAccess';
import { asyncAIService, VariableStatus, AITask } from './asyncAIService';
import { buildDataCacheFromHistory, DataCache, extractDataIdsFromString, getLatestData } from './dataCache';

export interface FlowEngineV2State {
  currentNodeKey: string; // node key in flowMap
  currentBlockIndex: number; // index within current node's blocks array
  callStack: string[]; // node keys for return transitions
  dataCache: DataCache; // Reactive KV store: Record<data-id, array of values>
}

export interface FlowEngineV2Result {
  historyEntry: FlowHistoryEntry | null; // The entry that was just written
  nextNodeKey: string | null;
  needsInput: boolean;
  waiting?: boolean;
  waitingOn?: string[];
}

export type AIActionType = (args: {
  prompt: string;
  inputData: string;
  variables: any;
  outputType: string;
}) => Promise<{ success: boolean; data?: any; error?: string }>;

export class FlowEngineV2 {
  private sessionDocument: SessionDocument;
  private flowMap: FlowMap;
  private state: FlowEngineV2State;
  private aiSubscriptions: Map<string, () => void> = new Map();
  private onHistoryEntryAdded?: (entry: FlowHistoryEntry) => void;
  private onHistoryEntryUpdated?: (entry: FlowHistoryEntry) => void;
  private aiAction?: AIActionType;
  private pendingDataIds: Set<string> = new Set();

  constructor(
    sessionDocument: SessionDocument,
    onHistoryEntryAdded?: (entry: FlowHistoryEntry) => void,
    onHistoryEntryUpdated?: (entry: FlowHistoryEntry) => void,
    aiAction?: AIActionType
  ) {
    // Deep copy sessionDocument to prevent mutations leaking across sessions
    // Critical: flowHistory must be a new array to prevent cross-session leaks
    this.sessionDocument = {
      ...sessionDocument,
      flowHistory: [...(sessionDocument.flowHistory || [])], // Deep copy array
      flowMap: sessionDocument.flowMap, // flowMap is immutable, but copy reference
      metadata: { ...sessionDocument.metadata },
    };
    this.flowMap = this.sessionDocument.flowMap;
    this.onHistoryEntryAdded = onHistoryEntryAdded;
    this.onHistoryEntryUpdated = onHistoryEntryUpdated;
    this.aiAction = aiAction;
    
    // Initialize asyncAIService if aiAction provided
    if (aiAction) {
      asyncAIService.init(aiAction);
    }
    
    // Build data cache from flow history
    const dataCache = buildDataCacheFromHistory(this.sessionDocument.flowHistory);
    
    // Initialize state from flowHistory (find last active/pending or resume from last complete)
    const lastEntry = this.findLastEntry();
    if (lastEntry && (lastEntry.status === 'active' || lastEntry.status === 'pending')) {
      // Resume from active/pending block
      this.state = this.reconstructStateFromHistory(lastEntry, dataCache);
    } else {
      // Start fresh or resume from start
      this.state = {
        currentNodeKey: this.flowMap.start,
        currentBlockIndex: 0,
        callStack: [],
        dataCache,
      };
    }
  }

  /**
   * Find the last entry in flowHistory
   */
  private findLastEntry(): FlowHistoryEntry | null {
    if (this.sessionDocument.flowHistory.length === 0) return null;
    // Sort by historySeq to find the latest
    const sorted = [...this.sessionDocument.flowHistory].sort((a, b) => a.historySeq - b.historySeq);
    return sorted[sorted.length - 1];
  }

  /**
   * Reconstruct state from a history entry
   */
  private reconstructStateFromHistory(entry: FlowHistoryEntry, dataCache: DataCache): FlowEngineV2State {
    // Find the node that contains this block
    const nodeKey = this.findNodeKeyForBlock(entry.blockKey);
    if (!nodeKey) {
      throw new Error(`Cannot find node for block key: ${entry.blockKey}`);
    }

    // Find block index within node
    const node = this.flowMap.nodes[nodeKey];
    const blockIndex = node.blocks.findIndex(b => b.key === entry.blockKey);
    if (blockIndex === -1) {
      throw new Error(`Cannot find block index for block key: ${entry.blockKey}`);
    }

    return {
      currentNodeKey: nodeKey,
      currentBlockIndex: blockIndex + 1, // Move to next block after the active/pending one
      callStack: [], // TODO: Extract from history if stored
      dataCache,
    };
  }

  /**
   * Find node key that contains a block key
   */
  private findNodeKeyForBlock(blockKey: string): string | null {
    for (const [nodeKey, node] of Object.entries(this.flowMap.nodes)) {
      if (node.blocks.some(b => b.key === blockKey)) {
        return nodeKey;
      }
    }
    return null;
  }

  /**
   * Rebuild data cache from flow history (call when history changes)
   */
  private rebuildDataCache(): void {
    this.state.dataCache = buildDataCacheFromHistory(this.sessionDocument.flowHistory);
  }
  
  /**
   * Get data-id value from cache
   */
  private getDataId(dataId: string): unknown | unknown[] {
    return getLatestData(this.state.dataCache, dataId);
  }
  
  /**
   * Check if data-id exists and has values
   */
  private hasDataId(dataId: string): boolean {
    const array = this.state.dataCache[dataId];
    return array !== undefined && array.length > 0;
  }

  /**
   * Execute current block per Ultimate-Structure.md FlowEngine execution order
   */
  async executeCurrentBlock(): Promise<FlowEngineV2Result> {
    const node = this.flowMap.nodes[this.state.currentNodeKey];
    if (!node) {
      throw new Error(`Node not found: ${this.state.currentNodeKey}`);
    }

    if (this.state.currentBlockIndex >= node.blocks.length) {
      // All blocks processed, evaluate transition
      return this.handleTransition(node);
    }

    const block = node.blocks[this.state.currentBlockIndex];
    const flowType = getFlowType(block as any);
    
    // Step 1: Check flow-type
    if (flowType === 'AI') {
      // AI block: create entry as "processing", resolve dependencies, queue AI, move on
      return this.handleAIBlock(block);
    }
    
    // For display/input blocks, continue to step 2
    
    // Step 2: Check data dependencies
    const referencedDataIds = this.extractReferencedDataIds(block);
    const missingDataIds = referencedDataIds.filter(dataId => !this.hasDataId(dataId));
    
    if (missingDataIds.length > 0) {
      // Dependencies missing - create entry as "pending"
      const historyEntry = await this.createHistoryEntry(block, 'pending');
      this.appendHistoryEntry(historyEntry);
      
      return {
        historyEntry,
        nextNodeKey: this.state.currentNodeKey,
        needsInput: false,
        waiting: true,
        waitingOn: missingDataIds,
      };
    }
    
    // Step 3: All data ready - check if there's an existing pending entry for this block
    // If so, update it to active with new displaySnapshot. Otherwise create new entry.
    let historyEntry: FlowHistoryEntry;
    const existingPendingEntry = this.findLastPendingEntry(block.key);
    if (existingPendingEntry && existingPendingEntry.status === 'pending') {
      // Update existing pending entry to active with new displaySnapshot
      historyEntry = existingPendingEntry;
      historyEntry.status = 'active';
      historyEntry.startedAt = new Date().toISOString();
      // Rebuild displaySnapshot now that data is available
      historyEntry.displaySnapshot = this.createDisplaySnapshot(block, true);
      // Notify update
      if (this.onHistoryEntryUpdated) {
        this.onHistoryEntryUpdated(historyEntry);
      }
    } else {
      // Create new active entry
      historyEntry = await this.createHistoryEntry(block, 'active');
      this.appendHistoryEntry(historyEntry);
    }
    
    // Step 4: Check flow-type
    if (flowType === 'display') {
      // Background blocks auto-complete immediately (non-blocking)
      if ((block as any).type === 'background') {
        historyEntry.status = 'complete';
        historyEntry.endedAt = new Date().toISOString();
        if (this.onHistoryEntryUpdated) {
          this.onHistoryEntryUpdated(historyEntry);
        }
        // Advance to next block
        this.state.currentBlockIndex += 1;
        return {
          historyEntry,
          nextNodeKey: this.state.currentNodeKey,
          needsInput: false,
        };
      }
      // Other display blocks wait for Enter key press (handled by Player)
      return {
        historyEntry,
        nextNodeKey: this.state.currentNodeKey,
        needsInput: false,
      };
    } else if (flowType === 'input') {
      // Input: wait for user input (handled by Player)
      // Stay on same block until input is submitted
      return {
        historyEntry,
        nextNodeKey: this.state.currentNodeKey,
        needsInput: true,
      };
    }
    
    // Should not reach here
    throw new Error(`Unknown flow-type: ${flowType}`);
  }
  
  /**
   * Mark display block as complete (called when Enter is pressed)
   */
  async markDisplayBlockComplete(blockKey: string): Promise<FlowEngineV2Result> {
    // Find the last active entry for this block
    const lastEntry = this.findLastActiveEntry(blockKey);
    if (!lastEntry) {
      throw new Error(`No active entry found for block: ${blockKey}`);
    }

    // Update entry to complete
    lastEntry.status = 'complete';
    lastEntry.endedAt = new Date().toISOString();
    
    // Rebuild data cache
    this.rebuildDataCache();
    
    // Notify that entry was updated
    if (this.onHistoryEntryUpdated) {
      this.onHistoryEntryUpdated(lastEntry);
    }

    // Move to next block
    const nodeKey = this.findNodeKeyForBlock(blockKey);
    if (nodeKey) {
      const node = this.flowMap.nodes[nodeKey];
      const blockIndex = node.blocks.findIndex(b => b.key === blockKey);
      this.state.currentNodeKey = nodeKey;
      this.state.currentBlockIndex = blockIndex + 1;
    }

    return {
      historyEntry: lastEntry,
      nextNodeKey: this.state.currentNodeKey,
      needsInput: false,
    };
  }
  
  /**
   * Handle AI block per Ultimate-Structure.md
   */
  private async handleAIBlock(block: BlockDef): Promise<FlowEngineV2Result> {
    // Create entry as "processing"
    const historyEntry = await this.createHistoryEntry(block, 'processing');
    
    // Get data-id for writing (required for AI blocks)
    const dataId = (block as any)['data-id'];
    if (!dataId) {
      throw new Error(`AI block ${block.key} must have data-id field`);
    }
    
    // Resolve any ${data-id} in prompt/content
    const referencedDataIds = this.extractReferencedDataIds(block);
    const missingDataIds = referencedDataIds.filter(dataId => !this.hasDataId(dataId));
    
    if (missingDataIds.length > 0) {
      // Hold as "pending" (do not queue yet)
      historyEntry.status = 'pending';
      this.appendHistoryEntry(historyEntry);
      
      return {
        historyEntry,
        nextNodeKey: this.state.currentNodeKey,
        needsInput: false,
        waiting: true,
        waitingOn: missingDataIds,
      };
    }
    
    // All dependencies available - record entry and queue AI request
    try {
      // Append the processing entry so UI can reflect progress immediately
      this.appendHistoryEntry(historyEntry);
      
      await this.queueAIRequest(block, historyEntry, dataId);
      
      // Move onto next block
      this.state.currentBlockIndex++;
      
      return {
        historyEntry,
        nextNodeKey: this.state.currentNodeKey,
        needsInput: false,
      };
    } catch (error: any) {
      // Update entry to error
      historyEntry.status = 'error';
      historyEntry.endedAt = new Date().toISOString();
      historyEntry.error = {
        message: error.message || String(error),
        code: error.code,
        stack: error.stack,
      };
      
      this.appendHistoryEntry(historyEntry);
      
      return {
        historyEntry,
        nextNodeKey: null,
        needsInput: false,
      };
    }
  }
  
  /**
   * Extract data-ids referenced in block content/prompt
   */
  private extractReferencedDataIds(block: BlockDef): string[] {
    const dataIds = new Set<string>();
    
    // Extract from prompt/content fields
    const textFields = ['prompt', 'content', 'topText', 'mainText'];
    for (const field of textFields) {
      if ((block as any)[field]) {
        const ids = extractDataIdsFromString(String((block as any)[field]));
        ids.forEach(id => dataIds.add(id));
      }
    }
    
    // Extract from data-id-read field
    if ((block as any)['data-id-read']) {
      dataIds.add((block as any)['data-id-read']);
    }
    
    return Array.from(dataIds);
  }

  /**
   * Complete an input block (call when user submits input)
   */
  async completeInputBlock(blockKey: string, userResponse: string): Promise<FlowEngineV2Result> {
    // Find the last active entry for this block
    const lastEntry = this.findLastActiveEntry(blockKey);
    if (!lastEntry) {
      throw new Error(`No active entry found for block: ${blockKey}`);
    }

    try {
      const blockForLog = this.findBlockByKey(blockKey) as any;
      const dataIdForLog = blockForLog ? blockForLog['data-id'] : undefined;
      console.log('[INPUT][Complete] historySeq=%s block=%s dataId=%s userResponse=%o',
        lastEntry.historySeq,
        blockKey,
        dataIdForLog,
        userResponse
      );
    } catch {}

    // Update entry to complete
    lastEntry.status = 'complete';
    lastEntry.endedAt = new Date().toISOString();
    
    // Update displaySnapshot with response
    lastEntry.displaySnapshot.response = userResponse;
    
    // Add data item for user response
    const block = this.findBlockByKey(blockKey);
    
    // Get data-id (required for input blocks)
    const dataId = block ? ((block as any)['data-id']) : null;
    if (!dataId) {
      throw new Error(`Input block ${blockKey} must have data-id field`);
    }
    
    const dataFormat = (block as any).dataFormat as string | undefined;
    
    // Format the response based on dataFormat
    // Note: userResponse may already be formatted by processBulletPointsData in Player.tsx
    // If it's already an array or object, use it as-is. Otherwise, format it.
    let formattedValue: unknown = userResponse;
    
    if (block && block.type === 'text-input' && dataFormat) {
      // If userResponse is already a string, format it
      // If it's already formatted (array/object), use it as-is
      if (typeof userResponse === 'string') {
        // Import formatting function dynamically to avoid circular deps
        const { formatTextInput } = await import('./dataFormatting');
        formattedValue = formatTextInput(userResponse, dataFormat as any);
      } else {
        // Already formatted (array or object), use as-is
        formattedValue = userResponse;
      }
    } else if (block && block.type === 'select-card-stack') {
      // For select-card-stack, userResponse is already formatted JSON string of selected cards
      // We need to parse it and format according to dataFormat
      try {
        const selectedCards = JSON.parse(userResponse);
        if (Array.isArray(selectedCards)) {
          const { formatCardSelection } = await import('./dataFormatting');
          formattedValue = formatCardSelection(selectedCards, dataFormat as any);
        }
      } catch {
        // If parsing fails, use as-is
        formattedValue = userResponse;
      }
    }
    
    // Determine data type for storage
    let dataType: string = 'string';
    if (Array.isArray(formattedValue)) {
      dataType = 'json';
    } else if (typeof formattedValue === 'object' && formattedValue !== null) {
      dataType = 'json';
    }
    
    // Ensure data array exists
    if (!lastEntry.data) {
      lastEntry.data = [];
    }
    
    // Add data item with data-id field
    lastEntry.data.push({
      'data-id': dataId,
      value: formattedValue,
      type: dataType as any,
      source: 'user',
      createdAt: new Date().toISOString(),
    });
    
    // Rebuild data cache
    this.rebuildDataCache();

    // Notify that entry was updated
    if (this.onHistoryEntryUpdated) {
      this.onHistoryEntryUpdated(lastEntry);
    }

    // Find the node containing this block and move to next
    const nodeKey = this.findNodeKeyForBlock(blockKey);
    if (nodeKey) {
      const node = this.flowMap.nodes[nodeKey];
      const blockIndex = node.blocks.findIndex(b => b.key === blockKey);
      this.state.currentNodeKey = nodeKey;
      this.state.currentBlockIndex = blockIndex + 1;
    }

    return {
      historyEntry: lastEntry,
      nextNodeKey: this.state.currentNodeKey,
      needsInput: false,
    };
  }

  /**
   * Create a history entry for a block
   */
  private async createHistoryEntry(
    block: BlockDef,
    status: 'pending' | 'processing' | 'active' | 'complete' | 'error'
  ): Promise<FlowHistoryEntry> {
    const instanceId = generateInstanceId();
    const historySeq = generateHistorySeq();
    const now = new Date().toISOString();
    
    // Create display snapshot
    const displaySnapshot = this.createDisplaySnapshot(block, status === 'active' || status === 'pending');
    
    // Extract data items
    const dataItems = this.extractDataItems(block);
    
    const entry: FlowHistoryEntry = {
      instanceId,
      historySeq,
      blockKey: block.key,
      type: block.type as BlockType,
      startedAt: now,
      status,
      data: dataItems,
      displaySnapshot,
    };
    
    return entry;
  }

  /**
   * Create display snapshot for a block
   */
  private createDisplaySnapshot(block: BlockDef, inProgress: boolean): Record<string, unknown> {
    const snapshot: Record<string, unknown> = {};
    const flowHistory = this.sessionDocument.flowHistory;
    
    // Convert data cache to variables format for interpolation
    const variables = this.convertDataCacheToVariables();
    
    // Build data access context
    const context: DataAccessContext = {
      currentBlockKey: block.key,
      activeLoopContexts: extractActiveLoopContexts(flowHistory),
    };
    
    switch (block.type) {
      case 'text-input':
        snapshot.prompt = interpolateVariablesV2(block.prompt || '', {
          variables,
          flowHistory,
          context,
          currentBlockKey: block.key,
        });
        if (!inProgress) {
          // Completed - include response if available
          const dataId = (block as any)['data-id'];
          if (dataId) {
            const latest = this.resolveLatestValue(dataId);
            snapshot.response = this.valueToDisplayString(latest);
          }
        }
        break;
        
      case 'heading':
        snapshot.topText = interpolateVariablesV2(block.topText || '', {
          variables,
          flowHistory,
          context,
          currentBlockKey: block.key,
        });
        snapshot.renderedContent = interpolateVariablesV2(block.mainText || '', {
          variables,
          flowHistory,
          context,
          currentBlockKey: block.key,
        });
        break;
        
      case 'text':
        if (block.content) {
          // If content references a data-id that is currently being produced by a processing AI entry,
          // suppress rendering to avoid showing a previous value while the new value is pending.
          const referencedIds = extractDataIdsFromString(block.content as unknown as string);
          const hasProcessingDep = referencedIds.some((id) => this.findLatestProcessingAIEntryForDataId(id) !== null);
          if (hasProcessingDep) {
            snapshot.renderedContent = '';
          } else {
            snapshot.renderedContent = interpolateVariablesV2(block.content, {
              variables,
              flowHistory,
              context,
              currentBlockKey: block.key,
            });
          }
        } else {
          // If no content, check for data-id-read to read from data cache
          const dataIdRead = (block as any)['data-id-read'];
          if (dataIdRead) {
            // Suppress if latest value is pending to avoid showing prior value
            if (this.findLatestProcessingAIEntryForDataId(dataIdRead) !== null || this.pendingDataIds.has(dataIdRead)) {
              snapshot.renderedContent = '';
            } else {
              const latest = this.resolveLatestValue(dataIdRead);
              snapshot.renderedContent = this.valueToDisplayString(latest);
            }
          }
        }
        break;
        
      case 'background':
        snapshot.color = block.color;
        snapshot.image = block.image;
        break;
        
      case 'ai-process':
      case 'ai-branch':
        snapshot.prompt = interpolateVariablesV2(block.prompt || '', {
          variables,
          flowHistory,
          context,
          currentBlockKey: block.key,
        });
        if (!inProgress) {
          const dataId = (block as any)['data-id'];
          if (dataId) {
            const latest = this.resolveLatestValue(dataId);
            snapshot.response = this.valueToDisplayString(latest);
          }
        }
        break;
        
      case 'card-stack':
      case 'select-card-stack':
        const dataIdRead = (block as any)['data-id-read'];
        if (dataIdRead) {
          const latest = this.resolveLatestValue(dataIdRead);
          snapshot.data = Array.isArray(latest) ? latest : [];
        }
        if ((block as any).prompt) {
          snapshot.prompt = interpolateVariablesV2((block as any).prompt, {
            variables,
            flowHistory,
            context,
            currentBlockKey: block.key,
          });
        }
        break;
        
      case 'page':
        snapshot.pageId = block.pageId;
        snapshot.action = block.action;
        break;
    }
    
    return snapshot;
  }

  /**
   * Refresh display snapshots for entries that depend on a given data-id
   * Used to fix cases where a text block was created just before an AI value arrived
   */
  private refreshDependentSnapshots(updatedDataId: string): void {
    try {
      // Build a quick set of candidate entries that came after the last AI apply
      for (const entry of this.sessionDocument.flowHistory) {
        // Only refresh display-type blocks (text/headings) which render interpolated content
        if (entry.type !== 'text' && entry.type !== 'heading') continue;
        const block = this.findBlockByKey(entry.blockKey);
        if (!block) continue;
        const content: string | undefined = (block as any).content || (block as any).mainText;
        if (!content || typeof content !== 'string') continue;
        // If this block's content references the updated data-id, recompute snapshot
        const referenced = extractDataIdsFromString(content);
        if (!referenced.includes(updatedDataId)) continue;
        const inProgress = entry.status === 'active' || entry.status === 'pending';
        const newSnapshot = this.createDisplaySnapshot(block, inProgress);
        entry.displaySnapshot = newSnapshot;
        if (this.onHistoryEntryUpdated) {
          this.onHistoryEntryUpdated(entry);
        }
      }
    } catch {}
  }

  /**
   * Extract data items from block (for initializing history entry)
   */
  private extractDataItems(block: BlockDef): DataItem[] {
    const items: DataItem[] = [];
    
    // Data items are added when data is actually written (user input, AI response)
    // This method is for initializing empty data array
    return items;
  }

  /**
   * Resolve latest value for a data-id from cache
   */
  private resolveLatestValue(dataId: string): unknown {
    return getLatestData(this.state.dataCache, dataId);
  }

  /**
   * Convert arbitrary value to a displayable string (for renderedContent)
   */
  private valueToDisplayString(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string') return value;
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }


  /**
   * Handle transition to next node
   */
  private handleTransition(node: NodeDef): FlowEngineV2Result {
    const transition = node.next;
    
    switch (transition.type) {
      case 'jump':
        this.state.currentNodeKey = transition.target;
        this.state.currentBlockIndex = 0;
        return {
          historyEntry: null,
          nextNodeKey: transition.target,
          needsInput: false,
        };
        
      case 'conditional':
        const result = this.evaluateConditionalTransition(transition);
        this.state.currentNodeKey = result;
        this.state.currentBlockIndex = 0;
        return {
          historyEntry: null,
          nextNodeKey: result,
          needsInput: false,
        };
        
      case 'return':
        if (this.state.callStack.length === 0) {
          throw new Error('Cannot return: call stack is empty');
        }
        const returnNode = this.state.callStack.pop()!;
        this.state.currentNodeKey = returnNode;
        this.state.currentBlockIndex = 0;
        return {
          historyEntry: null,
          nextNodeKey: returnNode,
          needsInput: false,
        };
        
      case 'end':
        return {
          historyEntry: null,
          nextNodeKey: null,
          needsInput: false,
        };
    }
  }

  /**
   * Evaluate conditional transition using data cache
   */
  private evaluateConditionalTransition(transition: any): string {
    // Convert data cache to variables format for condition evaluation
    const variables = this.convertDataCacheToVariables();
    
    for (const condition of transition.conditions) {
      const result = evaluateCondition(condition.check, variables);
      if (result) {
        return condition.target;
      }
    }
    return transition.default || null;
  }

  private findBlockByKey(blockKey: string): BlockDef | null {
    for (const node of Object.values(this.flowMap.nodes)) {
      const block = node.blocks.find(b => b.key === blockKey);
      if (block) return block;
    }
    return null;
  }

  private findHistoryEntryByInstanceId(instanceId: string): FlowHistoryEntry | null {
    return this.sessionDocument.flowHistory.find(e => e.instanceId === instanceId) || null;
  }

  private findLastActiveEntry(blockKey: string): FlowHistoryEntry | null {
    for (let i = this.sessionDocument.flowHistory.length - 1; i >= 0; i--) {
      const entry = this.sessionDocument.flowHistory[i];
      if (entry.blockKey === blockKey && entry.status === 'active') {
        return entry;
      }
    }
    return null;
  }
  
  private findLastPendingEntry(blockKey: string): FlowHistoryEntry | null {
    for (let i = this.sessionDocument.flowHistory.length - 1; i >= 0; i--) {
      const entry = this.sessionDocument.flowHistory[i];
      if (entry.blockKey === blockKey && entry.status === 'pending') {
        return entry;
      }
    }
    return null;
  }
  
  /**
   * Find the latest processing AI entry that writes to the given data-id
   */
  private findLatestProcessingAIEntryForDataId(dataId: string): FlowHistoryEntry | null {
    for (let i = this.sessionDocument.flowHistory.length - 1; i >= 0; i--) {
      const entry = this.sessionDocument.flowHistory[i];
      if (entry.status !== 'processing') continue;
      // Look up block definition to see what data-id it writes
      const blockDef = this.findBlockByKey(entry.blockKey) as any;
      if (!blockDef) continue;
      if ((blockDef.type === 'ai-process' || blockDef.type === 'ai-branch') && blockDef['data-id'] === dataId) {
        return entry;
      }
    }
    return null;
  }
  
  /**
   * Queue AI request per Ultimate-Structure.md
   */
  private async queueAIRequest(block: BlockDef, historyEntry: FlowHistoryEntry, dataId: string): Promise<void> {
    if (block.type !== 'ai-process' && block.type !== 'ai-branch') {
      throw new Error(`Cannot queue AI for block type: ${block.type}`);
    }
    
    // Get data-id-read (input data)
    const dataIdRead = (block as any)['data-id-read'];
    
    // Interpolate prompt with data cache
    const flowHistory = this.sessionDocument.flowHistory;
    const context: DataAccessContext = {
      currentBlockKey: block.key,
      activeLoopContexts: extractActiveLoopContexts(flowHistory),
    };
    
    // Create variables map from data cache for interpolation
    const variables = this.convertDataCacheToVariables();
    
    const prompt = interpolateVariablesV2(block.prompt, {
      variables,
      flowHistory,
      context,
      currentBlockKey: block.key,
    });
    
    // Create AI task
    const outputTypeForTask: 'text' | 'json' = (block.type === 'ai-process' && (block as any).outputType) ? (block as any).outputType : 'text';
    const aiTask: AITask = {
      prompt,
      dataRead: dataIdRead || '',
      dataWrite: dataId,
      outputType: outputTypeForTask,
      correlationHistorySeq: historyEntry.historySeq,
      sessionToken: (Math.random().toString(36).slice(2)), // Placeholder; Async service will overwrite
    };
    
    // Debug: log what we're about to enqueue for AI
    try {
      const variablesForDebug = this.convertDataCacheToVariables('all');
      const inputSnapshot = dataIdRead ? variablesForDebug[dataIdRead] : undefined;
      // Keep prompt short in logs to avoid noise
      const promptPreview = typeof prompt === 'string' ? (prompt.length > 240 ? prompt.slice(0, 240) + '...' : prompt) : String(prompt);
      console.log('[AI][Queue] historySeq=%s block=%s dataWrite=%s dataRead=%s inputSnapshot=%o promptPreview=%s at=%s',
        historyEntry.historySeq,
        block.key,
        dataId,
        dataIdRead || '',
        inputSnapshot,
        promptPreview,
        new Date().toISOString()
      );
    } catch {}

    // Update history entry with AI metadata
    historyEntry.aiMetadata = {
      model: 'gpt-4', // TODO: Get from config
      temperature: block.type === 'ai-branch' ? 0.3 : 0.7, // Lower for classification
      actualPrompt: prompt, // Store the actual interpolated prompt that was sent to AI
    };
    
    // Entry already appended in handleAIBlock, don't append again
    
    // Subscribe to variable updates (via asyncAIService - still uses VariableStatus internally)
    if (!this.aiSubscriptions.has(dataId)) {
      const unsubscribe = asyncAIService.subscribeToVariable(dataId, (status) => {
        if (status.status === 'ready') {
          // Require exact entry match via correlation id; drop if not found
          let entry: FlowHistoryEntry | null = null;
          const targetSeq = (status.aiTask as any)?.correlationHistorySeq;
          if (targetSeq !== undefined) {
            entry = this.sessionDocument.flowHistory.find(e => e.historySeq === targetSeq) || null;
          }
          if (!entry) {
            try { console.log('[AI][ApplyDrop] No matching entry for correlation, dropping update for dataId=%s', dataId); } catch {}
            return;
          }
          if (entry && entry.status === 'processing') {
            console.log('[AI][Apply] Completing entry historySeq=%s dataId=%s value=%o', entry.historySeq, dataId, status.value);
            entry.status = 'complete';
            entry.endedAt = new Date().toISOString();
            entry.displaySnapshot.response = status.value;
            
            // Add data item with data-id
            entry.data.push({
              'data-id': dataId,
              value: status.value,
              type: this.inferDataType(status.value),
              source: 'ai',
              createdAt: new Date().toISOString(),
            });
            
            // Rebuild data cache
            this.rebuildDataCache();
            // Clear pending marker BEFORE refreshing snapshots so latest is visible
            this.pendingDataIds.delete(dataId);
            
            // Notify update
            if (this.onHistoryEntryUpdated) {
              this.onHistoryEntryUpdated(entry);
            }

            // Refresh dependent snapshots that reference this data-id
            this.refreshDependentSnapshots(dataId);
          }
        } else if (status.status === 'error') {
          let entry: FlowHistoryEntry | null = null;
          const targetSeq = (status.aiTask as any)?.correlationHistorySeq;
          if (targetSeq !== undefined) {
            entry = this.sessionDocument.flowHistory.find(e => e.historySeq === targetSeq) || null;
          }
          if (!entry) {
            try { console.log('[AI][ApplyDrop] No matching entry for correlation (error), dropping for dataId=%s', dataId); } catch {}
            return;
          }
          if (entry && entry.status === 'processing') {
            console.log('[AI][Apply] Error for entry historySeq=%s dataId=%s error=%o', entry.historySeq, dataId, status.value);
            entry.status = 'error';
            entry.endedAt = new Date().toISOString();
            entry.error = {
              message: String(status.value),
            };
            
            // Clear pending marker BEFORE notifying/refreshing on error
            this.pendingDataIds.delete(dataId);
            if (this.onHistoryEntryUpdated) {
              this.onHistoryEntryUpdated(entry);
            }
          }
        }
      });
      
      this.aiSubscriptions.set(dataId, unsubscribe);
    }
    
    // Mark data-id as pending for latest value
    this.pendingDataIds.add(dataId);

    // Queue AI task (convert data cache to variables for asyncAIService compatibility)
    // For AI processing, pass full arrays so data-id-read inputs can include all instances
    const variablesForAI = this.convertDataCacheToVariables('all');
    await asyncAIService.queueAITask(aiTask, variablesForAI);
  }
  
  /**
   * Convert data cache to variables format (for backward compatibility with asyncAIService)
   */
  private convertDataCacheToVariables(mode: 'latest' | 'all' = 'latest'): Record<string, any> {
    const variables: Record<string, any> = {};
    for (const [dataId, array] of Object.entries(this.state.dataCache)) {
      if (array.length === 0) continue;
      if (mode === 'all') {
        variables[dataId] = array;
      } else {
        if (this.pendingDataIds.has(dataId)) {
          // Skip exposing latest while a pending instance is in-flight
          continue;
        }
        variables[dataId] = array[array.length - 1];
      }
    }
    return variables;
  }

  private inferDataType(value: unknown): 'string' | 'number' | 'boolean' | 'json' | 'file' | 'ref' {
    if (typeof value === 'string') return 'string';
    if (typeof value === 'number') return 'number';
    if (typeof value === 'boolean') return 'boolean';
    if (Array.isArray(value) || (typeof value === 'object' && value !== null)) return 'json';
    return 'string';
  }

  private inferDataSource(blockType: string): 'user' | 'ai' | 'system' | 'runtime' {
    if (blockType === 'text-input' || blockType === 'select-card-stack') return 'user';
    if (blockType === 'ai-process' || blockType === 'ai-branch') return 'ai';
    return 'system';
  }

  /**
   * Append history entry (and notify callback)
   */
  private appendHistoryEntry(entry: FlowHistoryEntry): void {
    try {
      console.log('[HIST][Append] historySeq=%s block=%s status=%s at=%s', entry.historySeq, entry.blockKey, entry.status, new Date().toISOString());
    } catch {}
    this.sessionDocument.flowHistory.push(entry);
    if (this.onHistoryEntryAdded) {
      this.onHistoryEntryAdded(entry);
    }
  }

  /**
   * Get current session document
   */
  getSessionDocument(): SessionDocument {
    return this.sessionDocument;
  }

  /**
   * Get current state
   */
  getState(): FlowEngineV2State {
    return { ...this.state };
  }
}

