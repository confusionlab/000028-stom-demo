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
 */
export const create = mutation({
  args: {
    userId: v.optional(v.string()),
    flow: v.any(), // { startNode, nodes } - the graph structure
    variables: v.optional(v.any()),
    pages: v.optional(v.any()),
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
    return await ctx.db.insert("sessions", {
      userId: args.userId,
      flow: args.flow,
      variables: args.variables || {},
      pages: args.pages || {},
      metadata: args.metadata,
    });
  },
});

/**
 * Update an existing session
 */
export const update = mutation({
  args: {
    id: v.id("sessions"),
    flow: v.optional(v.any()), // Only update if flow structure changes
    variables: v.optional(v.any()),
    pages: v.optional(v.any()),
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
    
    // Update metadata.updated timestamp
    if (updates.metadata) {
      updates.metadata.updated = Date.now();
    } else {
      // If no metadata provided, just update the timestamp
      const existing = await ctx.db.get(id);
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

