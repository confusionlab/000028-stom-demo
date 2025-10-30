## Flow Data Refactor Proposal

This document proposes a new JSON data model that separates the executable blueprint of a flow from the immutable record of what actually happened, and introduces per-block data containers.

### Goals

- **Separate plan vs. record**: Distinguish the navigational blueprint (flow-map) from the executed trace (flow-history).
- **Per-block data containers**: Each executed block instance owns its inputs/outputs in history, enabling loops/recursion without clobbering global state.
- **Deterministic restore**: History is the source of truth to reconstruct/rewind any session.
- **Simpler authoring**: Reduce manual variable wiring through named data written by blocks.

## Core Concepts

### Flow Map (plan)

- The canonical blueprint of the experience: blocks, their types, content/config, and edges that describe possible transitions.
- Blocks may declare expected data they will produce/consume, including prompts for AI blocks and input requirements for user input blocks.
- Represents unrealized state: no user responses or AI outputs are stored here.
- Renames current `nodes` to `flowMap.blocks` and adds a `flowMap.start` pointer.

### Flow History (record)

- An ordered log of executed block instances. Each entry is an immutable snapshot of:
  - The `blockKey` from the flow-map that was executed
  - A unique `instanceId` for that specific execution
  - Timestamps and status
  - Data captured during execution (input values, AI prompts and responses, derived values)
- For loops/conditions, multiple history entries can reference the same `blockKey` with different `instanceId`s.
- History is definitive for replay/restore; flow-map describes possibilities.

### Data Model (per block instance)

- Blocks write named data items (e.g., `userName`, `aiResponse`) into their own history entry.
- Other blocks can read data by `data-name` with selection strategies:
  - `latest` (most recent in chronological history)
  - `all` (array of all values with indices)
  - `nth` (e.g., the k-th value)
- Reads can be optionally scoped (e.g., latest from a specific `blockKey`, or within a loop context).

## Top-level JSON Shape (proposed)

```json
{
  "id": "session-id-or-template-id",
  "version": 2,
  "flowMap": {
    "start": "greet",
    "blocks": [
      {
        "key": "greet",
        "type": "text",
        "content": { "text": "Good morning!" },
        "next": "askName"
      },
      {
        "key": "askName",
        "type": "input",
        "content": { "label": "What's your name?" },
        "dataDefs": [
          { "name": "userName", "type": "string", "from": "user", "required": true }
        ],
        "next": "aiReply"
      },
      {
        "key": "aiReply",
        "type": "ai",
        "content": {
          "model": "gpt-4o",
          "prompt": "Say hello to {{data.userName.latest}}"
        },
        "dataDefs": [
          { "name": "aiPrompt", "type": "string", "from": "system" },
          { "name": "aiResponse", "type": "string", "from": "ai" }
        ],
        "next": null
      }
    ]
  },
  "flowHistory": []
}
```

## Flow History Entry (proposed)

```json
{
  "instanceId": "i-03a1b2c",            
  "blockKey": "aiReply",                
  "type": "ai",                         
  "startedAt": "2025-10-30T08:15:10.123Z",
  "endedAt": "2025-10-30T08:15:10.987Z",
  "status": "completed",                
  "loopContextId": "loop-7a9" ,         
  "iteration": 2,                         
  "parentInstanceId": "i-parent-01",    
  "decision": {                          
    "condition": "{{data.score.latest}} > 0.7",
    "result": true,
    "branch": "positive"
  },
  "data": [                               
    { "name": "aiPrompt", "value": "Say hello to Alex", "type": "string", "source": "system", "createdAt": "2025-10-30T08:15:10.200Z" },
    { "name": "aiResponse", "value": "Hello, Alex!", "type": "string", "source": "ai", "createdAt": "2025-10-30T08:15:10.800Z" }
  ],
  "error": null
}
```

Notes:
- `loopContextId`, `iteration`, and `parentInstanceId` are optional, used for loops/recursion to correlate related entries.
- `decision` is recorded for branch/condition blocks to make restores deterministic.

## TypeScript Types (reference)

```ts
type DataSource = "user" | "ai" | "system" | "runtime";

type DataItem = {
  name: string;
  value: unknown;               // string | number | boolean | object | file ref
  type?: string;                // optional logical type ("string", "json", "file", etc.)
  source: DataSource;
  createdAt: string;            // ISO timestamp
};

type BlockType =
  | "text"
  | "input"
  | "ai"
  | "branch"      // evaluates conditions and chooses next
  | "loop"        // repeats inner blocks
  | "background"  // visual/style only
  | string;        // extensible

type DataDef = {
  name: string;
  type: string;                 // logical type, not TS type
  from: DataSource;             // who/what produces this data
  required?: boolean;
  many?: boolean;               // block may produce multiple items under the same name
  description?: string;
};

type BlockDef = {
  key: string;                  // stable key in flow-map
  type: BlockType;
  content: Record<string, unknown>; // block config, prompts, UI text, etc.
  next?: string | null;         // simple linear next
  nextByCondition?: Array<{ when: string; next: string }>; // for branching
  dataDefs?: DataDef[];         // expected data declarations
};

type FlowMap = {
  start: string;                // starting block key
  blocks: BlockDef[];
};

type FlowHistoryEntry = {
  instanceId: string;           // unique id for this execution
  blockKey: string;             // references BlockDef.key
  type: BlockType;
  startedAt: string;
  endedAt?: string;
  status: "completed" | "skipped" | "error" | "in_progress";
  loopContextId?: string;       // correlates iterations
  iteration?: number;           // monotonically increasing within a loop context
  parentInstanceId?: string;    // e.g., loop or caller block instance
  decision?: { condition?: string; result?: boolean; branch?: string };
  data: DataItem[];             // per-instance data
  error?: { message: string; code?: string } | null;
};

type SessionDocument = {
  id: string;
  version: number;              // bump to 2 for this refactor
  flowMap: FlowMap;
  flowHistory: FlowHistoryEntry[];
  metadata?: Record<string, unknown>;
};
```

## Data Access Patterns

- **Global latest**: `{{data.userName.latest}}` — returns the value of the most recent `userName` in history.
- **All instances**: `{{data.userName.all}}` — returns an array ordered chronologically; indexable like `{{data.userName.all[0]}}`.
- **Scoped latest by block**: `{{block.askName.data.userName.latest}}` — only reads from instances of `askName`.
- **Loop-scoped**: within a loop body, `latest` resolves within the active `loopContextId` unless explicitly overridden.
- **Type-safe reads**: readers can declare expected logical type (e.g., `string`, `json`) for validation.

Engine helpers (illustrative):

```ts
getData(name: string, options?: {
  scope?: { blockKey?: string; loopContextId?: string };
  strategy?: { kind: "latest" } | { kind: "all" } | { kind: "nth"; index: number };
}): unknown | unknown[]
```

## Loops, Conditions, and Determinism

- **Loops**: Each iteration yields new history entries with a shared `loopContextId` and incremental `iteration` index. Data written under the same `name` can be many; selection uses `latest` or `all`.
- **Conditions/Branches**: Flow-map stores the expressions; history records evaluated results and chosen branch to make restores deterministic.
- **Deterministic flows**: One-to-one mapping between flow-map path and history entries, but history is still recorded for replay.

## Migration Notes

- Rename `nodes` → `flowMap.blocks`; add `flowMap.start` (if not present, infer from previous root or first node).
- Introduce a new top-level array `flowHistory` (initially empty for templates; populated for sessions).
- Keep existing block IDs as `key`. If current IDs are not stable, add a stable `key` and keep existing `id` for UI/editor usage.
- Where variables were previously global, migrate references to `data.<name>.*` syntax and/or block-scoped reads.
- During playback, append a `FlowHistoryEntry` whenever a block is executed and finalized.

## Example (end-to-end)

Flow-map snippet:

```json
{
  "start": "askName",
  "blocks": [
    { "key": "askName", "type": "input", "content": { "label": "Name?" }, "dataDefs": [{ "name": "userName", "type": "string", "from": "user" }], "next": "aiReply" },
    { "key": "aiReply", "type": "ai", "content": { "prompt": "Greet {{data.userName.latest}}" }, "dataDefs": [{ "name": "aiPrompt", "type": "string", "from": "system" }, { "name": "aiResponse", "type": "string", "from": "ai" }], "next": null }
  ]
}
```

History after execution:

```json
[
  {
    "instanceId": "i-01",
    "blockKey": "askName",
    "type": "input",
    "startedAt": "...",
    "endedAt": "...",
    "status": "completed",
    "data": [ { "name": "userName", "value": "Alex", "source": "user", "type": "string", "createdAt": "..." } ]
  },
  {
    "instanceId": "i-02",
    "blockKey": "aiReply",
    "type": "ai",
    "startedAt": "...",
    "endedAt": "...",
    "status": "completed",
    "data": [
      { "name": "aiPrompt", "value": "Greet Alex", "source": "system", "type": "string", "createdAt": "..." },
      { "name": "aiResponse", "value": "Hello, Alex!", "source": "ai", "type": "string", "createdAt": "..." }
    ]
  }
]
```

## Open Questions / Clarifications Needed

- **Block identity**: Should `block.key` be immutable across edits? If a block is moved/renamed, do we keep the same key for history continuity? Suggest: keys are stable; display names can change.
- **Instance identity**: Who issues `instanceId` (client vs. server)? Suggest: engine issues; UUID v4 or ULID for ordering.
- **Map versioning**: Do we snapshot a flow-map version per session? If flow-map changes mid-session, should history reference the specific map version used?
- **Data types**: Do we need a constrained set (string, number, boolean, json, file) or allow free-form with optional validators? How to store files/attachments (by reference vs. inline)?
- **Security/PII**: Should we mark certain `data.name` as sensitive for redaction/encryption and retention controls?
- **Concurrency**: Can blocks run in parallel? If so, how do we define ordering in history (timestamp + sequence)?
- **Error handling**: If a block errors and is retried, do we create a new `instanceId` per attempt or reuse with status transitions? Suggest: new instance per attempt for immutability.
- **Loop scoping**: Exact rule for `latest` within nested loops—does it default to the innermost active `loopContextId`?
- **Condition expressions**: Expression language and allowed references (e.g., `block.<key>.data.<name>.latest`, `data.<name>.latest`). How to validate at author time?
- **Editor UX**: Do authors declare `dataDefs` explicitly or can the engine infer them at runtime from block outputs? Suggest: optional declaration for validation and docs.
- **History growth**: Pagination/compaction strategy for long-running sessions with large histories.
- **Deterministic AI**: Besides prompts, should we store model, parameters, and response metadata (tokens, temperature, seed) to reproduce behavior?

## Implementation Checklist (high-level)

- Introduce new types and JSON schema (`flowMap`, `flowHistory`, `FlowHistoryEntry`, `DataItem`).
- Migrate existing documents: `nodes` → `flowMap.blocks`; initialize `flowHistory`.
- Update engine to append history entries on execution and to resolve data reads per strategy/scope.
- Update condition/loop handling to record decisions and loop context.
- Update templating to use `data.<name>.<strategy>` and block scoping.
- Add validation for `dataDefs` and runtime data type checks.

---

If this direction makes sense, we can lock down the open questions and begin incremental migration (reader compatibility first, then writer, then engine).


