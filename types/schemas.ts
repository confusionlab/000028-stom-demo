/**
 * Zod schemas for session blocks
 * Types are inferred from these schemas to ensure runtime and compile-time safety match
 */

import { z } from 'zod';

/**
 * AI Processing Configuration Schema
 */
export const aiProcessingConfigSchema = z.object({
  prompt: z.string().describe('Prompt to send to AI for processing'),
  data: z.string().describe('Key in the data object where the AI result will be stored'),
});

/**
 * Base Block Schema (shared properties)
 */
const baseBlockSchema = z.object({
  type: z.string(),
  textColor: z.enum(['white', 'black']).optional().describe('Override text color for this block (defaults to automatic based on background)'),
});

/**
 * Heading Block Schema
 */
export const headingBlockSchema = baseBlockSchema.extend({
  type: z.literal('heading'),
  topText: z.string().describe('Small text displayed above the main heading'),
  mainText: z.string().describe('Large main heading text'),
});

/**
 * Text Block Schema
 */
export const textBlockSchema = baseBlockSchema.extend({
  type: z.literal('text'),
  content: z.string().optional().describe('Static markdown content to display (use either content or data, not both)'),
  data: z.string().optional().describe('Key in data object to display instead of static content'),
});

/**
 * Text Input Block Schema
 */
export const textInputBlockSchema = baseBlockSchema.extend({
  type: z.literal('text-input'),
  prompt: z.string().describe('Question or prompt displayed to the user'),
  inputType: z.enum(['bullet-points', 'paragraph', 'single-line']).describe('Type of input field'),
  data: z.string().describe('Key in data object where user input will be stored'),
  dataFormat: z.enum(['text', 'array', 'kv']).optional().describe('Format to store data: text (plain text), array (array of lines), kv (key-value pairs)'),
  ai: aiProcessingConfigSchema.optional().describe('Optional AI processing configuration to process input before storing'),
});

/**
 * Card Stack Block Schema
 */
export const cardStackBlockSchema = baseBlockSchema.extend({
  type: z.literal('card-stack'),
  data: z.string().describe('Key in data object containing array of card objects'),
  topText: z.string().optional().describe('Optional text to display at top of each card'),
  bottomText: z.string().optional().describe('Optional text to display at bottom of each card'),
});

/**
 * Select Card Stack Block Schema
 */
export const selectCardStackBlockSchema = baseBlockSchema.extend({
  type: z.literal('select-card-stack'),
  prompt: z.string().optional().describe('Optional prompt text displayed above the card stack'),
  data: z.string().describe('Key in data object containing array of available card objects'),
  dataWrite: z.string().optional().describe('Key to write selected cards to (defaults to data if not specified)'),
  topText: z.string().optional().describe('Optional text to display at top of each card'),
  bottomText: z.string().optional().describe('Optional text to display at bottom of each card'),
  selectType: z.enum(['single-select', 'multi-select']).optional().describe('Selection mode: single-select (submit immediately) or multi-select (requires Enter/Cmd+Enter)'),
  limit: z.number().int().positive().optional().describe('Maximum number of cards that can be selected (for multi-select only)'),
});

/**
 * Background Block Schema
 */
export const backgroundBlockSchema = baseBlockSchema.extend({
  type: z.literal('background'),
  color: z.string().optional().describe('Background color (CSS color value, e.g., "#ffffff", "rgb(255, 255, 255)")'),
  image: z.string().optional().describe('Path to background image (relative to public folder)'),
});

/**
 * Block Union Schema (discriminated union)
 */
export const blockSchema = z.discriminatedUnion('type', [
  headingBlockSchema,
  textBlockSchema,
  textInputBlockSchema,
  cardStackBlockSchema,
  selectCardStackBlockSchema,
  backgroundBlockSchema,
]);

/**
 * Session Data Schema
 */
export const sessionDataSchema = z.object({
  flow: z.array(blockSchema).describe('Array of blocks that make up the session flow'),
  data: z.record(z.union([z.string(), z.array(z.string()), z.record(z.any())])).describe('Data object storing variables used throughout the session'),
}).refine(
  (data) => {
    // Validate text blocks have either content or data
    return data.flow.every((block) => {
      if (block.type === 'text') {
        return block.content !== undefined || block.data !== undefined;
      }
      if (block.type === 'background') {
        return block.color !== undefined || block.image !== undefined;
      }
      return true;
    });
  },
  {
    message: 'Text blocks must have either content or data. Background blocks must have either color or image.',
  }
);

// Export inferred types
export type AIProcessingConfig = z.infer<typeof aiProcessingConfigSchema>;
export type HeadingBlock = z.infer<typeof headingBlockSchema>;
export type TextBlock = z.infer<typeof textBlockSchema>;
export type TextInputBlock = z.infer<typeof textInputBlockSchema>;
export type CardStackBlock = z.infer<typeof cardStackBlockSchema>;
export type SelectCardStackBlock = z.infer<typeof selectCardStackBlockSchema>;
export type BackgroundBlock = z.infer<typeof backgroundBlockSchema>;
export type Block = z.infer<typeof blockSchema>;
export type SessionData = z.infer<typeof sessionDataSchema>;

