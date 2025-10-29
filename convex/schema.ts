import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  sessions: defineTable({
    userId: v.optional(v.string()),
    startNode: v.string(),
    nodes: v.any(), // Flexible schema for complex node structure
    variables: v.any(),
    pages: v.optional(v.any()),
    metadata: v.object({
      created: v.number(),
      updated: v.number(),
      currentNode: v.optional(v.string()),
      currentNodeBlockIndex: v.optional(v.number()),
      callStack: v.optional(v.array(v.string())),
      loopStates: v.optional(v.any()),
    }),
  })
    .index("by_user", ["userId"])
    .index("by_updated", ["metadata.updated"]),
});

