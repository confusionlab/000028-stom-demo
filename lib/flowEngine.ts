/**
 * Flow execution engine for node-based graph flows
 * Handles navigation, condition evaluation, loops, and AI processing
 */

import { Block, Transition, FlowNode, SessionData, SessionMetadata } from '../types/schemas';
import { evaluateCondition } from './conditionEvaluator';
import { interpolateVariables } from './variableInterpolation';
import { openaiService } from './openai';
import { requiresUserInput as blockRequiresInput, getBlockMetadata } from './blockMetadata';
import { asyncAIService, VariableStatus, AITask } from './asyncAIService';

export interface FlowState {
  currentNode: string;
  callStack: string[];
  loopStates: Record<string, { iterations: number; targetNode: string }>;
  variables: Record<string, VariableStatus>;
  pages: Record<string, any>;
  renderedPositions: Array<{ nodeId: string; blockIndex: number }>;
}

export interface ExecutionResult {
  blocks: Block[];
  nextNode: string | null;
  needsInput: boolean;
  // If true, execution is paused waiting for user input
  waiting?: boolean;
  waitingOn?: string[];
}

export class FlowEngine {
  private session: SessionData;
  private state: FlowState;
  private currentNodeBlockIndex: number = 0; // Track which block within current node
  private inputBlockProcessed: Set<string> = new Set(); // Track processed input blocks
  private aiSubscriptions: Map<string, () => void> = new Map();

  constructor(session: SessionData) {
    this.session = session;
    this.state = {
      currentNode: session.metadata.currentNode || session.startNode,
      callStack: session.metadata.callStack || [],
      loopStates: session.metadata.loopStates || {},
      variables: this.convertLegacyVariables(session.variables),
      pages: { ...session.pages },
      renderedPositions: session.metadata.renderedPositions || [],
    };
    // Initialize block index - resume from saved position if available
    this.currentNodeBlockIndex = session.metadata.currentNodeBlockIndex || 0;
    this.inputBlockProcessed.clear();
  }

  /**
   * Convert legacy variables to new VariableStatus format
   */
  private convertLegacyVariables(legacyVariables: Record<string, any>): Record<string, VariableStatus> {
    const converted: Record<string, VariableStatus> = {};
    for (const [key, value] of Object.entries(legacyVariables)) {
      converted[key] = {
        value,
        status: 'ready',
      };
    }
    return converted;
  }

  /**
   * Replay blocks from start to current position (for resume)
   * Returns array of all blocks that should be displayed
   */
  replayBlocks(): Block[] {
    const displayedBlocks: Block[] = [];
    const positions = this.state.renderedPositions || [];
    for (const pos of positions) {
      const node = this.session.nodes[pos.nodeId];
      const block = node?.blocks?.[pos.blockIndex];
      if (block) displayedBlocks.push(block);
    }
    return displayedBlocks;
  }

  /**
   * Get current execution state
   */
  getState(): FlowState {
    return { ...this.state };
  }

  /**
   * Get current session data with updated state
   */
  getSessionData(): SessionData {
    return {
      ...this.session,
      variables: this.convertToLegacyVariables(this.state.variables),
      pages: this.state.pages,
      metadata: {
        ...this.session.metadata,
        currentNode: this.state.currentNode,
        currentNodeBlockIndex: this.currentNodeBlockIndex,
        callStack: this.state.callStack,
        loopStates: this.state.loopStates,
        renderedPositions: this.state.renderedPositions,
        updated: Date.now(),
      },
    };
  }

  /**
   * Convert VariableStatus format back to legacy format for session storage
   */
  private convertToLegacyVariables(variables: Record<string, VariableStatus>): Record<string, any> {
    const legacy: Record<string, any> = {};
    for (const [key, status] of Object.entries(variables)) {
      legacy[key] = status.value;
    }
    return legacy;
  }

  /**
   * Get variable value (backward compatibility)
   */
  getVariableValue(key: string): any {
    const status = this.state.variables[key];
    return status ? status.value : undefined;
  }

  /**
   * Get variable status
   */
  getVariableStatus(key: string): VariableStatus | undefined {
    return this.state.variables[key];
  }

  /**
   * Set variable as ready
   */
  setVariableReady(key: string, value: any): void {
    console.log('[FlowEngine] setVariableReady called:', key, '=', value);
    this.state.variables[key] = {
      value,
      status: 'ready',
    };
    console.log('[FlowEngine] Variable ready set, full state:', Object.keys(this.state.variables));
  }

  /**
   * Set variable as pending
   */
  setVariablePending(key: string, aiTask?: AITask): void {
    this.state.variables[key] = {
      value: null,
      status: 'pending',
      aiTask,
    };
  }

  /**
   * Set variable as error
   */
  setVariableError(key: string, error: string): void {
    this.state.variables[key] = {
      value: error,
      status: 'error',
    };
  }

  /**
   * Set variable (backward compatibility)
   */
  setVariable(key: string, value: any): void {
    console.log('[FlowEngine] setVariable called:', key, '=', value);
    this.setVariableReady(key, value);
    console.log('[FlowEngine] Variable set, current state:', this.state.variables[key]);
  }

  /**
   * Execute current node and get next block to display (returns one block at a time)
   */
  async executeCurrentNode(): Promise<ExecutionResult> {
    console.log('[FlowEngine] executeCurrentNode called, currentNode:', this.state.currentNode, 'blockIndex:', this.currentNodeBlockIndex);
    const node = this.session.nodes[this.state.currentNode];
    
    if (!node) {
      throw new Error(`Node not found: ${this.state.currentNode}`);
    }

    console.log('[FlowEngine] Node found, blocks count:', node.blocks.length);
    console.log('[FlowEngine] Current variables before execution:', Object.keys(this.state.variables));

    // Check if we've processed all blocks in this node
    if (this.currentNodeBlockIndex >= node.blocks.length) {
      // All blocks processed, evaluate transition
      // If transition references pending variables, wait
      const transitionDeps = this.getTransitionDependencies(node.next);
      const pendingDeps = transitionDeps.filter((v) => this.state.variables[v]?.status === 'pending');
      console.log('[FlowEngine] Transition deps:', transitionDeps, 'pending:', pendingDeps);
      if (pendingDeps.length > 0) {
        console.log('[FlowEngine] Waiting for transition variables:', pendingDeps);
        return { blocks: [], nextNode: this.state.currentNode, needsInput: false, waiting: true, waitingOn: pendingDeps };
      }
      const nextNode = this.evaluateTransition(node.next);
      
      // Reset block index for next node
      this.currentNodeBlockIndex = 0;
      
      // Move to next node if not ending
      if (nextNode && nextNode !== null) {
        this.state.currentNode = nextNode;
      }
      
      return {
        blocks: [],
        nextNode,
        needsInput: false,
      };
    }

    // Get current block
    const block = node.blocks[this.currentNodeBlockIndex];
    console.log('[FlowEngine] Processing block:', block.type, 'at index:', this.currentNodeBlockIndex);
    
    // Process non-blocking operations (page blocks)
    if (block.type === 'page') {
      await this.processPageBlock(block);
    }

    // For AI blocks, process in background - don't wait
    // The UI will show loading state if variable isn't ready
    const blockMeta = getBlockMetadata(block);
    if (blockMeta.isAIProcessing) {
      console.log('[FlowEngine] Block is AI processing, calling processAIBlock');
      // Start AI processing but don't await - let it run in background
      try {
        // Ensure inputs for AI are ready; otherwise wait
        const aiInput = (block as any).dataRead as string | undefined;
        if (aiInput && (!this.state.variables[aiInput] || this.state.variables[aiInput].status === 'pending')) {
          return { blocks: [], nextNode: this.state.currentNode, needsInput: false, waiting: true, waitingOn: [aiInput] };
        }
        this.processAIBlock(block);
      } catch (err) {
        console.error('[FlowEngine] AI processing error:', err);
      }
    }

    // Check if block needs user input using metadata
    if (blockRequiresInput(block)) {
      const blockKey = `${this.state.currentNode}_${this.currentNodeBlockIndex}`;
      
      // If this input block was already processed, skip it and move on
      if (this.inputBlockProcessed.has(blockKey)) {
        this.currentNodeBlockIndex++;
        // Recursively call to get next block
        return this.executeCurrentNode();
      }
      
      // Mark this input block as being processed
      this.inputBlockProcessed.add(blockKey);
    // Record rendered position for deterministic resume
    this.state.renderedPositions.push({ nodeId: this.state.currentNode, blockIndex: this.currentNodeBlockIndex });
      return {
        blocks: [block],
        nextNode: this.state.currentNode,
        needsInput: true,
      };
    }

    // Increment index for next call (but not for input blocks - do that after submission)
    this.currentNodeBlockIndex++;
  // Record rendered position for deterministic resume
  this.state.renderedPositions.push({ nodeId: this.state.currentNode, blockIndex: this.currentNodeBlockIndex - 1 });

    // Return single block for display - includes AI blocks that may still be processing
    return {
      blocks: [block],
      nextNode: this.state.currentNode,
      needsInput: false,
    };
  }

  /**
   * Advance block index after input is submitted
   */
  advanceBlockIndex(): void {
    console.log('[FlowEngine] advanceBlockIndex called, current:', this.currentNodeBlockIndex, '->', this.currentNodeBlockIndex + 1);
    // Increment index to move past the input block
    this.currentNodeBlockIndex++;
  }

  /**
   * Move to next node
   */
  moveToNode(nodeId: string | null): void {
    if (nodeId === null) {
      // End of flow
      return;
    }

    if (nodeId === 'return') {
      // Return to previous node in call stack
      const returnNode = this.state.callStack.pop();
      if (!returnNode) {
        throw new Error('Return transition called but call stack is empty');
      }
      this.state.currentNode = returnNode;
    } else {
      this.state.currentNode = nodeId;
    }
    // Reset block index when moving to new node
    this.currentNodeBlockIndex = 0;
    // Clear processed input tracking when entering a node (ensures inputs show on loop re-entry)
    this.inputBlockProcessed.clear();
  }


  /**
   * Evaluate transition and return next node ID
   */
  evaluateTransition(transition: Transition): string | null {
    switch (transition.type) {
      case 'jump':
        return transition.target;

      case 'conditional':
        for (const condition of transition.conditions) {
          if (evaluateCondition(condition.check, this.convertToLegacyVariables(this.state.variables))) {
            return condition.target;
          }
        }
        return transition.default || null;

      case 'loop':
        return this.handleLoopTransition(transition);

      case 'return':
        // Mark for return, caller will handle
        return 'return';

      case 'end':
        return null;
    }
  }

  /**
   * Extract variables referenced by a transition for readiness checks
   */
  private getTransitionDependencies(transition: Transition): string[] {
    const deps: Set<string> = new Set();
    const extract = (expr?: string) => {
      if (!expr) return;
      const matches = expr.match(/\$\{([^}]+)\}/g) || [];
      for (const m of matches) {
        const inner = m.slice(2, -1).trim();
        const root = inner.split('.')[0];
        if (root) deps.add(root);
      }
    };
    switch (transition.type) {
      case 'conditional':
        for (const c of transition.conditions) extract(c.check);
        if (transition.default) {/* no vars in default */}
        break;
      case 'loop':
        extract(transition.exitCondition);
        break;
      default:
        break;
    }
    return Array.from(deps);
  }

  /**
   * Determine if a block references any pending variables
   */
  private getBlockPendingDependencies(block: Block): string[] {
    const deps: Set<string> = new Set();
    const addIfPending = (name?: string) => {
      if (!name) return;
      const st = this.state.variables[name];
      if (st && st.status === 'pending') deps.add(name);
    };

    switch (block.type) {
      case 'text':
        // text.data references a variable directly
        addIfPending((block as any).data);
        // Also scan content for ${var}
        if ((block as any).content) {
          const matches = ((block as any).content as string).match(/\$\{([^}]+)\}/g) || [];
          for (const m of matches) {
            const root = m.slice(2, -1).trim().split('.')[0];
            addIfPending(root);
          }
        }
        break;
      case 'heading':
        ['topText','mainText'].forEach((k) => {
          const val = (block as any)[k];
          if (typeof val === 'string') {
            const matches = val.match(/\$\{([^}]+)\}/g) || [];
            for (const m of matches) {
              const root = m.slice(2, -1).trim().split('.')[0];
              addIfPending(root);
            }
          }
        });
        break;
      case 'card-stack':
        addIfPending((block as any).data);
        break;
      case 'select-card-stack':
        addIfPending((block as any).data);
        break;
      case 'page':
        ['title','content'].forEach((k) => {
          const val = (block as any)[k];
          if (typeof val === 'string') {
            const matches = val.match(/\$\{([^}]+)\}/g) || [];
            for (const m of matches) {
              const root = m.slice(2, -1).trim().split('.')[0];
              addIfPending(root);
            }
          }
        });
        break;
      case 'ai-process':
      case 'ai-branch':
        addIfPending((block as any).dataRead);
        break;
      default:
        break;
    }

    return Array.from(deps);
  }

  /**
   * Handle loop transition logic
   */
  private handleLoopTransition(transition: any): string {
    const loopKey = `${this.state.currentNode}_${transition.target}`;
    const loopState = this.state.loopStates[loopKey];

    if (!loopState) {
      // Initialize loop
      this.state.loopStates[loopKey] = {
        iterations: 0,
        targetNode: transition.target,
      };
      return transition.target;
    }

    // Check exit condition
    const shouldExit = evaluateCondition(
      transition.exitCondition,
      this.convertToLegacyVariables(this.state.variables)
    );

    if (shouldExit || loopState.iterations >= transition.maxIterations - 1) {
      // Exit loop
      delete this.state.loopStates[loopKey];
      return transition.onExit;
    }

    // Continue loop
    loopState.iterations++;
    return transition.target;
  }

  /**
   * Process AI block (ai-process or ai-branch) - Non-blocking
   */
  private processAIBlock(block: Block): void {
    if (block.type === 'ai-process') {
      console.log('[FlowEngine] Processing AI block, looking for variable:', block.dataRead);
      console.log('[FlowEngine] Current variables:', Object.keys(this.state.variables));
      
      // Read input data
      const inputDataStatus = this.state.variables[block.dataRead];
      console.log('[FlowEngine] Variable status for', block.dataRead, ':', inputDataStatus);
      
      if (!inputDataStatus || inputDataStatus.status !== 'ready') {
        console.warn(`Variable ${block.dataRead} not found or not ready for AI processing`);
        return;
      }

      // Set output variable as pending immediately
      this.setVariablePending(block.dataWrite);

      // Mirror async AI updates back into engine state (subscribe once per variable)
      if (!this.aiSubscriptions.has(block.dataWrite)) {
        const unsubscribe = asyncAIService.subscribeToVariable(block.dataWrite, (status) => {
          if (status.status === 'ready') {
            this.setVariableReady(block.dataWrite, status.value);
          } else if (status.status === 'error') {
            this.setVariableError(block.dataWrite, String(status.value));
          } else if (status.status === 'pending') {
            this.setVariablePending(block.dataWrite, status.aiTask);
          }
        });
        this.aiSubscriptions.set(block.dataWrite, unsubscribe);
      }

      // Queue AI task (non-blocking)
      asyncAIService.queueAITask({
        prompt: block.prompt,
        dataRead: block.dataRead,
        dataWrite: block.dataWrite,
        outputType: block.outputType || 'text',
      }, this.convertToLegacyVariables(this.state.variables)).then(() => {
        // AI completed - variable will be updated by asyncAIService
        console.log(`AI processing completed for ${block.dataWrite}`);
      }).catch((error) => {
        console.error(`AI processing failed for ${block.dataWrite}:`, error);
        this.setVariableError(block.dataWrite, error.message || 'AI processing failed');
      });

    } else if (block.type === 'ai-branch') {
      // Read input data
      const inputDataStatus = this.state.variables[block.dataRead];
      if (!inputDataStatus || inputDataStatus.status !== 'ready') {
        console.warn(`Variable ${block.dataRead} not found or not ready for AI branching`);
        return;
      }

      // Set output variable as pending immediately
      this.setVariablePending(block.dataWrite);

      // Mirror async AI updates back into engine state (subscribe once per variable)
      if (!this.aiSubscriptions.has(block.dataWrite)) {
        const unsubscribe = asyncAIService.subscribeToVariable(block.dataWrite, (status) => {
          if (status.status === 'ready') {
            this.setVariableReady(block.dataWrite, status.value);
          } else if (status.status === 'error') {
            this.setVariableError(block.dataWrite, String(status.value));
          } else if (status.status === 'pending') {
            this.setVariablePending(block.dataWrite, status.aiTask);
          }
        });
        this.aiSubscriptions.set(block.dataWrite, unsubscribe);
      }

      // Create classification prompt
      const optionsList = block.options.map((opt, i) => `${i + 1}. ${opt}`).join('\n');
      const prompt = `${block.prompt}\n\nOptions:\n${optionsList}\n\nRespond with ONLY the option name (e.g., "${block.options[0]}"). Input: ${typeof inputDataStatus.value === 'string' ? inputDataStatus.value : JSON.stringify(inputDataStatus.value)}`;

      // Queue AI task (non-blocking)
      asyncAIService.queueAITask({
        prompt,
        dataRead: block.dataRead,
        dataWrite: block.dataWrite,
        outputType: 'text',
      }, this.convertToLegacyVariables(this.state.variables)).then(() => {
        // AI completed - variable will be updated by asyncAIService
        console.log(`AI branching completed for ${block.dataWrite}`);
      }).catch((error) => {
        console.error(`AI branching failed for ${block.dataWrite}:`, error);
        this.setVariableError(block.dataWrite, error.message || 'AI branching failed');
      });
    }
  }

  /**
   * Process page block
   */
  private async processPageBlock(block: Block): Promise<void> {
    if (block.type !== 'page') return;

    const timestamp = Date.now();

    if (block.action === 'create' || block.action === 'update') {
      // Interpolate content with variables
      const content = block.content 
        ? interpolateVariables(block.content, this.convertToLegacyVariables(this.state.variables))
        : '';
      const title = block.title 
        ? interpolateVariables(block.title, this.convertToLegacyVariables(this.state.variables))
        : block.pageId;

      if (this.state.pages[block.pageId]) {
        // Update existing page
        this.state.pages[block.pageId] = {
          ...this.state.pages[block.pageId],
          title,
          content,
          metadata: {
            ...this.state.pages[block.pageId].metadata,
            updated: timestamp,
          },
        };
      } else {
        // Create new page
        this.state.pages[block.pageId] = {
          id: block.pageId,
          title,
          content,
          metadata: {
            created: timestamp,
            updated: timestamp,
            aiEditable: block.aiEditable !== false,
          },
        };
      }
    }
    // display action is handled by UI component
  }

  /**
   * Get variable value
   */
  getVariable(key: string): any {
    return this.state.variables[key];
  }
}

