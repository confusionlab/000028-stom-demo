import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  sessions: defineTable({
    userId: v.optional(v.string()),
    
    // Version tracking
    version: v.optional(v.number()), // 1 = legacy, 2 = new format
    
    // V1 format (legacy) - kept for backward compatibility
    flow: v.optional(v.any()), // { startNode, nodes } - the graph structure
    variables: v.optional(v.any()), // User inputs and AI outputs
    pages: v.optional(v.any()), // Editable pages
    
    // V2 format (new) - flowMap and flowHistory are separate
    flowMap: v.optional(v.any()), // Immutable blueprint: { version, hash, start, nodes }
    flowHistory: v.optional(v.array(v.any())), // Append-only log of executed blocks
    
    // Metadata - indexed and queried frequently
    metadata: v.object({
      title: v.optional(v.string()),
      description: v.optional(v.string()),
      created: v.number(),
      updated: v.number(),
      
      // V1 metadata fields (legacy)
      currentNode: v.optional(v.string()),
      currentNodeBlockIndex: v.optional(v.number()),
      callStack: v.optional(v.array(v.string())),
      loopStates: v.optional(v.any()),
      renderedPositions: v.optional(v.array(v.object({ nodeId: v.string(), blockIndex: v.number() }))),
      flowHash: v.optional(v.string()),
    }),
  })
    .index("by_user", ["userId"])
    .index("by_updated", ["metadata.updated"]),
});

