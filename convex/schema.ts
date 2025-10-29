import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  sessions: defineTable({
    userId: v.optional(v.string()),
    // Flow structure - relatively static, stored as single JSON for simplicity
    flow: v.any(), // Contains: { startNode, nodes } - the graph structure
    // Dynamic data - frequently updated, kept separate for partial updates
    variables: v.any(), // User inputs and AI outputs
    pages: v.optional(v.any()), // Editable pages
    // Metadata - indexed and queried frequently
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
  })
    .index("by_user", ["userId"])
    .index("by_updated", ["metadata.updated"]),
});

