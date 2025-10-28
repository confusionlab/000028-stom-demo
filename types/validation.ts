/**
 * Validation helpers for SessionData using Zod
 * Provides detailed error messages and type-safe validation
 */

import { sessionDataSchema, blockSchema, SessionData, Block } from './schemas';
import { ZodError } from 'zod';

/**
 * Validates SessionData and returns the validated data
 * Throws a detailed ZodError if validation fails
 * 
 * @param data - The data to validate
 * @returns Validated SessionData
 * @throws {ZodError} If validation fails
 * 
 * @example
 * ```ts
 * try {
 *   const session = validateSessionData(jsonData);
 *   // session is now typed as SessionData
 * } catch (error) {
 *   if (error instanceof ZodError) {
 *     console.error('Validation errors:', error.errors);
 *   }
 * }
 * ```
 */
export function validateSessionData(data: unknown): SessionData {
  return sessionDataSchema.parse(data);
}

/**
 * Safely validates SessionData without throwing
 * Returns a result object
 * 
 * @param data - The data to validate
 * @returns Object with success flag and either data or error
 * 
 * @example
 * ```ts
 * const result = safeValidateSessionData(jsonData);
 * if (result.success) {
 *   // result.data is typed as SessionData
 * } else {
 *   // result.error contains ZodError with details
 * }
 * ```
 */
export function safeValidateSessionData(data: unknown): 
  | { success: true; data: SessionData }
  | { success: false; error: ZodError } {
  const result = sessionDataSchema.safeParse(data);
  if (result.success) {
    return { success: true, data: result.data };
  } else {
    return { success: false, error: result.error };
  }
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
 * Type guard to check if an object is a valid SessionData
 * Uses Zod's safeParse internally
 */
export function isValidSessionData(data: unknown): data is SessionData {
  return sessionDataSchema.safeParse(data).success;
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

