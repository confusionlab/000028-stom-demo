import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

/**
 * Get a session by ID
 */
export const get = query({
  args: { id: v.id("sessions") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

/**
 * Create a new session (V2 only)
 */
export const create = mutation({
  args: {
    userId: v.optional(v.string()),
    version: v.literal(2), // Only V2 is supported
    
    // V2 format
    flowMap: v.any(), // Immutable blueprint
    flowHistory: v.array(v.any()), // Append-only log
    
    metadata: v.object({
      title: v.optional(v.string()),
      description: v.optional(v.string()),
      created: v.number(),
      updated: v.number(),
    }),
  },
  handler: async (ctx, args) => {
    const sessionData: any = {
      userId: args.userId,
      version: 2,
      flowMap: args.flowMap,
      flowHistory: args.flowHistory || [],
      metadata: args.metadata,
    };
    
    return await ctx.db.insert("sessions", sessionData);
  },
});

/**
 * Update an existing session (V2 only)
 */
export const update = mutation({
  args: {
    id: v.id("sessions"),
    version: v.optional(v.literal(2)), // Version tracking
    
    // V2 format
    flowMap: v.optional(v.any()), // Usually immutable, but can be updated on migration
    flowHistory: v.optional(v.array(v.any())), // Append-only log
    
    metadata: v.optional(v.object({
      title: v.optional(v.string()),
      description: v.optional(v.string()),
      created: v.number(),
      updated: v.number(),
    })),
  },
  handler: async (ctx, args) => {
    const { id, ...updates } = args;
    
    // Get existing session
    const existing = await ctx.db.get(id);
    if (!existing) {
      throw new Error(`Session ${id} not found`);
    }
    
    // Ensure it's V2
    if (existing.version !== 2) {
      throw new Error(`Session ${id} is not V2 format. V1 sessions are no longer supported.`);
    }
    
    // For V2, flowHistory should be appended to, not replaced
    if (updates.flowHistory && existing.flowHistory) {
      // Deduplicate by instanceId AND historySeq to prevent duplicates
      const existingInstanceIds = new Set(
        existing.flowHistory.map((entry: any) => entry.instanceId).filter(Boolean)
      );
      const existingHistorySeqs = new Set(
        existing.flowHistory.map((entry: any) => entry.historySeq).filter((seq: any) => seq != null)
      );
      
      // Filter out entries that already exist by instanceId or historySeq
      const newEntries = updates.flowHistory.filter(
        (entry: any) => {
          // Skip if entry has instanceId that already exists
          if (entry.instanceId && existingInstanceIds.has(entry.instanceId)) {
            return false;
          }
          // Skip if entry has historySeq that already exists
          if (entry.historySeq != null && existingHistorySeqs.has(entry.historySeq)) {
            return false;
          }
          return true;
        }
      );
      
      // Append only new entries to existing history
      updates.flowHistory = [...existing.flowHistory, ...newEntries];
    } else if (updates.flowHistory && !existing.flowHistory) {
      // No existing history, just use the new one
      updates.flowHistory = updates.flowHistory;
    }
    
    // Update metadata.updated timestamp
    if (updates.metadata) {
      updates.metadata.updated = Date.now();
    } else {
      // If no metadata provided, just update the timestamp
      if (existing?.metadata) {
        updates.metadata = {
          ...existing.metadata,
          updated: Date.now(),
        };
      }
    }

    await ctx.db.patch(id, updates);
    return await ctx.db.get(id);
  },
});

/**
 * Append history entry to V2 session (efficient for frequent updates)
 */
export const appendHistoryEntry = mutation({
  args: {
    id: v.id("sessions"),
    historyEntry: v.any(), // FlowHistoryEntry
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.id);
    if (!existing) {
      throw new Error(`Session ${args.id} not found`);
    }
    
    if (existing.version !== 2) {
      throw new Error(`Session ${args.id} is not V2 format`);
    }
    
    const currentHistory = existing.flowHistory || [];
    const updatedHistory = [...currentHistory, args.historyEntry];
    
    await ctx.db.patch(args.id, {
      flowHistory: updatedHistory,
      metadata: {
        ...existing.metadata,
        updated: Date.now(),
      },
    });
    
    return await ctx.db.get(args.id);
  },
});

/**
 * Update history entry (for status changes: in_progress -> completed)
 */
export const updateHistoryEntry = mutation({
  args: {
    id: v.id("sessions"),
    instanceId: v.string(),
    updates: v.any(), // Partial FlowHistoryEntry updates
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.id);
    if (!existing) {
      throw new Error(`Session ${args.id} not found`);
    }
    
    if (existing.version !== 2) {
      throw new Error(`Session ${args.id} is not V2 format`);
    }
    
    const currentHistory = existing.flowHistory || [];
    const updatedHistory = currentHistory.map((entry: any) => {
      if (entry.instanceId === args.instanceId) {
        return { ...entry, ...args.updates };
      }
      return entry;
    });
    
    await ctx.db.patch(args.id, {
      flowHistory: updatedHistory,
      metadata: {
        ...existing.metadata,
        updated: Date.now(),
      },
    });
    
    return await ctx.db.get(args.id);
  },
});

/**
 * List sessions for a user (or all if no userId)
 */
export const list = query({
  args: { userId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    if (args.userId) {
      return await ctx.db
        .query("sessions")
        .withIndex("by_user", (q) => q.eq("userId", args.userId))
        .order("desc")
        .collect();
    }
    return await ctx.db
      .query("sessions")
      .withIndex("by_updated")
      .order("desc")
      .collect();
  },
});
