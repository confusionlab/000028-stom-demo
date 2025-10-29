import { action } from "./_generated/server";
import { v } from "convex/values";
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

/**
 * Process text with AI using OpenRouter
 */
export const processText = action({
  args: {
    prompt: v.string(),
    inputData: v.string(),
    variables: v.optional(v.any()),
    outputType: v.optional(v.string()),
    options: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    if (!process.env.OPENROUTER_API_KEY) {
      return {
        success: false,
        error: 'OpenRouter API key not configured'
      };
    }

    try {
      // Replace variables in the prompt
      const processedPrompt = replaceVariables(args.prompt, args.variables || {});
      
      let finalPrompt = `${processedPrompt}\n\nInput data: ${args.inputData}`;
      
      // Handle classification requests
      if (args.outputType === 'classification' && args.options && Array.isArray(args.options)) {
        const optionsList = args.options.map((opt, i) => `${i + 1}. ${opt}`).join('\n');
        finalPrompt = `${processedPrompt}\n\nOptions:\n${optionsList}\n\nRespond with ONLY the option name.\n\nInput data: ${args.inputData}`;
      }
      
      const { text } = await generateText({
        model: openrouter('google/gemini-2.5-flash-lite'),
        system: 'You are a helpful assistant. Respond with clear, concise answers. If asked for structured data, return valid JSON. If asked to classify or choose from options, respond with ONLY the option name.',
        prompt: finalPrompt,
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
  },
});

function replaceVariables(prompt: string, variables: Record<string, any>): string {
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
