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
  private apiKey: string;

  constructor() {
    this.apiKey = process.env.NEXT_PUBLIC_OPENAI_API_KEY || '';
    if (!this.apiKey) {
      console.warn('OpenAI API key not found. AI processing will be disabled.');
    }
  }

  async processText(
    prompt: string, 
    inputData: string, 
    variables: Record<string, string>
  ): Promise<AIResponse> {
    if (!this.apiKey) {
      return {
        success: false,
        error: 'OpenAI API key not configured'
      };
    }

    try {
      // Replace variables in the prompt
      const processedPrompt = this.replaceVariables(prompt, variables);
      
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-5-nano-2025-08-07',
          messages: [
            {
              role: 'system',
              content: 'You are a helpful assistant. Respond with clear, concise answers. If asked for structured data, return valid JSON.'
            },
            {
              role: 'user',
              content: `${processedPrompt}\n\nInput data: ${inputData}`
            }
          ],
          temperature: 0.7,
          max_tokens: 1000,
        }),
      });

      if (!response.ok) {
        throw new Error(`OpenAI API error: ${response.status} ${response.statusText}`);
      }

      const result = await response.json();
      const aiResponse = result.choices[0]?.message?.content?.trim();

      if (!aiResponse) {
        throw new Error('No response from OpenAI');
      }

      // Try to parse as JSON first (for structured responses)
      try {
        const parsedResponse = JSON.parse(aiResponse);
        return {
          success: true,
          data: parsedResponse
        };
      } catch {
        // If not JSON, return as string
        return {
          success: true,
          data: aiResponse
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
