/**
 * Flow execution engine for node-based graph flows
 * Handles navigation, condition evaluation, loops, and AI processing
 */

import { Block, Transition, FlowNode, SessionData, SessionMetadata } from '../types/schemas';
import { evaluateCondition } from './conditionEvaluator';
import { interpolateVariables } from './variableInterpolation';
import { openaiService } from './openai';

export interface FlowState {
  currentNode: string;
  callStack: string[];
  loopStates: Record<string, { iterations: number; targetNode: string }>;
  variables: Record<string, any>;
  pages: Record<string, any>;
}

export interface ExecutionResult {
  blocks: Block[];
  nextNode: string | null;
  needsInput: boolean;
  // If true, execution is paused waiting for user input
}

export class FlowEngine {
  private session: SessionData;
  private state: FlowState;
  private currentNodeBlockIndex: number = 0; // Track which block within current node
  private inputBlockProcessed: Set<string> = new Set(); // Track processed input blocks

  constructor(session: SessionData) {
    this.session = session;
    this.state = {
      currentNode: session.metadata.currentNode || session.startNode,
      callStack: session.metadata.callStack || [],
      loopStates: session.metadata.loopStates || {},
      variables: { ...session.variables },
      pages: { ...session.pages },
    };
    // Initialize block index
    this.currentNodeBlockIndex = 0;
    this.inputBlockProcessed.clear();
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
      variables: this.state.variables,
      pages: this.state.pages,
      metadata: {
        ...this.session.metadata,
        currentNode: this.state.currentNode,
        callStack: this.state.callStack,
        loopStates: this.state.loopStates,
        updated: Date.now(),
      },
    };
  }

  /**
   * Execute current node and get next block to display (returns one block at a time)
   */
  async executeCurrentNode(): Promise<ExecutionResult> {
    const node = this.session.nodes[this.state.currentNode];
    
    if (!node) {
      throw new Error(`Node not found: ${this.state.currentNode}`);
    }

    console.log(`[FlowEngine] executeCurrentNode() called - Node: ${this.state.currentNode}, Index: ${this.currentNodeBlockIndex}, Total blocks: ${node.blocks.length}`);
    
    // Check if we've processed all blocks in this node
    if (this.currentNodeBlockIndex >= node.blocks.length) {
      // All blocks processed, evaluate transition
      console.log(`[FlowEngine] Finished node ${this.state.currentNode}, evaluating transition...`);
      const nextNode = this.evaluateTransition(node.next);
      console.log(`[FlowEngine] Transition result: ${nextNode}`);
      
      // Reset block index for next node
      this.currentNodeBlockIndex = 0;
      
      // Move to next node if not ending
      if (nextNode && nextNode !== null) {
        console.log(`[FlowEngine] Moving from ${this.state.currentNode} to ${nextNode}`);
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
    
    console.log(`[FlowEngine] Processing block - Node: ${this.state.currentNode}, Block index: ${this.currentNodeBlockIndex}, Block type: ${block.type}`);

    // Process block if it needs async processing
    if (block.type === 'ai-process' || block.type === 'ai-branch') {
      await this.processAIBlock(block);
    } else if (block.type === 'page') {
      await this.processPageBlock(block);
    }

    // Check if block needs user input
    if (block.type === 'text-input' || block.type === 'select-card-stack') {
      const blockKey = `${this.state.currentNode}_${this.currentNodeBlockIndex}`;
      
      // If this input block was already processed, skip it and move on
      if (this.inputBlockProcessed.has(blockKey)) {
        console.log(`[FlowEngine] Input block already processed, skipping and incrementing index`);
        this.currentNodeBlockIndex++;
        // Recursively call to get next block
        return this.executeCurrentNode();
      }
      
      // Mark this input block as being processed
      this.inputBlockProcessed.add(blockKey);
      console.log(`[FlowEngine] Returning input block, needsInput: true`);
      return {
        blocks: [block],
        nextNode: this.state.currentNode,
        needsInput: true,
      };
    }

    // Increment index for next call (but not for input blocks - do that after submission)
    this.currentNodeBlockIndex++;

    // Return single block for display
    console.log(`[FlowEngine] Returning block, next index will be: ${this.currentNodeBlockIndex}`);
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
    // Increment index to move past the input block
    const oldIndex = this.currentNodeBlockIndex;
    this.currentNodeBlockIndex++;
    console.log(`[FlowEngine] Advanced block index from ${oldIndex} to ${this.currentNodeBlockIndex}`);
    
    // Also mark the input block as fully processed
    const blockKey = `${this.state.currentNode}_${oldIndex}`;
    // Keep the processed flag but now we're past it
    console.log(`[FlowEngine] Current state - Node: ${this.state.currentNode}, Block index: ${this.currentNodeBlockIndex}`);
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
  }

  /**
   * Advance to next block in current node (after input submission)
   */
  advanceBlockIndex(): void {
    // Index was already incremented when returning input block
    // This is just for clarity/explicit control if needed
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
          if (evaluateCondition(condition.check, this.state.variables)) {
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
      this.state.variables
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
   * Process AI block (ai-process or ai-branch)
   */
  private async processAIBlock(block: Block): Promise<void> {
    if (block.type === 'ai-process') {
      // Read input data
      const inputData = this.state.variables[block.dataRead];
      if (inputData === undefined) {
        console.warn(`Variable ${block.dataRead} not found for AI processing`);
        return;
      }

      // Interpolate prompt with variables
      const prompt = interpolateVariables(block.prompt, this.state.variables);
      
      // Process with AI
      const result = await openaiService.processText(
        prompt,
        typeof inputData === 'string' ? inputData : JSON.stringify(inputData),
        this.state.variables
      );

      if (result.success && result.data !== undefined) {
        // Store result
        if (block.outputType === 'json' && typeof result.data === 'string') {
          try {
            this.state.variables[block.dataWrite] = JSON.parse(result.data);
          } catch {
            this.state.variables[block.dataWrite] = result.data;
          }
        } else {
          this.state.variables[block.dataWrite] = result.data;
        }
      }
    } else if (block.type === 'ai-branch') {
      // Read input data
      const inputData = this.state.variables[block.dataRead];
      if (inputData === undefined) {
        console.warn(`Variable ${block.dataRead} not found for AI branching`);
        return;
      }

      // Create classification prompt
      const optionsList = block.options.map((opt, i) => `${i + 1}. ${opt}`).join('\n');
      const prompt = `${block.prompt}\n\nOptions:\n${optionsList}\n\nRespond with ONLY the option name (e.g., "${block.options[0]}"). Input: ${typeof inputData === 'string' ? inputData : JSON.stringify(inputData)}`;

      const result = await openaiService.processText(
        prompt,
        typeof inputData === 'string' ? inputData : JSON.stringify(inputData),
        this.state.variables
      );

      if (result.success && result.data) {
        const classification = typeof result.data === 'string' 
          ? result.data.trim() 
          : JSON.stringify(result.data);
        
        // Match to one of the options (case-insensitive)
        const matched = block.options.find(
          opt => opt.toLowerCase() === classification.toLowerCase()
        ) || block.options[0]; // Default to first option if no match

        this.state.variables[block.dataWrite] = matched;
      }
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
        ? interpolateVariables(block.content, this.state.variables)
        : '';
      const title = block.title 
        ? interpolateVariables(block.title, this.state.variables)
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
   * Set variable value
   */
  setVariable(key: string, value: any): void {
    this.state.variables[key] = value;
  }

  /**
   * Get variable value
   */
  getVariable(key: string): any {
    return this.state.variables[key];
  }
}

