/**
 * Validation helpers for SessionDocument (V2) using Zod
 * Provides detailed error messages and type-safe validation
 */

import { sessionDocumentSchemaV2, blockSchema, SessionDocument, Block } from './schemas';
import { ZodError } from 'zod';

/**
 * Validates SessionDocument (V2) and returns the validated data
 * Throws a detailed ZodError if validation fails
 * 
 * @param data - The data to validate (must be V2 format)
 * @returns Validated SessionDocument
 * @throws {ZodError} If validation fails
 */
export function validateSessionData(data: unknown): SessionDocument {
  return sessionDocumentSchemaV2.parse(data);
}

/**
 * Safely validates SessionDocument (V2) without throwing
 * Returns a result object
 * 
 * @param data - The data to validate
 * @returns Object with success flag and either data or error
 */
export function safeValidateSessionData(data: unknown): 
  | { success: true; data: SessionDocument }
  | { success: false; error: ZodError } {
  const result = sessionDocumentSchemaV2.safeParse(data);
  if (result.success) {
    return { success: true, data: result.data };
  } else {
    return { success: false, error: result.error };
  }
}

/**
 * Type guard to check if an object is a valid SessionDocument (V2)
 * Uses Zod's safeParse internally
 */
export function isValidSessionData(data: unknown): data is SessionDocument {
  return sessionDocumentSchemaV2.safeParse(data).success;
}

/**
 * Validates a single Block
 * 
 * @param block - The block to validate
 * @returns Validated Block
 * @throws {ZodError} If validation fails
 */
export function validateBlock(block: unknown): Block {
  return blockSchema.parse(block);
}

/**
 * Safely validates a Block without throwing
 * 
 * @param block - The block to validate
 * @returns Object with success flag and either data or error
 */
export function safeValidateBlock(block: unknown):
  | { success: true; data: Block }
  | { success: false; error: ZodError } {
  const result = blockSchema.safeParse(block);
  if (result.success) {
    return { success: true, data: result.data };
  } else {
    return { success: false, error: result.error };
  }
}

/**
 * Type guard to check if an object is a valid Block
 * Uses Zod's safeParse internally
 */
export function isValidBlock(block: unknown): block is Block {
  return blockSchema.safeParse(block).success;
}

/**
 * Formats a ZodError into a readable string
 * 
 * @param error - The ZodError to format
 * @returns Formatted error message
 */
export function formatValidationError(error: ZodError): string {
  return error.errors.map(err => {
    const path = err.path.join('.');
    return `${path}: ${err.message}`;
  }).join('\n');
}
