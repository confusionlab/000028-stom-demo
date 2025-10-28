import { generateText } from 'ai';
import { openai } from '@ai-sdk/openai';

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
    // Vercel AI SDK handles API key configuration automatically
    // The API key should be set as OPENAI_API_KEY environment variable
    if (!process.env.OPENAI_API_KEY) {
      console.warn('OpenAI API key not found. AI processing will be disabled.');
    }
  }

  async processText(
    prompt: string, 
    inputData: string, 
    variables: Record<string, string>
  ): Promise<AIResponse> {
    if (!process.env.OPENAI_API_KEY) {
      return {
        success: false,
        error: 'OpenAI API key not configured'
      };
    }

    try {
      // Replace variables in the prompt
      const processedPrompt = this.replaceVariables(prompt, variables);
      
      const { text } = await generateText({
        model: openai('gpt-4o-mini'),
        system: 'You are a helpful assistant. Respond with clear, concise answers. If asked for structured data, return valid JSON.',
        prompt: `${processedPrompt}\n\nInput data: ${inputData}`,
        temperature: 0.7,
      });

      if (!text) {
        throw new Error('No response from OpenAI');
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
          data: text
        };
      }
    } catch (error) {
      console.error('OpenAI processing error:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error occurred'
      };
    }
  }

  private replaceVariables(prompt: string, variables: Record<string, string>): string {
    return prompt.replace(/\$\{([^}]+)\}/g, (match, variableName) => {
      return variables[variableName] || match;
    });
  }
}

export const openaiService = new OpenAIService();
