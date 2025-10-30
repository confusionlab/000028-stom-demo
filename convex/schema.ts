import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  sessions: defineTable({
    userId: v.optional(v.string()),
    
    // Version tracking - all sessions are V2 now
    version: v.number(), // Must be 2
    
    // V2 format - flowMap and flowHistory are separate
    flowMap: v.any(), // Immutable blueprint: { version, hash, start, nodes }
    flowHistory: v.array(v.any()), // Append-only log of executed blocks
    
    // Metadata - indexed and queried frequently
    metadata: v.object({
      title: v.optional(v.string()),
      description: v.optional(v.string()),
      created: v.number(),
      updated: v.number(),
      // V2 doesn't store currentNode/currentNodeBlockIndex in metadata
      // These are derived from flowHistory
    }),
    
    // Editor state (optional)
    editor: v.optional(v.object({
      nodePositions: v.optional(v.any()),
      viewport: v.optional(v.any()),
    })),
  })
    .index("by_user", ["userId"])
    .index("by_updated", ["metadata.updated"]),
});
