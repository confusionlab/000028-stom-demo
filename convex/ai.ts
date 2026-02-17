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
    correlationHistorySeq: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    if (!process.env.OPENROUTER_API_KEY) {
      return {
        success: false,
        error: 'OpenRouter API key not configured'
      };
    }

    try {
      // Replace variables in the prompt (supports dot-paths like ${var.status})
      const processedPrompt = replaceVariables(args.prompt, args.variables || {});
      
      // Avoid duplicating input: prompts already include interpolated values
      let finalPrompt = processedPrompt;
      
      // Handle classification requests
      if (args.outputType === 'classification' && args.options && Array.isArray(args.options)) {
        const optionsList = args.options.map((opt, i) => `${i + 1}. ${opt}`).join('\n');
        finalPrompt = `${processedPrompt}\n\nOptions:\n${optionsList}\n\nRespond with ONLY the option name.`;
      }
      
      // Log the prompt before making the AI request (for debugging)
      console.log('[AI] Sending prompt to OpenRouter:', finalPrompt, 'correlationHistorySeq=', args.correlationHistorySeq);
      
      const { text } = await generateText({
        model: openrouter('google/gemini-2.5-flash-lite'),
        system: 'You are a helpful assistant. Respond with clear, concise answers. If asked for structured data, return valid JSON as RAW JSON ONLY (no code fences, backticks, or prose). If asked to classify or choose from options, respond with ONLY the option name.',
        prompt: finalPrompt,
        temperature: 0.7,
      });

      if (!text) {
        throw new Error('No response from OpenRouter');
      }

      // Log the raw text response
      console.log('[AI] Received text from OpenRouter:', text, 'correlationHistorySeq=', args.correlationHistorySeq);

      // Try to parse as JSON first (for structured responses)
      try {
        const parsedResponse = JSON.parse(text);
        console.log('[AI] Parsed JSON response:', parsedResponse, 'correlationHistorySeq=', args.correlationHistorySeq);
        return {
          success: true,
          data: parsedResponse
        };
      } catch {
        // If not JSON, return as string
        console.log('[AI] Returning string response:', text.trim(), 'correlationHistorySeq=', args.correlationHistorySeq);
        return {
          success: true,
          data: text.trim()
        };
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error occurred'
      };
    }
  },
});

function replaceVariables(prompt: string, variables: Record<string, any>): string {
  return prompt.replace(/\$\{([^}]+)\}/g, (match, rawPath) => {
    const path = String(rawPath).trim();
    if (!path) return match;
    const segments = path.split('.');
    const root = segments.shift() as string;
    let current: any = Object.prototype.hasOwnProperty.call(variables, root)
      ? variables[root]
      : undefined;
    for (const seg of segments) {
      if (current === undefined || current === null) break;
      current = current[seg as any];
    }
    const value = current;
    if (value === undefined || value === null) return match;
    if (typeof value === 'string') return value;
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  });
}
