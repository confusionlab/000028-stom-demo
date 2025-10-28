/**
 * Central export for all block-related types
 */

// Export types from schemas (recommended - uses Zod-inferred types)
export * from './schemas';

// Export validation helpers
export * from './validation';

// Export type guards (backwards compatibility)
export * from './blocks';

// Export example
export { exampleSession } from './example';

