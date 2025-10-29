/**
 * Async AI Service
 * Manages AI task queue and variable state updates
 * Provides non-blocking AI processing with automatic variable management
 */

import { openaiService } from './openai';
import { interpolateVariables } from './variableInterpolation';

export interface VariableStatus {
  value: any;
  status: 'ready' | 'pending' | 'error';
  aiTask?: AITask;
}

export interface AITask {
  id: string;
  prompt: string;
  inputData: string;
  outputVariable: string;
  outputType: 'text' | 'json';
  variables: Record<string, any>;
  onComplete?: (result: any) => void;
  onError?: (error: string) => void;
}

export interface AIProcessingConfig {
  prompt: string;
  dataRead: string;
  dataWrite: string;
  outputType?: 'text' | 'json';
}

class AsyncAIService {
  private taskQueue: AITask[] = [];
  private activeTasks: Map<string, AITask> = new Map();
  private variableCallbacks: Map<string, Set<(status: VariableStatus) => void>> = new Map();
  private maxConcurrentTasks = 3;

  /**
   * Queue an AI task for processing
   */
  async queueAITask(config: AIProcessingConfig, variables: Record<string, any>): Promise<string> {
    const taskId = `ai-task-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    // Get input data
    const inputData = variables[config.dataRead];
    if (inputData === undefined) {
      throw new Error(`Variable ${config.dataRead} not found for AI processing`);
    }

    // Interpolate prompt with variables
    const prompt = interpolateVariables(config.prompt, variables);

    const task: AITask = {
      id: taskId,
      prompt,
      inputData: typeof inputData === 'string' ? inputData : JSON.stringify(inputData),
      outputVariable: config.dataWrite,
      outputType: config.outputType || 'text',
      variables,
    };

    this.taskQueue.push(task);
    this.processQueue();

    return taskId;
  }

  /**
   * Process the task queue
   */
  private async processQueue(): Promise<void> {
    while (this.taskQueue.length > 0 && this.activeTasks.size < this.maxConcurrentTasks) {
      const task = this.taskQueue.shift();
      if (task) {
        this.activeTasks.set(task.id, task);
        this.executeTask(task);
      }
    }
  }

  /**
   * Execute an AI task
   */
  private async executeTask(task: AITask): Promise<void> {
    try {
      const result = await openaiService.processText(
        task.prompt,
        task.inputData,
        task.variables
      );

      if (result.success && result.data !== undefined) {
        let processedData = result.data;
        
        // Handle JSON output type
        if (task.outputType === 'json' && typeof result.data === 'string') {
          try {
            processedData = JSON.parse(result.data);
          } catch {
            // Keep as string if parsing fails
            processedData = result.data;
          }
        }

        // Notify completion
        this.notifyVariableUpdate(task.outputVariable, {
          value: processedData,
          status: 'ready',
        });

        // Call completion callback
        task.onComplete?.(processedData);
      } else {
        throw new Error(result.error || 'AI processing failed');
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      
      // Notify error
      this.notifyVariableUpdate(task.outputVariable, {
        value: null,
        status: 'error',
      });

      // Call error callback
      task.onError?.(errorMessage);
    } finally {
      // Remove from active tasks
      this.activeTasks.delete(task.id);
      
      // Process next task in queue
      this.processQueue();
    }
  }

  /**
   * Subscribe to variable updates
   */
  subscribeToVariable(variableName: string, callback: (status: VariableStatus) => void): () => void {
    if (!this.variableCallbacks.has(variableName)) {
      this.variableCallbacks.set(variableName, new Set());
    }
    
    this.variableCallbacks.get(variableName)!.add(callback);

    // Return unsubscribe function
    return () => {
      const callbacks = this.variableCallbacks.get(variableName);
      if (callbacks) {
        callbacks.delete(callback);
        if (callbacks.size === 0) {
          this.variableCallbacks.delete(variableName);
        }
      }
    };
  }

  /**
   * Notify subscribers of variable updates
   */
  private notifyVariableUpdate(variableName: string, status: VariableStatus): void {
    const callbacks = this.variableCallbacks.get(variableName);
    if (callbacks) {
      callbacks.forEach(callback => {
        try {
          callback(status);
        } catch (error) {
          console.error('Error in variable update callback:', error);
        }
      });
    }
  }

  /**
   * Get task status
   */
  getTaskStatus(taskId: string): 'queued' | 'active' | 'completed' | 'error' | 'not-found' {
    if (this.activeTasks.has(taskId)) {
      return 'active';
    }
    
    const inQueue = this.taskQueue.some(task => task.id === taskId);
    if (inQueue) {
      return 'queued';
    }
    
    return 'not-found';
  }

  /**
   * Get queue status
   */
  getQueueStatus(): { queued: number; active: number } {
    return {
      queued: this.taskQueue.length,
      active: this.activeTasks.size,
    };
  }

  /**
   * Cancel a task (if not yet started)
   */
  cancelTask(taskId: string): boolean {
    const queueIndex = this.taskQueue.findIndex(task => task.id === taskId);
    if (queueIndex !== -1) {
      this.taskQueue.splice(queueIndex, 1);
      return true;
    }
    return false;
  }
}

// Export singleton instance
export const asyncAIService = new AsyncAIService();
