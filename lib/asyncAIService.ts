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
  correlationHistorySeq: number; // Ties result to the specific history entry
  sessionToken: string; // Ensures results are only applied to the active session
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
  private queue: Array<{ task: AITask; variables: Record<string, any> }> = [];
  private isProcessing = false;
  private variableSubscribers: Map<string, Set<VariableUpdateCallback>> = new Map();
  private variableStates: Map<string, VariableStatus> = new Map(); // Cache variable states
  private currentSessionToken: string = Math.random().toString(36).slice(2);

  // Convex action for AI processing
  private processAIAction: AIActionType | null = null;

  // Initialize with the Convex action
  public init(processAIAction: AIActionType) {
    
    this.processAIAction = processAIAction;
  }

  // Reset all internal state for a new session
  public reset() {
    try {
      console.log('[AI][Reset] Clearing async AI service state');
    } catch {}
    this.queue = [];
    this.isProcessing = false;
    this.variableSubscribers.clear();
    this.variableStates.clear();
    this.currentSessionToken = Math.random().toString(36).slice(2);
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
    try {
      const prev = this.variableStates.get(variableName);
      const fromTask = status.aiTask ? {
        dataWrite: status.aiTask.dataWrite,
        dataRead: status.aiTask.dataRead,
        promptPreview: status.aiTask.prompt?.slice ? (status.aiTask.prompt.slice(0, 160) + (status.aiTask.prompt.length > 160 ? '...' : '')) : String(status.aiTask.prompt),
        outputType: status.aiTask.outputType,
      } : undefined;
      console.log('[AI][VarUpdate] name=%s prev=%s next=%s fromTask=%o at=%s',
        variableName,
        prev?.status,
        status.status,
        fromTask,
        new Date().toISOString()
      );
    } catch {}
    
    this.variableStates.set(variableName, status);
    const subscribers = this.variableSubscribers.get(variableName);
    
    subscribers?.forEach(callback => callback(status));
  }

  public queueAITask(task: AITask, currentVariables: Record<string, any>): Promise<void> {
    
    return new Promise((resolve, reject) => {
      // Set variable as pending immediately
      this.updateVariableStatus(task.dataWrite, { value: null, status: 'pending', aiTask: task });

      // Enqueue task with its own variables snapshot to avoid stale data issues
      const snapshot = { ...currentVariables };
      // Attach current session token to the task
      const taskWithSession: AITask = { ...task, sessionToken: this.currentSessionToken };
      this.queue.push({ task: taskWithSession, variables: snapshot });
      try {
        const inputPreview = snapshot[task.dataRead];
        const promptPreview = task.prompt.length > 240 ? task.prompt.slice(0, 240) + '...' : task.prompt;
        console.log('[AI][Enqueue] dataWrite=%s dataRead=%s snapshotInput=%o promptPreview=%s at=%s',
          task.dataWrite,
          task.dataRead,
          inputPreview,
          promptPreview,
          new Date().toISOString()
        );
      } catch {}
      this.processQueue(); // Start processing if not already
      resolve();
    });
  }

  private async processQueue() {
    
    if (this.isProcessing || this.queue.length === 0) {
      
      return;
    }

    this.isProcessing = true;
    const queued = this.queue.shift(); // Get the next queued item
    

    if (!queued || !this.processAIAction) {
      
      this.isProcessing = false;
      return;
    }
    const { task, variables } = queued;

    try {
      // Read input data from the current variables snapshot
      const inputData = variables[task.dataRead];
      try {
        console.log('[AI][Dequeue] dataWrite=%s dataRead=%s inputData=%o at=%s',
          task.dataWrite,
          task.dataRead,
          inputData,
          new Date().toISOString()
        );
      } catch {}
      
      if (inputData === undefined) {
        throw new Error(`Variable ${task.dataRead} not found for AI processing`);
      }
      

      const result = await this.processAIAction({
        prompt: task.prompt,
        inputData: typeof inputData === 'string' ? inputData : JSON.stringify(inputData),
        variables, // Pass the variables snapshot associated with this task
        outputType: task.outputType,
        correlationHistorySeq: task.correlationHistorySeq,
      });

      // Drop results from previous sessions
      if (task.sessionToken !== this.currentSessionToken) {
        try {
          console.log('[AI][ResultDrop] Ignoring result for old session token task=%o', {
            dataWrite: task.dataWrite,
            correlationHistorySeq: task.correlationHistorySeq,
          });
        } catch {}
        this.isProcessing = false;
        this.processQueue();
        return;
      }

      try {
        console.log('[AI][Result] dataWrite=%s success=%s data=%o error=%o at=%s',
          task.dataWrite,
          String(result?.success),
          result?.data,
          result?.error,
          new Date().toISOString()
        );
      } catch {}

      

      if (result.success && result.data !== undefined) {
        let finalValue = result.data;
        if (task.outputType === 'json' && typeof result.data === 'string') {
          try {
            finalValue = JSON.parse(result.data);
          } catch (e) {
            
            // Fallback to string if parsing fails
          }
        }
        
        this.updateVariableStatus(task.dataWrite, { value: finalValue, status: 'ready', aiTask: task });
      } else {
        
        this.updateVariableStatus(task.dataWrite, { value: result.error || 'AI processing failed', status: 'error', aiTask: task });
      }
    } catch (error: any) {
      
      this.updateVariableStatus(task.dataWrite, { value: error.message || 'AI processing failed', status: 'error', aiTask: task });
    } finally {
      this.isProcessing = false;
      this.processQueue(); // Process next task
    }
  }
}

export const asyncAIService = new AsyncAIService();
