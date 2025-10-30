/**
 * Validation helpers for SessionData using Zod
 * Provides detailed error messages and type-safe validation
 * Supports both V1 (SessionData) and V2 (SessionDocument) formats
 */

import { sessionDataSchema, sessionDocumentSchemaV2, blockSchema, SessionData, SessionDocument, Block } from './schemas';
import { ZodError } from 'zod';

/**
 * Validates SessionData (V1) or SessionDocument (V2) and returns the validated data
 * Automatically detects format and uses appropriate schema
 * Throws a detailed ZodError if validation fails
 * 
 * @param data - The data to validate (can be V1 or V2 format)
 * @returns Validated SessionData (V1) or SessionDocument (V2)
 * @throws {ZodError} If validation fails
 */
export function validateSessionData(data: unknown): SessionData | SessionDocument {
  // Check if it's V2 format
  if (typeof data === 'object' && data !== null && 'version' in data && (data as any).version === 2) {
    // V2 format - validate with SessionDocument schema
    return sessionDocumentSchemaV2.parse(data);
  } else {
    // V1 format - validate with SessionData schema
    return sessionDataSchema.parse(data);
  }
}

/**
 * Safely validates SessionData (V1) or SessionDocument (V2) without throwing
 * Returns a result object
 * 
 * @param data - The data to validate
 * @returns Object with success flag and either data or error
 */
export function safeValidateSessionData(data: unknown): 
  | { success: true; data: SessionData | SessionDocument }
  | { success: false; error: ZodError } {
  // Check if it's V2 format
  if (typeof data === 'object' && data !== null && 'version' in data && (data as any).version === 2) {
    // V2 format
    const result = sessionDocumentSchemaV2.safeParse(data);
    if (result.success) {
      return { success: true, data: result.data };
    } else {
      return { success: false, error: result.error };
    }
  } else {
    // V1 format
    const result = sessionDataSchema.safeParse(data);
    if (result.success) {
      return { success: true, data: result.data };
    } else {
      return { success: false, error: result.error };
    }
  }
}

/**
 * Type guard to check if an object is a valid SessionData (V1) or SessionDocument (V2)
 * Uses Zod's safeParse internally
 */
export function isValidSessionData(data: unknown): data is SessionData | SessionDocument {
  return safeValidateSessionData(data).success;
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
 * Formats Zod errors into a readable string
 * Useful for logging or displaying to users
 * 
 * @param error - ZodError instance
 * @returns Formatted error message
 */
export function formatValidationError(error: ZodError): string {
  return error.errors
    .map((err) => {
      const path = err.path.length > 0 ? err.path.join('.') : 'root';
      return `${path}: ${err.message}`;
    })
    .join('\n');
}

