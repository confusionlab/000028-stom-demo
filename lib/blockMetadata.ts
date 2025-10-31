/**
 * Comprehensive block metadata registry
 * Centralized configuration for all block types including visibility, properties, and behavior
 */

import { Block } from '../types/schemas';

/**
 * Block categories for logical grouping
 */
export type BlockCategory = 
  | 'display'        // Display-only blocks that show content
  | 'input'          // Blocks that require user input
  | 'background'     // Background/styling blocks
  | 'processing';    // AI/system processing blocks

/**
 * Flow type - determines execution behavior per Ultimate-Structure.md
 */
export type FlowType = 'AI' | 'display' | 'input';

/**
 * Block metadata configuration
 */
export interface BlockMetadata {
  /** Display name of the block type */
  name: string;
  /** Category grouping */
  category: BlockCategory;
  /** Flow type: AI (fire AI and move on), display (show and wait for Enter), input (wait for user input) */
  flowType: FlowType;
  /** Whether block is visible to user (renders UI) */
  visible: boolean;
  /** Whether block requires user input */
  requiresInput: boolean;
  /** Whether block can be auto-advanced (skipped) for first block logic */
  autoAdvanceable: boolean;
  /** Human-readable description */
  description: string;
  /** Required properties for this block type */
  requiredProps: string[];
  /** Optional properties for this block type */
  optionalProps: string[];
  /** Default values for optional properties */
  defaults?: Record<string, any>;
  /** Whether this block affects the flow state */
  affectsFlow: boolean;
  /** Whether this block processes AI */
  isAIProcessing: boolean;
}

/**
 * Comprehensive block metadata registry
 */
export const BLOCK_METADATA: Record<Block['type'], BlockMetadata> = {
  'heading': {
    name: 'Heading',
    category: 'display',
    flowType: 'display',
    visible: true,
    requiresInput: false,
    autoAdvanceable: true,
    description: 'Large heading with optional top text',
    requiredProps: ['topText', 'mainText'],
    optionalProps: ['textColor'],
    defaults: { textColor: undefined },
    affectsFlow: false,
    isAIProcessing: false,
  },
  'text': {
    name: 'Text',
    category: 'display',
    flowType: 'display',
    visible: true,
    requiresInput: false,
    autoAdvanceable: true,
    description: 'Display markdown text content or variable data',
    requiredProps: [],
    optionalProps: ['content', 'data', 'textColor'],
    defaults: { textColor: undefined },
    affectsFlow: false,
    isAIProcessing: false,
  },
  'text-input': {
    name: 'Text Input',
    category: 'input',
    flowType: 'input',
    visible: true,
    requiresInput: true,
    autoAdvanceable: false,
    description: 'User input field (paragraph, bullet points, or single line)',
    requiredProps: ['prompt', 'inputType', 'data'],
    optionalProps: ['dataFormat', 'ai', 'textColor'],
    defaults: { dataFormat: 'text', textColor: undefined },
    affectsFlow: true,
    isAIProcessing: false,
  },
  'card-stack': {
    name: 'Card Stack',
    category: 'display',
    flowType: 'display',
    visible: true,
    requiresInput: false,
    autoAdvanceable: true,
    description: 'Display a stack of cards from variable data',
    requiredProps: ['data'],
    optionalProps: ['topText', 'bottomText'],
    defaults: {},
    affectsFlow: false,
    isAIProcessing: false,
  },
  'select-card-stack': {
    name: 'Select Card Stack',
    category: 'input',
    flowType: 'input',
    visible: true,
    requiresInput: true,
    autoAdvanceable: false,
    description: 'Interactive card selection (single or multi-select)',
    requiredProps: ['data'],
    optionalProps: ['prompt', 'dataWrite', 'topText', 'bottomText', 'selectType', 'limit'],
    defaults: { selectType: 'single-select' },
    affectsFlow: true,
    isAIProcessing: false,
  },
  'background': {
    name: 'Background',
    category: 'background',
    flowType: 'display',
    visible: false,
    requiresInput: false,
    autoAdvanceable: true,
    description: 'Background color or image marker (invisible, affects styling)',
    requiredProps: [],
    optionalProps: ['color', 'image'],
    defaults: {},
    affectsFlow: false,
    isAIProcessing: false,
  },
  'ai-process': {
    name: 'AI Process',
    category: 'processing',
    flowType: 'AI',
    visible: false,
    requiresInput: false,
    autoAdvanceable: true,
    description: 'Background AI text processing block',
    requiredProps: ['prompt', 'dataRead', 'dataWrite'],
    optionalProps: ['outputType'],
    defaults: { outputType: 'text' },
    affectsFlow: false,
    isAIProcessing: true,
  },
  'ai-branch': {
    name: 'AI Branch',
    category: 'processing',
    flowType: 'AI',
    visible: false,
    requiresInput: false,
    autoAdvanceable: true,
    description: 'Background AI classification for branching logic',
    requiredProps: ['prompt', 'dataRead', 'dataWrite', 'options'],
    optionalProps: [],
    defaults: {},
    affectsFlow: true,
    isAIProcessing: true,
  },
  'page': {
    name: 'Page',
    category: 'background',
    flowType: 'display',
    visible: false,
    requiresInput: false,
    autoAdvanceable: true,
    description: 'Page creation/update/display block (invisible)',
    requiredProps: ['pageId', 'action'],
    optionalProps: ['title', 'content', 'aiEditable'],
    defaults: { aiEditable: true },
    affectsFlow: false,
    isAIProcessing: false,
  },
};

/**
 * Get flow type for a block
 */
export function getFlowType(block: Block): FlowType {
  return BLOCK_METADATA[block.type]?.flowType || 'display';
}

/**
 * Get metadata for a block type
 */
export function getBlockMetadata(block: Block): BlockMetadata {
  return BLOCK_METADATA[block.type];
}

/**
 * Check if a block is visible to the user
 */
export function isBlockVisible(block: Block): boolean {
  return BLOCK_METADATA[block.type]?.visible ?? true;
}

/**
 * Check if a block requires user input
 */
export function requiresUserInput(block: Block): boolean {
  return BLOCK_METADATA[block.type]?.requiresInput ?? false;
}

/**
 * Check if a block can be auto-advanced
 */
export function isAutoAdvanceable(block: Block): boolean {
  return BLOCK_METADATA[block.type]?.autoAdvanceable ?? true;
}

/**
 * Get all block types in a category
 */
export function getBlocksByCategory(category: BlockCategory): Block['type'][] {
  return Object.entries(BLOCK_METADATA)
    .filter(([_, metadata]) => metadata.category === category)
    .map(([type]) => type as Block['type']);
}

/**
 * Get visible block types
 */
export function getVisibleBlockTypes(): Block['type'][] {
  return Object.entries(BLOCK_METADATA)
    .filter(([_, metadata]) => metadata.visible)
    .map(([type]) => type as Block['type']);
}

/**
 * Get invisible block types
 */
export function getInvisibleBlockTypes(): Block['type'][] {
  return Object.entries(BLOCK_METADATA)
    .filter(([_, metadata]) => !metadata.visible)
    .map(([type]) => type as Block['type']);
}

/**
 * Check if block type exists in registry
 */
export function isValidBlockType(type: string): type is Block['type'] {
  return type in BLOCK_METADATA;
}

