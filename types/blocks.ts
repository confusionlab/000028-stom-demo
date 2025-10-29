/**
 * Type definitions for session blocks and their props
 * 
 * This file re-exports types from schemas.ts which uses Zod for type inference.
 * The schemas provide both runtime validation and compile-time type safety.
 * 
 * @deprecated Import directly from './schemas' or use the validation helpers from './validation'
 * This file is kept for backwards compatibility.
 * 
 * @example
 * ```json
 * {
 *   "flow": [
 *     {
 *       "type": "heading",
 *       "topText": "Welcome",
 *       "mainText": "Title"
 *     }
 *   ],
 *   "data": {}
 * }
 * ```
 */

// Re-export types from schemas for backwards compatibility
export type {
  AIProcessingConfig,
  AIResponseConfig,
  HeadingBlock,
  TextBlock,
  TextInputBlock,
  CardStackBlock,
  SelectCardStackBlock,
  BackgroundBlock,
  AIProcessBlock,
  AIBranchBlock,
  PageBlock,
  Block,
  JumpTransition,
  ConditionalBranch,
  ConditionalTransition,
  LoopTransition,
  ReturnTransition,
  EndTransition,
  Transition,
  FlowNode,
  Page,
  SessionMetadata,
  SessionData,
} from './schemas';

/**
 * Type guard helpers for type narrowing
 * These are simple runtime checks that work with the Zod-inferred types
 */
import type { Block, HeadingBlock, TextBlock, TextInputBlock, CardStackBlock, SelectCardStackBlock, BackgroundBlock } from './schemas';

export function isHeadingBlock(block: Block): block is HeadingBlock {
  return block.type === 'heading';
}

export function isTextBlock(block: Block): block is TextBlock {
  return block.type === 'text';
}

export function isTextInputBlock(block: Block): block is TextInputBlock {
  return block.type === 'text-input';
}

export function isCardStackBlock(block: Block): block is CardStackBlock {
  return block.type === 'card-stack';
}

export function isSelectCardStackBlock(block: Block): block is SelectCardStackBlock {
  return block.type === 'select-card-stack';
}

export function isBackgroundBlock(block: Block): block is BackgroundBlock {
  return block.type === 'background';
}
