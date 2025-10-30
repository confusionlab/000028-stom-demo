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
 * Create a new session
 * Supports both V1 (legacy) and V2 (new) formats
 */
export const create = mutation({
  args: {
    userId: v.optional(v.string()),
    version: v.optional(v.number()), // 1 = legacy, 2 = new format
    
    // V1 format (legacy)
    flow: v.optional(v.any()), // { startNode, nodes } - the graph structure
    variables: v.optional(v.any()),
    pages: v.optional(v.any()),
    
    // V2 format (new)
    flowMap: v.optional(v.any()), // Immutable blueprint
    flowHistory: v.optional(v.array(v.any())), // Append-only log
    
    metadata: v.object({
      title: v.optional(v.string()),
      description: v.optional(v.string()),
      created: v.number(),
      updated: v.number(),
      currentNode: v.optional(v.string()),
      currentNodeBlockIndex: v.optional(v.number()),
      callStack: v.optional(v.array(v.string())),
      loopStates: v.optional(v.any()),
      renderedPositions: v.optional(v.array(v.object({ nodeId: v.string(), blockIndex: v.number() }))),
      flowHash: v.optional(v.string()),
    }),
  },
  handler: async (ctx, args) => {
    const version = args.version || 1; // Default to V1 for backward compatibility
    
    const sessionData: any = {
      userId: args.userId,
      version,
      metadata: args.metadata,
    };
    
    if (version === 2) {
      // V2 format
      sessionData.flowMap = args.flowMap;
      sessionData.flowHistory = args.flowHistory || [];
    } else {
      // V1 format (legacy)
      sessionData.flow = args.flow;
      sessionData.variables = args.variables || {};
      sessionData.pages = args.pages || {};
    }
    
    return await ctx.db.insert("sessions", sessionData);
  },
});

/**
 * Update an existing session
 * Supports both V1 (legacy) and V2 (new) formats
 */
export const update = mutation({
  args: {
    id: v.id("sessions"),
    version: v.optional(v.number()), // Version tracking
    
    // V1 format (legacy)
    flow: v.optional(v.any()), // Only update if flow structure changes
    variables: v.optional(v.any()),
    pages: v.optional(v.any()),
    
    // V2 format (new)
    flowMap: v.optional(v.any()), // Usually immutable, but can be updated on migration
    flowHistory: v.optional(v.array(v.any())), // Append-only log
    
    metadata: v.optional(v.object({
      title: v.optional(v.string()),
      description: v.optional(v.string()),
      created: v.number(),
      updated: v.number(),
      currentNode: v.optional(v.string()),
      currentNodeBlockIndex: v.optional(v.number()),
      callStack: v.optional(v.array(v.string())),
      loopStates: v.optional(v.any()),
      renderedPositions: v.optional(v.array(v.object({ nodeId: v.string(), blockIndex: v.number() }))),
      flowHash: v.optional(v.string()),
    })),
  },
  handler: async (ctx, args) => {
    const { id, ...updates } = args;
    
    // Get existing session to check version
    const existing = await ctx.db.get(id);
    if (!existing) {
      throw new Error(`Session ${id} not found`);
    }
    
    const version = args.version || existing.version || 1;
    
    // Include version in update if provided
    if (args.version !== undefined) {
      updates.version = version;
    }
    
    // For V2, flowHistory should be appended to, not replaced
    if (version === 2 && updates.flowHistory && existing.flowHistory) {
      // Append new entries to existing history
      updates.flowHistory = [...existing.flowHistory, ...updates.flowHistory];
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

