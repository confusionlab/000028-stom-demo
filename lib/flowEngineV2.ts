/**
 * Flow Engine V2 - Works with SessionDocument (FlowMap + FlowHistory)
 * 
 * This is a new engine that uses the refactored data model:
 * - flowMap: Immutable blueprint (nodes with blocks that have keys)
 * - flowHistory: Append-only log of executed block instances
 * - Writes history entries immediately as blocks execute
 * - Uses block keys instead of nodeId:blockIndex
 */

import { SessionDocument, FlowMap, FlowHistoryEntry, BlockDef, NodeDef, BlockType, DataItem } from '../types/schemas';
import { generateInstanceId, generateHistorySeq, generateLoopContextId } from './idGenerator';
import { evaluateCondition } from './conditionEvaluator';
import { interpolateVariablesV2 } from './variableInterpolationV2';
import { requiresUserInput as blockRequiresInput } from './blockMetadata';
import { DataAccessContext, extractActiveLoopContexts } from './dataAccess';
import { asyncAIService, VariableStatus, AITask } from './asyncAIService';

export interface FlowEngineV2State {
  currentNodeKey: string; // node key in flowMap
  currentBlockIndex: number; // index within current node's blocks array
  callStack: string[]; // node keys for return transitions
  loopStates: Record<string, { iterations: number; targetNodeKey: string; loopContextId: string }>;
  variables: Record<string, VariableStatus>; // Runtime variables (for backward compatibility during transition)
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
    
    // Initialize state from flowHistory (find last in_progress or resume from last completed)
    const lastEntry = this.findLastEntry();
    if (lastEntry && lastEntry.status === 'in_progress') {
      // Resume from in_progress block
      this.state = this.reconstructStateFromHistory(lastEntry);
    } else {
      // Start fresh or resume from start
      this.state = {
        currentNodeKey: this.flowMap.start,
        currentBlockIndex: 0,
        callStack: [],
        loopStates: {},
        variables: this.extractVariablesFromHistory(),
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
  private reconstructStateFromHistory(entry: FlowHistoryEntry): FlowEngineV2State {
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
      currentBlockIndex: blockIndex,
      callStack: [], // TODO: Extract from history if stored
      loopStates: {}, // TODO: Extract from history if stored
      variables: this.extractVariablesFromHistory(),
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
   * Extract variables from flowHistory data items
   */
  private extractVariablesFromHistory(): Record<string, VariableStatus> {
    const variables: Record<string, VariableStatus> = {};
    
    // Aggregate latest values from history, tracking entry status
    const latestValues = new Map<string, { value: any; status: 'pending' | 'ready' | 'error' }>();
    for (const entry of this.sessionDocument.flowHistory) {
      // Determine status based on entry status
      let entryStatus: 'pending' | 'ready' | 'error' = 'ready';
      if (entry.status === 'in_progress') {
        entryStatus = 'pending';
      } else if (entry.status === 'error') {
        entryStatus = 'error';
      }
      
      for (const dataItem of entry.data) {
        if (dataItem.source === 'user' || dataItem.source === 'ai') {
          // Track latest status per variable (later entries overwrite earlier ones)
          latestValues.set(dataItem.name, {
            value: dataItem.value,
            status: entryStatus,
          });
        }
      }
    }
    
    // Convert to VariableStatus format
    for (const [name, { value, status }] of latestValues) {
      variables[name] = {
        value,
        status,
      };
    }
    
    return variables;
  }

  /**
   * Execute current block and write to flowHistory immediately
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
    
    // Create history entry immediately (write-first approach)
    const historyEntry = await this.createHistoryEntry(block, 'in_progress');
    
    // Execute block logic
    if (blockRequiresInput(block)) {
      // Input block - wait for user input
      // History entry already created with in_progress status
      this.appendHistoryEntry(historyEntry);
      return {
        historyEntry,
        nextNodeKey: this.state.currentNodeKey, // Stay on same node
        needsInput: true,
      };
    }

    // Non-input block - execute immediately
    try {
      await this.executeBlockLogic(block, historyEntry);
      
      // Validate snapshot completeness before marking as completed
      this.validateSnapshotComplete(block, historyEntry.displaySnapshot as Record<string, unknown>, true);
      
      // Update history entry to completed
      historyEntry.status = 'completed';
      historyEntry.endedAt = new Date().toISOString();
      
      this.appendHistoryEntry(historyEntry);
      
      // Move to next block
      this.state.currentBlockIndex++;
      
      return {
        historyEntry,
        nextNodeKey: this.state.currentNodeKey,
        needsInput: false,
      };
    } catch (error: any) {
      // Update history entry to error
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
   * Complete an input block (call when user submits input)
   */
  async completeInputBlock(blockKey: string, userResponse: string): Promise<FlowEngineV2Result> {
    // Find the last in_progress entry for this block
    const lastEntry = this.findLastInProgressEntry(blockKey);
    if (!lastEntry) {
      throw new Error(`No in_progress entry found for block: ${blockKey}`);
    }

    // Update displaySnapshot with response
    lastEntry.displaySnapshot.response = userResponse;
    
    // Add data item for user response
    const block = this.findBlockByKey(blockKey);
    
    // Validate snapshot completeness before marking as completed
    if (block) {
      this.validateSnapshotComplete(block, lastEntry.displaySnapshot as Record<string, unknown>, true);
    }
    
    // Update entry to completed
    lastEntry.status = 'completed';
    lastEntry.endedAt = new Date().toISOString();
    console.log('[FlowEngineV2] completeInputBlock - block lookup:', {
      blockKey,
      blockFound: !!block,
      blockType: block?.type,
      hasDataWrite: block ? 'dataWrite' in block : false,
      dataWriteValue: block && 'dataWrite' in block ? (block as any).dataWrite : undefined,
      blockKeys: block ? Object.keys(block) : [],
      allBlockKeys: Object.values(this.flowMap.nodes).flatMap(n => n.blocks.map(b => b.key)),
    });
    
    let dataWrite: string | null = null;
    // Use dataWrite field (V2 only, no backward compatibility)
    if (block && 'dataWrite' in block && (block as any).dataWrite) {
      dataWrite = (block as any).dataWrite as string;
      const dataFormat = (block as any).dataFormat as string | undefined;
      
      // Format the response based on dataFormat
      // Note: userResponse may already be formatted by processBulletPointsData in Player.tsx
      // If it's already an array or object, use it as-is. Otherwise, format it.
      let formattedValue: unknown = userResponse;
      
      if (block.type === 'text-input' && dataFormat) {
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
      } else if (block.type === 'select-card-stack') {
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
      
      lastEntry.data.push({
        name: dataWrite,
        value: formattedValue,
        type: dataType as any,
        source: 'user',
        createdAt: new Date().toISOString(),
      });
      
      console.log('[FlowEngineV2] Added data item to entry:', {
        blockKey,
        dataWrite,
        formattedValue,
        entryDataLength: lastEntry.data.length,
        entryData: lastEntry.data,
      });
      
      // Update runtime variables
      this.state.variables[dataWrite] = {
        value: formattedValue,
        status: 'ready',
      };
    }

    // Refresh all variables from history to ensure consistency
    // This ensures that any variables that might have been updated are properly synced
    this.state.variables = this.extractVariablesFromHistory();
    
    console.log('[FlowEngineV2] After completeInputBlock - refreshed variables:', {
      dataWrite,
      allVariables: Object.keys(this.state.variables),
      variableStatus: dataWrite ? this.state.variables[dataWrite] : null,
    });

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
    status: 'in_progress' | 'completed' | 'error' | 'skipped'
  ): Promise<FlowHistoryEntry> {
    const instanceId = generateInstanceId();
    const historySeq = generateHistorySeq();
    const now = new Date().toISOString();
    
    // Get loop context if in a loop
    const loopState = this.getCurrentLoopState();
    
    // Create display snapshot
    const displaySnapshot = this.createDisplaySnapshot(block, status === 'in_progress');
    
    // Extract data items
    const dataItems = this.extractDataItems(block);
    
    const entry: FlowHistoryEntry = {
      instanceId,
      historySeq,
      blockKey: block.key,
      type: block.type as BlockType,
      startedAt: now,
      status,
      loopContextId: loopState?.loopContextId,
      iteration: loopState ? loopState.iterations : undefined,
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
    const variables = this.state.variables;
    const flowHistory = this.sessionDocument.flowHistory;
    console.log('[FlowEngineV2:createDisplaySnapshot] begin', {
      blockKey: (block as any).key,
      type: block.type,
      inProgress,
    });
    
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
          if (block.dataWrite) {
            const latest = this.resolveLatestValue(block.dataWrite);
            snapshot.response = this.valueToDisplayString(latest);
            console.log('[FlowEngineV2:createDisplaySnapshot] text-input response', {
              blockKey: block.key,
              dataWrite: block.dataWrite,
              latestType: typeof latest,
              hasValue: latest !== undefined && latest !== null,
              responsePreview: typeof snapshot.response === 'string' ? (snapshot.response as string).slice(0, 120) : snapshot.response,
            });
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
          snapshot.renderedContent = interpolateVariablesV2(block.content, {
            variables,
            flowHistory,
            context,
            currentBlockKey: block.key,
          });
          console.log('[FlowEngineV2:createDisplaySnapshot] text static content', {
            blockKey: block.key,
            preview: typeof snapshot.renderedContent === 'string' ? (snapshot.renderedContent as string).slice(0, 120) : snapshot.renderedContent,
          });
        } else if (block.dataRead) {
          // Resolve from current variables, with fallback to latest value in history
          const latest = this.resolveLatestValue(block.dataRead);
          snapshot.renderedContent = this.valueToDisplayString(latest);
          console.log('[FlowEngineV2:createDisplaySnapshot] text dataRead', {
            blockKey: block.key,
            dataRead: block.dataRead,
            latestType: typeof latest,
            hasValue: latest !== undefined && latest !== null,
            renderedPreview: typeof snapshot.renderedContent === 'string' ? (snapshot.renderedContent as string).slice(0, 120) : snapshot.renderedContent,
          });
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
        if (!inProgress && 'dataWrite' in block) {
          const latest = this.resolveLatestValue(block.dataWrite as string);
          snapshot.response = this.valueToDisplayString(latest);
          console.log('[FlowEngineV2:createDisplaySnapshot] ai response', {
            blockKey: block.key,
            dataWrite: (block as any).dataWrite,
            latestType: typeof latest,
            hasValue: latest !== undefined && latest !== null,
            responsePreview: typeof snapshot.response === 'string' ? (snapshot.response as string).slice(0, 120) : snapshot.response,
          });
        }
        break;
        
      case 'card-stack':
      case 'select-card-stack':
        if ('dataRead' in block && block.dataRead) {
          const latest = this.resolveLatestValue(block.dataRead);
          snapshot.data = Array.isArray(latest) ? latest : [];
          console.log('[FlowEngineV2:createDisplaySnapshot] cards data', {
            blockKey: block.key,
            dataRead: block.dataRead,
            isArray: Array.isArray(latest),
            length: Array.isArray(latest) ? (latest as any[]).length : 0,
          });
        }
        if ('prompt' in block && block.prompt) {
          snapshot.prompt = interpolateVariablesV2(block.prompt, {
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
   * Extract data items from block
   */
  private extractDataItems(block: BlockDef): DataItem[] {
    const items: DataItem[] = [];
    const variables = this.state.variables;
    
    // Handle dataRead (for reading variables)
    if ('dataRead' in block && typeof block.dataRead === 'string') {
      const value = variables[block.dataRead];
      if (value !== undefined) {
        items.push({
          name: block.dataRead,
          value: value.value,
          type: this.inferDataType(value.value),
          source: this.inferDataSource(block.type),
          createdAt: new Date().toISOString(),
        });
      }
    }
    
    return items;
  }

  /**
   * Execute block logic (non-input blocks)
   */
  private async executeBlockLogic(block: BlockDef, historyEntry: FlowHistoryEntry): Promise<void> {
    // Set loop context if in a loop
    const loopState = this.getCurrentLoopState();
    if (loopState) {
      historyEntry.loopContextId = loopState.loopContextId;
      historyEntry.iteration = loopState.iterations;
    }
    
    switch (block.type) {
      case 'ai-process':
        await this.processAIBlock(block, historyEntry);
        break;
      case 'ai-branch':
        await this.processAIBranchBlock(block, historyEntry);
        break;
      // Other block types don't need async processing
      default:
        break;
    }
  }

  /**
   * Get current loop state (if we're in a loop)
   */
  private getCurrentLoopState(): { loopContextId: string; iterations: number } | null {
    // Find the most recent loop state (innermost)
    const loopKeys = Object.keys(this.state.loopStates);
    if (loopKeys.length === 0) return null;
    
    // Get the last loop state (most recent)
    const lastKey = loopKeys[loopKeys.length - 1];
    const loopState = this.state.loopStates[lastKey];
    
    return {
      loopContextId: loopState.loopContextId,
      iterations: loopState.iterations,
    };
  }

  /**
   * Resolve latest value for a data name from variables or history
   */
  private resolveLatestValue(name: string): unknown {
    const status = this.state.variables[name];
    if (status && 'value' in status) {
      console.log('[FlowEngineV2:resolveLatestValue] from variables', { name, hasValue: status.value !== undefined && status.value !== null });
      return status.value;
    }
    // Fallback: search flowHistory from latest to earliest
    for (let i = this.sessionDocument.flowHistory.length - 1; i >= 0; i--) {
      const entry = this.sessionDocument.flowHistory[i];
      if (!entry || !Array.isArray(entry.data)) continue;
      for (let j = entry.data.length - 1; j >= 0; j--) {
        const item = entry.data[j] as any;
        if (item && item.name === name) {
          console.log('[FlowEngineV2:resolveLatestValue] from history', { name, historySeq: entry.historySeq });
          return item.value;
        }
      }
    }
    console.warn('[FlowEngineV2:resolveLatestValue] not found', { name });
    return undefined;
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
   * Validate that displaySnapshot is complete for a block type when status is completed
   * Ensures snapshot contains all required fields per block type before marking as completed
   */
  private validateSnapshotComplete(block: BlockDef, snapshot: Record<string, unknown>, isCompleted: boolean): void {
    if (!isCompleted) return; // Only validate when completed
    
    switch (block.type) {
      case 'text':
        if (!snapshot.renderedContent && !block.content && block.dataRead) {
          // If text block reads data, ensure renderedContent is present
          if (!snapshot.renderedContent) {
            console.warn(`[FlowEngineV2] Incomplete snapshot for text block ${block.key}: missing renderedContent`);
          }
        }
        break;
      case 'heading':
        if (!snapshot.renderedContent) {
          console.warn(`[FlowEngineV2] Incomplete snapshot for heading block ${block.key}: missing renderedContent`);
        }
        break;
      case 'text-input':
        if (!snapshot.prompt) {
          console.warn(`[FlowEngineV2] Incomplete snapshot for text-input block ${block.key}: missing prompt`);
        }
        if (!snapshot.response) {
          console.warn(`[FlowEngineV2] Incomplete snapshot for text-input block ${block.key}: missing response (completed)`);
        }
        break;
      case 'ai-process':
      case 'ai-branch':
        if (!snapshot.prompt) {
          console.warn(`[FlowEngineV2] Incomplete snapshot for ai block ${block.key}: missing prompt`);
        }
        if (!snapshot.response && !snapshot.renderedContent) {
          console.warn(`[FlowEngineV2] Incomplete snapshot for ai block ${block.key}: missing response/renderedContent (completed)`);
        }
        break;
      case 'card-stack':
      case 'select-card-stack':
        // Cards may not have data if nothing selected yet - this is OK for in_progress
        break;
    }
  }

  /**
   * Process AI block
   */
  private async processAIBlock(block: BlockDef, historyEntry: FlowHistoryEntry): Promise<void> {
    if (block.type !== 'ai-process') return;
    
    const inputDataStatus = this.state.variables[block.dataRead];
    console.log('[FlowEngineV2] processAIBlock - checking variable:', {
      dataRead: block.dataRead,
      inputDataStatus,
      allVariables: Object.keys(this.state.variables),
      variablesState: this.state.variables,
    });
    
    if (!inputDataStatus || inputDataStatus.status !== 'ready') {
      throw new Error(`Variable ${block.dataRead} not ready for AI processing`);
    }

    // Set output variable as pending
    this.setVariablePending(block.dataWrite);
    
    // Interpolate prompt with variables
    const flowHistory = this.sessionDocument.flowHistory;
    const context: DataAccessContext = {
      currentBlockKey: block.key,
      activeLoopContexts: extractActiveLoopContexts(flowHistory),
    };
    
    const prompt = interpolateVariablesV2(block.prompt, {
      variables: this.convertVariablesToLegacy(this.state.variables),
      flowHistory,
      context,
      currentBlockKey: block.key,
    });
    
    // Create AI task
    const aiTask: AITask = {
      prompt,
      dataRead: block.dataRead,
      dataWrite: block.dataWrite,
      outputType: block.outputType || 'text',
    };
    
    // Update history entry with AI metadata
    historyEntry.aiMetadata = {
      model: 'gpt-4', // TODO: Get from config
      temperature: 0.7, // TODO: Get from config
      // seed, tokensUsed, responseId will be updated when AI completes
    };
    
    // Subscribe to variable updates (only once per variable)
    if (!this.aiSubscriptions.has(block.dataWrite)) {
      const unsubscribe = asyncAIService.subscribeToVariable(block.dataWrite, (status) => {
        if (status.status === 'ready') {
          this.setVariableReady(block.dataWrite, status.value);
          
          // Update history entry
          const entry = this.findHistoryEntryByInstanceId(historyEntry.instanceId);
          if (entry) {
            entry.displaySnapshot.response = status.value;
            
            // Validate snapshot completeness before marking as completed
            this.validateSnapshotComplete(block, entry.displaySnapshot as Record<string, unknown>, true);
            
            entry.status = 'completed';
            entry.endedAt = new Date().toISOString();
            
            // Add data item
            entry.data.push({
              name: block.dataWrite,
              value: status.value,
              type: this.inferDataType(status.value),
              source: 'ai',
              createdAt: new Date().toISOString(),
            });
            
            // Update AI metadata if available
            if (status.aiTask) {
              // TODO: Extract metadata from AI response
              // entry.aiMetadata.tokensUsed = ...
              // entry.aiMetadata.responseId = ...
            }
            
            // Notify update
            if (this.onHistoryEntryUpdated) {
              this.onHistoryEntryUpdated(entry);
            }
          }
        } else if (status.status === 'error') {
          this.setVariableError(block.dataWrite, String(status.value));
          
          // Update history entry
          const entry = this.findHistoryEntryByInstanceId(historyEntry.instanceId);
          if (entry) {
            entry.status = 'error';
            entry.endedAt = new Date().toISOString();
            entry.error = {
              message: String(status.value),
            };
            
            if (this.onHistoryEntryUpdated) {
              this.onHistoryEntryUpdated(entry);
            }
          }
        } else if (status.status === 'pending') {
          this.setVariablePending(block.dataWrite, status.aiTask);
        }
      });
      
      this.aiSubscriptions.set(block.dataWrite, unsubscribe);
    }
    
    // Queue AI task
    const legacyVariables = this.convertVariablesToLegacy(this.state.variables);
    await asyncAIService.queueAITask(aiTask, legacyVariables);
  }

  /**
   * Process AI branch block
   */
  private async processAIBranchBlock(block: BlockDef, historyEntry: FlowHistoryEntry): Promise<void> {
    if (block.type !== 'ai-branch') return;
    
    const inputDataStatus = this.state.variables[block.dataRead];
    if (!inputDataStatus || inputDataStatus.status !== 'ready') {
      throw new Error(`Variable ${block.dataRead} not ready for AI branch processing`);
    }

    // Set output variable as pending
    this.setVariablePending(block.dataWrite);
    
    // Interpolate prompt with variables
    const flowHistory = this.sessionDocument.flowHistory;
    const context: DataAccessContext = {
      currentBlockKey: block.key,
      activeLoopContexts: extractActiveLoopContexts(flowHistory),
    };
    
    const prompt = interpolateVariablesV2(block.prompt, {
      variables: this.convertVariablesToLegacy(this.state.variables),
      flowHistory,
      context,
      currentBlockKey: block.key,
    });
    
    // Create AI task (classification)
    const aiTask: AITask = {
      prompt,
      dataRead: block.dataRead,
      dataWrite: block.dataWrite,
      outputType: 'json', // AI branch uses classification
    };
    
    // Update history entry with AI metadata
    historyEntry.aiMetadata = {
      model: 'gpt-4', // TODO: Get from config
      temperature: 0.3, // Lower temperature for classification
    };
    
    // Subscribe to variable updates
    if (!this.aiSubscriptions.has(block.dataWrite)) {
      const unsubscribe = asyncAIService.subscribeToVariable(block.dataWrite, (status) => {
        if (status.status === 'ready') {
          this.setVariableReady(block.dataWrite, status.value);
          
          // Update history entry
          const entry = this.findHistoryEntryByInstanceId(historyEntry.instanceId);
          if (entry) {
            entry.displaySnapshot.response = status.value;
            
            // Validate snapshot completeness before marking as completed
            this.validateSnapshotComplete(block, entry.displaySnapshot as Record<string, unknown>, true);
            
            entry.status = 'completed';
            entry.endedAt = new Date().toISOString();
            
            // Add data item
            entry.data.push({
              name: block.dataWrite,
              value: status.value,
              type: this.inferDataType(status.value),
              source: 'ai',
              createdAt: new Date().toISOString(),
            });
            
            // Record decision for deterministic replay
            entry.decision = {
              result: true, // Classification succeeded
              branch: String(status.value), // The classification result
            };
            
            if (this.onHistoryEntryUpdated) {
              this.onHistoryEntryUpdated(entry);
            }
          }
        } else if (status.status === 'error') {
          this.setVariableError(block.dataWrite, String(status.value));
          
          const entry = this.findHistoryEntryByInstanceId(historyEntry.instanceId);
          if (entry) {
            entry.status = 'error';
            entry.endedAt = new Date().toISOString();
            entry.error = {
              message: String(status.value),
            };
            
            if (this.onHistoryEntryUpdated) {
              this.onHistoryEntryUpdated(entry);
            }
          }
        } else if (status.status === 'pending') {
          this.setVariablePending(block.dataWrite, status.aiTask);
        }
      });
      
      this.aiSubscriptions.set(block.dataWrite, unsubscribe);
    }
    
    // Queue AI task
    const legacyVariables = this.convertVariablesToLegacy(this.state.variables);
    await asyncAIService.queueAITask(aiTask, legacyVariables);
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
        
      case 'loop':
        return this.handleLoopTransition(transition);
        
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
   * Evaluate conditional transition
   */
  private evaluateConditionalTransition(transition: any): string {
    for (const condition of transition.conditions) {
      const result = evaluateCondition(condition.check, this.state.variables);
      if (result) {
        return condition.target;
      }
    }
    return transition.default || null;
  }

  /**
   * Handle loop transition
   */
  private handleLoopTransition(transition: any): FlowEngineV2Result {
    const loopKey = `${this.state.currentNodeKey}_${transition.target}`;
    let loopState = this.state.loopStates[loopKey];

    if (!loopState) {
      // Initialize loop
      loopState = {
        iterations: 0,
        targetNodeKey: transition.target,
        loopContextId: generateLoopContextId(),
      };
      this.state.loopStates[loopKey] = loopState;
    }

    // Check exit condition
    const shouldExit = evaluateCondition(transition.exitCondition, this.state.variables);
    
    if (shouldExit || loopState.iterations >= transition.maxIterations - 1) {
      // Exit loop
      delete this.state.loopStates[loopKey];
      this.state.currentNodeKey = transition.onExit;
      this.state.currentBlockIndex = 0;
      return {
        historyEntry: null,
        nextNodeKey: transition.onExit,
        needsInput: false,
      };
    }

    // Continue loop
    loopState.iterations++;
    this.state.currentNodeKey = transition.target;
    this.state.currentBlockIndex = 0;
    return {
      historyEntry: null,
      nextNodeKey: transition.target,
      needsInput: false,
    };
  }

  /**
   * Helper methods
   */
  private setVariablePending(key: string, aiTask?: AITask): void {
    this.state.variables[key] = {
      value: null,
      status: 'pending',
      aiTask,
    };
  }

  private setVariableReady(key: string, value: any): void {
    this.state.variables[key] = {
      value,
      status: 'ready',
    };
  }

  private setVariableError(key: string, error: string): void {
    this.state.variables[key] = {
      value: error,
      status: 'error',
    };
  }

  private convertVariablesToLegacy(variables: Record<string, VariableStatus>): Record<string, any> {
    const legacy: Record<string, any> = {};
    for (const [key, status] of Object.entries(variables)) {
      legacy[key] = status.value;
    }
    return legacy;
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

  private findLastInProgressEntry(blockKey: string): FlowHistoryEntry | null {
    for (let i = this.sessionDocument.flowHistory.length - 1; i >= 0; i--) {
      const entry = this.sessionDocument.flowHistory[i];
      if (entry.blockKey === blockKey && entry.status === 'in_progress') {
        return entry;
      }
    }
    return null;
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

