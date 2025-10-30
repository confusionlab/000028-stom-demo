/**
 * Zod schemas for session blocks
 * Types are inferred from these schemas to ensure runtime and compile-time safety match
 */

import { z } from 'zod';

/**
 * Data Format Types
 * Defines how data is structured and stored
 */
export const dataFormatSchema = z.enum([
  'text',        // Plain string
  'array',       // Array of strings
  'kv',          // Key-value pairs: [{ key: string, value?: string }]
  'object',      // Complex object (e.g., card objects)
  'json',        // JSON data (arbitrary structure)
  'cards',       // Array of card objects (specific type)
]);

export type DataFormat = z.infer<typeof dataFormatSchema>;

/**
 * Block Data Type Schema (for reading)
 * Specifies expected type when reading variables in blocks
 */
export const blockDataTypeSchema = z.enum([
  'text',
  'array',
  'object',
  'json',
  'cards',
]);

export type BlockDataType = z.infer<typeof blockDataTypeSchema>;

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
 * V1: Legacy schema (no key/displayName)
 */
const baseBlockSchema = z.object({
  type: z.string(),
  textColor: z.enum(['white', 'black']).optional().describe('Override text color for this block (defaults to automatic based on background)'),
});

/**
 * Base Block Schema V2 (with key and displayName)
 * Used for refactored FlowMap structure
 */
const baseBlockSchemaV2 = baseBlockSchema.extend({
  key: z.string().describe('Auto-generated unique ID (UUID, ULID, or sequential) - immutable once created'),
  displayName: z.string().optional().describe('UI display name (can change) - optional, for authoring convenience'),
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
  content: z.string().optional().describe('Static markdown content to display (use either content or dataRead, not both)'),
  dataRead: z.string().optional().describe('Variable name to read and display instead of static content'),
  dataType: blockDataTypeSchema.optional().describe('Expected data type (optional, inferred if not specified)'),
});

/**
 * Text Input Block Schema
 */
export const textInputBlockSchema = baseBlockSchema.extend({
  type: z.literal('text-input'),
  prompt: z.string().describe('Question or prompt displayed to the user'),
  inputType: z.enum(['bullet-points', 'paragraph']).describe('Type of input field'),
  dataWrite: z.string().describe('Variable name where user input will be stored'),
  dataFormat: dataFormatSchema.default('text').describe('Format to store data: text (plain text), array (array of lines), kv (key-value pairs), object (complex object), json (arbitrary JSON)'),
});

/**
 * Card Stack Block Schema
 */
export const cardStackBlockSchema = baseBlockSchema.extend({
  type: z.literal('card-stack'),
  dataRead: z.string().describe('Variable name containing array of card objects'),
  dataType: z.literal('cards').default('cards').describe('Expected data type: array of card objects'),
  topText: z.string().optional().describe('Optional text to display at top of each card'),
  bottomText: z.string().optional().describe('Optional text to display at bottom of each card'),
});

/**
 * Select Card Stack Block Schema
 */
export const selectCardStackBlockSchema = baseBlockSchema.extend({
  type: z.literal('select-card-stack'),
  prompt: z.string().optional().describe('Optional prompt text displayed above the card stack'),
  dataRead: z.string().optional().describe('Variable name containing array of available card objects (alternative to inline cards)'),
  cards: z.array(z.object({
    textContent: z.string().describe('Main text content of the card'),
    bgColor: z.string().optional().describe('Background color (CSS color value)'),
    textTop: z.string().optional().describe('Optional text to display at top of card'),
    textBottom: z.string().optional().describe('Optional text to display at bottom of card'),
    imageUrl: z.string().optional().describe('Optional image URL for the card'),
  })).optional().describe('Inline array of card objects (alternative to dataRead variable)'),
  dataWrite: z.string().describe('Variable name where selected cards will be stored'),
  dataFormat: dataFormatSchema.default('text').describe('Format to store selection: text (just textContent), array (array of textContent strings), cards (full card objects)'),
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
 * Flow Node Schema V2 (with key and displayName)
 * Used for refactored FlowMap structure
 */
export const flowNodeSchemaV2 = z.object({
  key: z.string().describe('Immutable stable key in flow-map'),
  displayName: z.string().optional().describe('UI display name (can change)'),
  blocks: z.array(z.any()).describe('Array of BlockDef blocks to execute in this node'),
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
    // Validate text blocks have either content or dataRead
    for (const node of Object.values(data.nodes)) {
      for (const block of node.blocks) {
        if (block.type === 'text') {
          if (block.content === undefined && block.dataRead === undefined) {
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

// ============================================================================
// V2 Refactored Schemas (Flow History + Flow Map separation)
// ============================================================================

/**
 * Data Source Type
 */
export const dataSourceSchema = z.enum(['user', 'ai', 'system', 'runtime']);

/**
 * Data Type
 */
export const dataTypeSchema = z.enum(['string', 'number', 'boolean', 'json', 'file', 'ref']);

/**
 * Data Item Schema (stored in flowHistory)
 */
export const dataItemSchema = z.object({
  name: z.string().describe('Data name'),
  value: z.unknown().describe('Data value (string | number | boolean | object | file ref)'),
  type: dataTypeSchema.describe('Required logical type'),
  source: dataSourceSchema.describe('Source of the data'),
  createdAt: z.string().describe('ISO timestamp'),
  sensitive: z.boolean().optional().describe('Marks PII/sensitive data'),
  tags: z.array(z.string()).optional().describe('For categorization/filtering'),
});

/**
 * Block Type Schema
 */
export const blockTypeSchema = z.enum([
  'heading',
  'text',
  'text-input',
  'card-stack',
  'select-card-stack',
  'background',
  'ai-process',
  'ai-branch',
  'page',
]);

/**
 * Data Definition Schema (declared in flowMap)
 */
export const dataDefSchema = z.object({
  name: z.string(),
  type: dataTypeSchema,
  from: dataSourceSchema,
  required: z.boolean().optional(),
  many: z.boolean().optional().describe('Block may produce multiple items under the same name'),
  sensitive: z.boolean().optional().describe('Default sensitive flag for this data name'),
  description: z.string().optional(),
  validation: z.object({
    schema: z.unknown().optional().describe('JSON Schema for validation'),
    min: z.number().optional(),
    max: z.number().optional(),
    pattern: z.string().optional(),
  }).optional(),
});

/**
 * Block Definition Schemas V2 (for flowMap)
 * Each block type extends baseBlockSchemaV2 and includes key/displayName
 */
export const headingBlockSchemaV2 = baseBlockSchemaV2.extend({
  type: z.literal('heading'),
  topText: z.string().describe('Small text displayed above the main heading'),
  mainText: z.string().describe('Large main heading text'),
  dataDefs: z.array(dataDefSchema).optional(),
  exports: z.array(z.object({
    internal: z.string(),
    public: z.string(),
  })).optional(),
  schemaVersion: z.string().optional(),
});

export const textBlockSchemaV2 = baseBlockSchemaV2.extend({
  type: z.literal('text'),
  content: z.string().optional().describe('Static markdown content to display (use either content or dataRead, not both)'),
  dataRead: z.string().optional().describe('Variable name to read and display instead of static content'),
  dataType: blockDataTypeSchema.optional().describe('Expected data type (optional, inferred if not specified)'),
  dataDefs: z.array(dataDefSchema).optional(),
  exports: z.array(z.object({
    internal: z.string(),
    public: z.string(),
  })).optional(),
  schemaVersion: z.string().optional(),
});

export const textInputBlockSchemaV2 = baseBlockSchemaV2.extend({
  type: z.literal('text-input'),
  prompt: z.string().describe('Question or prompt displayed to the user'),
  inputType: z.enum(['bullet-points', 'paragraph']).describe('Type of input field'),
  dataWrite: z.string().describe('Variable name where user input will be stored'),
  dataFormat: dataFormatSchema.default('text').describe('Format to store data: text (plain text), array (array of lines), kv (key-value pairs), object (complex object), json (arbitrary JSON)'),
  dataDefs: z.array(dataDefSchema).optional(),
  exports: z.array(z.object({
    internal: z.string(),
    public: z.string(),
  })).optional(),
  schemaVersion: z.string().optional(),
});

export const cardStackBlockSchemaV2 = baseBlockSchemaV2.extend({
  type: z.literal('card-stack'),
  dataRead: z.string().describe('Variable name containing array of card objects'),
  dataType: z.literal('cards').default('cards').describe('Expected data type: array of card objects'),
  topText: z.string().optional().describe('Optional text to display at top of each card'),
  bottomText: z.string().optional().describe('Optional text to display at bottom of each card'),
  dataDefs: z.array(dataDefSchema).optional(),
  exports: z.array(z.object({
    internal: z.string(),
    public: z.string(),
  })).optional(),
  schemaVersion: z.string().optional(),
});

// Base schema for select-card-stack without refine
const selectCardStackBlockSchemaV2Base = baseBlockSchemaV2.extend({
  type: z.literal('select-card-stack'),
  prompt: z.string().optional().describe('Optional prompt text displayed above the card stack'),
  dataRead: z.string().optional().describe('Variable name containing array of available card objects (alternative to inline cards)'),
  cards: z.array(z.object({
    textContent: z.string().describe('Main text content of the card'),
    bgColor: z.string().optional().describe('Background color (CSS color value)'),
    textTop: z.string().optional().describe('Optional text to display at top of card'),
    textBottom: z.string().optional().describe('Optional text to display at bottom of card'),
    imageUrl: z.string().optional().describe('Optional image URL for the card'),
  })).optional().describe('Inline array of card objects (alternative to dataRead variable)'),
  dataWrite: z.string().describe('Variable name where selected cards will be stored'),
  dataFormat: dataFormatSchema.default('text').describe('Format to store selection: text (just textContent), array (array of textContent strings), cards (full card objects)'),
  topText: z.string().optional().describe('Optional text to display at top of each card'),
  bottomText: z.string().optional().describe('Optional text to display at bottom of each card'),
  selectType: z.enum(['single-select', 'multi-select']).optional().describe('Selection mode: single-select (submit immediately) or multi-select (requires Enter/Cmd+Enter)'),
  limit: z.number().int().positive().optional().describe('Maximum number of cards that can be selected (for multi-select only)'),
  dataDefs: z.array(dataDefSchema).optional(),
  exports: z.array(z.object({
    internal: z.string(),
    public: z.string(),
  })).optional(),
  schemaVersion: z.string().optional(),
});

export const selectCardStackBlockSchemaV2 = selectCardStackBlockSchemaV2Base;

export const backgroundBlockSchemaV2 = baseBlockSchemaV2.extend({
  type: z.literal('background'),
  color: z.string().optional().describe('Background color (CSS color value, e.g., "#ffffff", "rgb(255, 255, 255)")'),
  image: z.string().optional().describe('Path to background image (relative to public folder)'),
  dataDefs: z.array(dataDefSchema).optional(),
  exports: z.array(z.object({
    internal: z.string(),
    public: z.string(),
  })).optional(),
  schemaVersion: z.string().optional(),
});

export const aiProcessBlockSchemaV2 = baseBlockSchemaV2.extend({
  type: z.literal('ai-process'),
  prompt: z.string().describe('Prompt template for AI processing (can include ${variable} references)'),
  dataRead: z.string().describe('Variable name to read input data from'),
  dataWrite: z.string().describe('Variable name to write AI output to (auto-created if not exists)'),
  outputType: z.enum(['text', 'json']).default('text').describe('Type of output expected from AI'),
  dataDefs: z.array(dataDefSchema).optional(),
  exports: z.array(z.object({
    internal: z.string(),
    public: z.string(),
  })).optional(),
  schemaVersion: z.string().optional(),
});

export const aiBranchBlockSchemaV2 = baseBlockSchemaV2.extend({
  type: z.literal('ai-branch'),
  prompt: z.string().describe('Classification prompt for AI'),
  dataRead: z.string().describe('Variable name to read input data from'),
  dataWrite: z.string().describe('Variable name to store classification result'),
  options: z.array(z.string()).describe('Possible classification values (e.g., ["positive", "negative", "neutral"])'),
  dataDefs: z.array(dataDefSchema).optional(),
  exports: z.array(z.object({
    internal: z.string(),
    public: z.string(),
  })).optional(),
  schemaVersion: z.string().optional(),
});

export const pageBlockSchemaV2 = baseBlockSchemaV2.extend({
  type: z.literal('page'),
  pageId: z.string().describe('Unique identifier for the page'),
  action: z.enum(['create', 'update', 'display']).describe('Action to perform on the page'),
  title: z.string().optional().describe('Page title (for create/update)'),
  content: z.string().optional().describe('Page content (for create/update, can include ${variable} references)'),
  aiEditable: z.boolean().default(true).describe('Whether AI can edit this page'),
  dataDefs: z.array(dataDefSchema).optional(),
  exports: z.array(z.object({
    internal: z.string(),
    public: z.string(),
  })).optional(),
  schemaVersion: z.string().optional(),
});

/**
 * Block Definition Schema V2 (discriminated union of all block types)
 */
export const blockDefSchemaV2 = z.discriminatedUnion('type', [
  headingBlockSchemaV2,
  textBlockSchemaV2,
  textInputBlockSchemaV2,
  cardStackBlockSchemaV2,
  selectCardStackBlockSchemaV2,
  backgroundBlockSchemaV2,
  aiProcessBlockSchemaV2,
  aiBranchBlockSchemaV2,
  pageBlockSchemaV2,
]);

/**
 * Node Definition Schema V2 (for flowMap)
 */
export const nodeDefSchemaV2 = z.object({
  key: z.string().describe('Immutable stable key in flow-map'),
  displayName: z.string().optional().describe('UI display name (can change)'),
  blocks: z.array(blockDefSchemaV2).describe('Ordered array of blocks (executed linearly)'),
  next: transitionSchema.describe('Transition to next node (handles branching/loops)'),
});

/**
 * Flow Map Schema V2
 */
export const flowMapSchemaV2 = z.object({
  version: z.string().describe('Semver for map schema'),
  hash: z.string().describe('Content hash for integrity'),
  start: z.string().describe('Starting node key'),
  nodes: z.record(nodeDefSchemaV2).describe('Dictionary of nodes by key'),
});

/**
 * Flow History Entry Schema V2
 */
export const flowHistoryEntrySchemaV2 = z.object({
  instanceId: z.string().describe('Unique id for this execution (UUID v4 or ULID)'),
  historySeq: z.number().describe('Monotonic sequence for ordering'),
  blockKey: z.string().describe('References BlockDef.key'),
  type: blockTypeSchema,
  startedAt: z.string().describe('ISO timestamp'),
  endedAt: z.string().optional(),
  status: z.enum(['completed', 'skipped', 'error', 'in_progress']),
  loopContextId: z.string().optional().describe('Correlates iterations'),
  iteration: z.number().optional().describe('Monotonically increasing within a loop context'),
  parentInstanceId: z.string().optional().describe('e.g., loop or caller block instance'),
  retryOf: z.string().optional().describe('If retry, instanceId of original attempt'),
  retryIndex: z.number().optional().describe('Attempt number (0-indexed)'),
  decision: z.object({
    condition: z.string().optional().describe('Original expression'),
    conditionHash: z.string().optional().describe('Normalized hash for dedup'),
    evaluatedExpression: z.string().optional().describe('Resolved expression with values'),
    variableBindings: z.record(z.unknown()).optional().describe('Snapshot of variables used'),
    result: z.boolean().optional(),
    branch: z.string().optional(),
  }).optional(),
  data: z.array(dataItemSchema).describe('Per-instance data'),
  aiMetadata: z.object({
    model: z.string(),
    temperature: z.number().optional(),
    topP: z.number().optional(),
    seed: z.union([z.number(), z.null()]).optional(),
    tokensUsed: z.number().optional(),
    responseId: z.string().optional(),
    toolCalls: z.array(z.object({
      name: z.string(),
      arguments: z.unknown(),
    })).optional(),
  }).optional().describe('For AI blocks'),
  error: z.object({
    message: z.string(),
    code: z.string().optional(),
    stack: z.string().optional(),
  }).nullable().optional(),
  displaySnapshot: z.record(z.unknown()).describe('REQUIRED: Snapshot of displayed content for perfect restoration'),
  prevHash: z.string().optional().describe('Hash of previous entry (tamper-evident chain)'),
  hash: z.string().optional().describe('Hash of this entry'),
});

/**
 * Session Document Schema V2
 */
export const sessionDocumentSchemaV2 = z.object({
  id: z.string(),
  version: z.number().describe('Document format version (bump to 2 for this refactor)'),
  schemaVersion: z.string().describe('Semantic version for schema evolution'),
  sessionId: z.string().optional().describe('Runtime session identifier'),
  userId: z.string().optional().describe('User identifier'),
  createdAt: z.string().describe('ISO timestamp'),
  updatedAt: z.string().optional(),
  flowMap: flowMapSchemaV2,
  flowHistory: z.array(flowHistoryEntrySchemaV2),
  metadata: z.record(z.unknown()).optional(),
  editor: editorStateSchema.optional().describe('Editor UI state (positions, viewport) - separate from flow data'),
});

// Export inferred types
export type DataSource = z.infer<typeof dataSourceSchema>;
export type DataType = z.infer<typeof dataTypeSchema>;
export type DataItem = z.infer<typeof dataItemSchema>;
export type BlockType = z.infer<typeof blockTypeSchema>;
export type DataDef = z.infer<typeof dataDefSchema>;
export type BlockDef = z.infer<typeof blockDefSchemaV2>;
export type NodeDef = z.infer<typeof nodeDefSchemaV2>;
export type FlowMap = z.infer<typeof flowMapSchemaV2>;
export type FlowHistoryEntry = z.infer<typeof flowHistoryEntrySchemaV2>;
export type SessionDocument = z.infer<typeof sessionDocumentSchemaV2>;

