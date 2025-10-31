import { generateText } from 'ai';
import { openrouter } from '@openrouter/ai-sdk-provider';

export interface AIProcessingConfig {
  prompt: string;
  data: string;
}

export interface AIResponse {
  success: boolean;
  data?: string | string[] | Record<string, any>;
  error?: string;
}

export class OpenAIService {
  constructor() {
    // OpenRouter AI SDK handles API key configuration automatically
    // The API key should be set as OPENROUTER_API_KEY environment variable
    if (!process.env.OPENROUTER_API_KEY) {
      console.warn('OpenRouter API key not found. AI processing will be disabled.');
    }
  }

  async processText(
    prompt: string, 
    inputData: string, 
    variables: Record<string, any> = {}
  ): Promise<AIResponse> {
    if (!process.env.OPENROUTER_API_KEY) {
      return {
        success: false,
        error: 'OpenRouter API key not configured'
      };
    }

    try {
      // Replace variables in the prompt
      const processedPrompt = this.replaceVariables(prompt, variables);
      
      const { text } = await generateText({
        model: openrouter('google/gemini-2.5-flash-lite'),
        system: 'You are a helpful assistant. Respond with clear, concise answers. If asked for structured data, return valid JSON as RAW JSON ONLY (no code fences, backticks, or prose). If asked to classify or choose from options, respond with ONLY the option name.',
        prompt: `${processedPrompt}\n\nInput data: ${inputData}`,
        temperature: 0.7,
      });

      if (!text) {
        throw new Error('No response from OpenRouter');
      }

      // Try to parse as JSON first (for structured responses)
      try {
        const parsedResponse = JSON.parse(text);
        return {
          success: true,
          data: parsedResponse
        };
      } catch {
        // If not JSON, return as string
        return {
          success: true,
          data: text.trim()
        };
      }
    } catch (error) {
      console.error('OpenRouter processing error:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error occurred'
      };
    }
  }

  /**
   * Classify input into one of the provided options
   */
  async classifyResponse(
    prompt: string,
    inputData: string,
    options: string[],
    variables: Record<string, any> = {}
  ): Promise<AIResponse> {
    const optionsList = options.map((opt, i) => `${i + 1}. ${opt}`).join('\n');
    const classificationPrompt = `${prompt}\n\nOptions:\n${optionsList}\n\nRespond with ONLY the option name.`;
    
    return this.processText(classificationPrompt, inputData, variables);
  }

  /**
   * Process with structured output request
   */
  async processWithStructuredOutput(
    prompt: string,
    inputData: string,
    outputSchema: Record<string, any>,
    variables: Record<string, any> = {}
  ): Promise<AIResponse> {
    // For now, use JSON mode. Can be enhanced with actual schema validation later
    const schemaPrompt = `${prompt}\n\nReturn a JSON object matching this structure: ${JSON.stringify(outputSchema)}`;
    
    return this.processText(schemaPrompt, inputData, variables);
  }

  private replaceVariables(prompt: string, variables: Record<string, any>): string {
    return prompt.replace(/\$\{([^}]+)\}/g, (match, variableName) => {
      const value = variables[variableName];
      if (value === undefined || value === null) {
        return match;
      }
      if (typeof value === 'string') {
        return value;
      }
      if (typeof value === 'object') {
        return JSON.stringify(value);
      }
      return String(value);
    });
  }
}

export const openaiService = new OpenAIService();
