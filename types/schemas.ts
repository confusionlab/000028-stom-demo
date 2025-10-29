/**
 * Zod schemas for session blocks
 * Types are inferred from these schemas to ensure runtime and compile-time safety match
 */

import { z } from 'zod';

/**
 * AI Response Configuration Schema for structured outputs
 */
export const aiResponseConfigSchema = z.object({
  prompt: z.string().describe('Prompt template for AI processing'),
  dataRead: z.string().describe('Variable name to read input data from'),
  dataWrite: z.string().describe('Variable name to write AI output to'),
  outputType: z.enum(['text', 'json', 'classification']).default('text').describe('Type of output expected from AI'),
  options: z.record(z.any()).optional().describe('Additional options like classification categories'),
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
  inputType: z.enum(['bullet-points', 'paragraph']).describe('Type of input field'),
  data: z.string().describe('Key in data object where user input will be stored'),
  dataFormat: z.enum(['text', 'array', 'kv']).optional().describe('Format to store data: text (plain text), array (array of lines), kv (key-value pairs)'),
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
 * AI Process Block Schema
 */
export const aiProcessBlockSchema = baseBlockSchema.extend({
  type: z.literal('ai-process'),
  prompt: z.string().describe('Prompt template for AI processing (can include ${variable} references)'),
  dataRead: z.string().describe('Variable name to read input data from'),
  dataWrite: z.string().describe('Variable name to write AI output to (auto-created if not exists)'),
  outputType: z.enum(['text', 'json']).default('text').describe('Type of output expected from AI'),
});

/**
 * AI Branch Block Schema
 */
export const aiBranchBlockSchema = baseBlockSchema.extend({
  type: z.literal('ai-branch'),
  prompt: z.string().describe('Classification prompt for AI'),
  dataRead: z.string().describe('Variable name to read input data from'),
  dataWrite: z.string().describe('Variable name to store classification result'),
  options: z.array(z.string()).describe('Possible classification values (e.g., ["positive", "negative", "neutral"])'),
});

/**
 * Page Create/Update Block Schema
 */
export const pageBlockSchema = baseBlockSchema.extend({
  type: z.literal('page'),
  pageId: z.string().describe('Unique identifier for the page'),
  action: z.enum(['create', 'update', 'display']).describe('Action to perform on the page'),
  title: z.string().optional().describe('Page title (for create/update)'),
  content: z.string().optional().describe('Page content (for create/update, can include ${variable} references)'),
  aiEditable: z.boolean().default(true).describe('Whether AI can edit this page'),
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
  aiProcessBlockSchema,
  aiBranchBlockSchema,
  pageBlockSchema,
]);

/**
 * Transition Schemas
 */
export const jumpTransitionSchema = z.object({
  type: z.literal('jump'),
  target: z.string().describe('Target node ID to jump to'),
});

export const conditionalBranchSchema = z.object({
  check: z.string().describe('Condition to evaluate (e.g., "${var} === \'value\'")'),
  target: z.string().describe('Target node ID if condition is true'),
});

export const conditionalTransitionSchema = z.object({
  type: z.literal('conditional'),
  conditions: z.array(conditionalBranchSchema).describe('Array of condition checks (first match wins)'),
  default: z.string().optional().describe('Default target node if no conditions match'),
});

export const loopTransitionSchema = z.object({
  type: z.literal('loop'),
  target: z.string().describe('Target node ID to loop to'),
  maxIterations: z.number().int().positive().describe('Maximum number of loop iterations'),
  exitCondition: z.string().describe('Condition to exit loop (e.g., "${ai_satisfied} === true")'),
  onExit: z.string().describe('Target node ID when loop exits'),
});

export const returnTransitionSchema = z.object({
  type: z.literal('return'),
});

export const endTransitionSchema = z.object({
  type: z.literal('end'),
});

export const transitionSchema = z.discriminatedUnion('type', [
  jumpTransitionSchema,
  conditionalTransitionSchema,
  loopTransitionSchema,
  returnTransitionSchema,
  endTransitionSchema,
]);

/**
 * Flow Node Schema
 */
export const flowNodeSchema = z.object({
  blocks: z.array(blockSchema).describe('Array of blocks to execute in this node'),
  next: transitionSchema.describe('Transition definition for what happens after blocks execute'),
});

/**
 * Page Schema
 */
export const pageSchema = z.object({
  id: z.string().describe('Unique page identifier'),
  title: z.string().describe('Page title'),
  content: z.string().describe('Page content (Draft.js JSON or plain text)'),
  metadata: z.object({
    created: z.number().describe('Timestamp when page was created'),
    updated: z.number().describe('Timestamp when page was last updated'),
    aiEditable: z.boolean().default(true).describe('Whether AI can edit this page'),
  }),
});

/**
 * Session Metadata Schema
 */
export const sessionMetadataSchema = z.object({
  created: z.number().describe('Timestamp when session was created'),
  updated: z.number().describe('Timestamp when session was last updated'),
  currentNode: z.string().optional().describe('Current node ID in the flow'),
  currentNodeBlockIndex: z.number().optional().describe('Current block index within the current node'),
  callStack: z.array(z.string()).default([]).describe('Call stack for return transitions'),
  loopStates: z.record(z.object({
    iterations: z.number().default(0),
    targetNode: z.string(),
  })).default({}).describe('Active loop states by node ID'),
  renderedPositions: z
    .array(
      z.object({
        nodeId: z.string(),
        blockIndex: z.number(),
      })
    )
    .default([])
    .describe('History of executed block positions for deterministic resume'),
  flowHash: z.string().optional().describe('Hash/version of the flow to detect changes'),
});

/**
 * Editor State Schema (separate from flow data, for editor UI state)
 */
export const editorStateSchema = z.object({
  nodePositions: z.record(z.object({
    x: z.number(),
    y: z.number(),
  })).optional().describe('Map of node IDs to their editor positions'),
  viewport: z.object({
    x: z.number().optional(),
    y: z.number().optional(),
    zoom: z.number().optional(),
  }).optional().describe('Editor viewport state (zoom, pan)'),
}).optional().describe('Editor UI state (separate from flow execution data)');

/**
 * Session Data Schema (New Graph-Based Structure)
 */
export const sessionDataSchema = z.object({
  startNode: z.string().describe('Starting node ID for the session'),
  nodes: z.record(flowNodeSchema).describe('Map of node IDs to flow node definitions'),
  variables: z.record(z.union([z.string(), z.number(), z.boolean(), z.array(z.any()), z.record(z.any())])).default({}).describe('Variables used throughout the session'),
  pages: z.record(pageSchema).default({}).describe('Pages that can be created and edited'),
  metadata: sessionMetadataSchema.describe('Session metadata and state'),
  editor: editorStateSchema.optional().describe('Editor UI state (positions, viewport) - separate from flow data'),
}).refine(
  (data) => {
    // Validate that startNode exists in nodes
    if (!data.nodes[data.startNode]) {
      return false;
    }
    // Validate text blocks have either content or data
    for (const node of Object.values(data.nodes)) {
      for (const block of node.blocks) {
        if (block.type === 'text') {
          if (block.content === undefined && block.data === undefined) {
            return false;
          }
        }
        if (block.type === 'background') {
          if (block.color === undefined && block.image === undefined) {
            return false;
          }
        }
      }
    }
    return true;
  },
  {
    message: 'Invalid session structure: startNode must exist, text blocks need content or data, background blocks need color or image.',
  }
);

// Export inferred types
export type AIResponseConfig = z.infer<typeof aiResponseConfigSchema>;
export type HeadingBlock = z.infer<typeof headingBlockSchema>;
export type TextBlock = z.infer<typeof textBlockSchema>;
export type TextInputBlock = z.infer<typeof textInputBlockSchema>;
export type CardStackBlock = z.infer<typeof cardStackBlockSchema>;
export type SelectCardStackBlock = z.infer<typeof selectCardStackBlockSchema>;
export type BackgroundBlock = z.infer<typeof backgroundBlockSchema>;
export type AIProcessBlock = z.infer<typeof aiProcessBlockSchema>;
export type AIBranchBlock = z.infer<typeof aiBranchBlockSchema>;
export type PageBlock = z.infer<typeof pageBlockSchema>;
export type Block = z.infer<typeof blockSchema>;
export type JumpTransition = z.infer<typeof jumpTransitionSchema>;
export type ConditionalBranch = z.infer<typeof conditionalBranchSchema>;
export type ConditionalTransition = z.infer<typeof conditionalTransitionSchema>;
export type LoopTransition = z.infer<typeof loopTransitionSchema>;
export type ReturnTransition = z.infer<typeof returnTransitionSchema>;
export type EndTransition = z.infer<typeof endTransitionSchema>;
export type Transition = z.infer<typeof transitionSchema>;
export type FlowNode = z.infer<typeof flowNodeSchema>;
export type Page = z.infer<typeof pageSchema>;
export type SessionMetadata = z.infer<typeof sessionMetadataSchema>;
export type EditorState = z.infer<typeof editorStateSchema>;
export type SessionData = z.infer<typeof sessionDataSchema>;

