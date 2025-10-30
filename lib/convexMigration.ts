/**
 * Convex Migration Utility
 * Migrates existing V1 sessions to V2 format in Convex database
 */

import { migrateV1ToV2 } from '../lib/migration';

/**
 * Migrate a single Convex session from V1 to V2
 * This should be called from a Convex mutation
 */
export async function migrateSessionToV2(
  ctx: any,
  sessionId: string,
  userId?: string
): Promise<void> {
  const session = await ctx.db.get(sessionId);
  
  if (!session) {
    throw new Error(`Session ${sessionId} not found`);
  }
  
  // Skip if already V2
  if (session.version === 2) {
    console.log(`Session ${sessionId} is already V2`);
    return;
  }
  
  // Convert V1 SessionData to V2 SessionDocument
  const v1Session = {
    startNode: session.flow.startNode,
    nodes: session.flow.nodes,
    variables: session.variables || {},
    pages: session.pages || {},
    metadata: session.metadata,
  };
  
  const v2Session = migrateV1ToV2(v1Session, sessionId, userId);
  
  // Update session in database
  await ctx.db.patch(sessionId, {
    version: 2,
    flowMap: v2Session.flowMap,
    flowHistory: v2Session.flowHistory,
    // Keep V1 fields for backward compatibility during transition
    // They can be removed later once all clients are updated
  });
  
  console.log(`Migrated session ${sessionId} from V1 to V2`);
}

/**
 * Migrate all V1 sessions to V2
 * This should be called from a Convex mutation
 */
export async function migrateAllSessionsToV2(ctx: any): Promise<{ migrated: number; errors: number }> {
  const sessions = await ctx.db.query("sessions").collect();
  
  let migrated = 0;
  let errors = 0;
  
  for (const session of sessions) {
    try {
      if (session.version !== 2) {
        await migrateSessionToV2(ctx, session._id, session.userId);
        migrated++;
      }
    } catch (error) {
      console.error(`Error migrating session ${session._id}:`, error);
      errors++;
    }
  }
  
  return { migrated, errors };
}

