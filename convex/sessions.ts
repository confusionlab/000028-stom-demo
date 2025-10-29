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
    startNode: v.string(),
    nodes: v.any(),
    variables: v.optional(v.any()),
    pages: v.optional(v.any()),
    metadata: v.object({
      created: v.number(),
      updated: v.number(),
      currentNode: v.optional(v.string()),
      callStack: v.optional(v.array(v.string())),
      loopStates: v.optional(v.any()),
    }),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("sessions", {
      userId: args.userId,
      startNode: args.startNode,
      nodes: args.nodes,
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
    startNode: v.optional(v.string()),
    nodes: v.optional(v.any()),
    variables: v.optional(v.any()),
    pages: v.optional(v.any()),
    metadata: v.optional(v.object({
      created: v.number(),
      updated: v.number(),
      currentNode: v.optional(v.string()),
      callStack: v.optional(v.array(v.string())),
      loopStates: v.optional(v.any()),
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

