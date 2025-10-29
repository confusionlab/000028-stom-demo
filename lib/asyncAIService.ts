/**
 * Async AI Service
 * Manages AI task queue and variable state updates
 * Provides non-blocking AI processing with automatic variable management
 */

// Define the structure for AI tasks
export interface AITask {
  prompt: string;
  dataRead: string;
  dataWrite: string;
  outputType: 'text' | 'json';
}

// Define the status of a variable
export interface VariableStatus {
  value: any;
  status: 'ready' | 'pending' | 'error';
  aiTask?: AITask; // Optional: if this variable is being populated by an AI task
}

// Callback type for subscribers
type VariableUpdateCallback = (status: VariableStatus) => void;

// Type for the AI action
type AIActionType = (args: {
  prompt: string;
  inputData: string;
  variables: any;
  outputType: string;
}) => Promise<{ success: boolean; data?: any; error?: string }>;

class AsyncAIService {
  private queue: AITask[] = [];
  private isProcessing = false;
  private variableSubscribers: Map<string, Set<VariableUpdateCallback>> = new Map();
  private variableStates: Map<string, VariableStatus> = new Map(); // Cache variable states

  // Convex action for AI processing
  private processAIAction: AIActionType | null = null;

  // Initialize with the Convex action
  public init(processAIAction: AIActionType) {
    console.log('[AsyncAIService] Initializing with Convex action');
    this.processAIAction = processAIAction;
  }

  // Subscribe to changes for a specific variable
  public subscribeToVariable(variableName: string, callback: VariableUpdateCallback): () => void {
    if (!this.variableSubscribers.has(variableName)) {
      this.variableSubscribers.set(variableName, new Set());
    }
    this.variableSubscribers.get(variableName)?.add(callback);

    // Immediately send current state if available
    if (this.variableStates.has(variableName)) {
      callback(this.variableStates.get(variableName)!);
    }

    return () => {
      this.variableSubscribers.get(variableName)?.delete(callback);
    };
  }

  // Update a variable's status and notify subscribers
  private updateVariableStatus(variableName: string, status: VariableStatus) {
    console.log('[AsyncAIService] updateVariableStatus called:', variableName, status);
    this.variableStates.set(variableName, status);
    const subscribers = this.variableSubscribers.get(variableName);
    console.log('[AsyncAIService] Notifying', subscribers?.size || 0, 'subscribers for', variableName);
    subscribers?.forEach(callback => callback(status));
  }

  public queueAITask(task: AITask, currentVariables: Record<string, any>): Promise<void> {
    console.log('[AsyncAIService] queueAITask called:', task);
    return new Promise((resolve, reject) => {
      // Set variable as pending immediately
      this.updateVariableStatus(task.dataWrite, { value: null, status: 'pending', aiTask: task });

      this.queue.push(task);
      this.processQueue(currentVariables); // Start processing if not already
      resolve();
    });
  }

  private async processQueue(currentVariables: Record<string, any>) {
    console.log('[AsyncAIService] processQueue called, isProcessing:', this.isProcessing, 'queue length:', this.queue.length);
    if (this.isProcessing || this.queue.length === 0) {
      console.log('[AsyncAIService] processQueue early return');
      return;
    }

    this.isProcessing = true;
    const task = this.queue.shift(); // Get the next task
    console.log('[AsyncAIService] Processing task:', task);

    if (!task || !this.processAIAction) {
      console.log('[AsyncAIService] No task or action, stopping');
      this.isProcessing = false;
      return;
    }

    try {
      // Read input data from the current variables snapshot
      const inputData = currentVariables[task.dataRead];
      console.log('[AsyncAIService] Input data for', task.dataRead, ':', inputData);
      if (inputData === undefined) {
        throw new Error(`Variable ${task.dataRead} not found for AI processing`);
      }

      console.log('[AsyncAIService] Calling Convex action with:', {
        prompt: task.prompt,
        inputData: typeof inputData === 'string' ? inputData : JSON.stringify(inputData),
        outputType: task.outputType,
      });

      const result = await this.processAIAction({
        prompt: task.prompt,
        inputData: typeof inputData === 'string' ? inputData : JSON.stringify(inputData),
        variables: currentVariables, // Pass current variables for interpolation
        outputType: task.outputType,
      });

      console.log('[AsyncAIService] Convex action result:', result);

      if (result.success && result.data !== undefined) {
        let finalValue = result.data;
        if (task.outputType === 'json' && typeof result.data === 'string') {
          try {
            finalValue = JSON.parse(result.data);
          } catch (e) {
            console.warn(`Failed to parse AI JSON output for ${task.dataWrite}:`, e);
            // Fallback to string if parsing fails
          }
        }
        console.log('[AsyncAIService] Updating variable', task.dataWrite, 'to ready with value:', finalValue);
        this.updateVariableStatus(task.dataWrite, { value: finalValue, status: 'ready' });
      } else {
        console.log('[AsyncAIService] AI processing failed, setting error status');
        this.updateVariableStatus(task.dataWrite, { value: result.error || 'AI processing failed', status: 'error' });
      }
    } catch (error: any) {
      console.error('Async AI task failed:', error);
      this.updateVariableStatus(task.dataWrite, { value: error.message || 'AI processing failed', status: 'error' });
    } finally {
      this.isProcessing = false;
      this.processQueue(currentVariables); // Process next task
    }
  }
}

export const asyncAIService = new AsyncAIService();
