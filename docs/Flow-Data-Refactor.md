## Flow Data Refactor Proposal

This document proposes a new JSON data model that separates the executable blueprint of a flow from the immutable record of what actually happened, and introduces per-block data containers.

### Goals

- **Separate plan vs. record**: Distinguish the navigational blueprint (flow-map) from the executed trace (flow-history).
- **Per-block data containers**: Each executed block instance owns its inputs/outputs in history, enabling loops/recursion without clobbering global state.
- **Deterministic restore**: History is the source of truth to reconstruct/rewind any session.
- **Simpler authoring**: Reduce manual variable wiring through named data written by blocks.
- **Security & integrity**: Tamper-evident history, PII handling, access control.
- **Performance**: Efficient data lookups via indexing and dictionary-based structures.

## Core Concepts

### Flow Map (plan)

- The canonical blueprint of the experience: nodes containing blocks, with transitions between nodes.
- **Nodes** contain an ordered array of **blocks** that execute linearly (sequentially).
- **Nodes** handle branching paths and loops via transitions (`next`).
- Blocks within a node execute in order from first to last.
- Blocks may declare expected data they will produce/consume, including prompts for AI blocks and input requirements for user input blocks.
- Represents unrealized state: no user responses or AI outputs are stored here.
- **Template vs Session**: In templates, `flowMap` can be edited/updated. In sessions, `flowMap` is a snapshot from the template at creation time and is immutable.
- **Key immutability**: `block.key` must be immutable once created. Use `displayName` for UI renames.
- **Node key immutability**: `node.key` must be immutable once created. Use `displayName` for UI renames.
- **Block keys are auto-generated**: Block keys are automatically generated unique IDs (UUID, ULID, or sequential IDs). Authors don't need to manually name each block.
- **Display names for authoring**: Use `displayName` for human-readable names shown in the editor/UI. This is optional and can be changed freely.
- **Uniqueness**: Both node keys and block keys must be unique across the entire flow-map. This enables:
  - History entries to reference specific blocks via `blockKey`
  - Data access scoping: `{{block.<key>.data.userName.latest}}` (using auto-generated key)
  - Efficient queries: "all instances of block X" requires unique keys
  - Loops: Same block can execute multiple times (same `blockKey`, different `instanceId`s)

### Flow History (record)

- An ordered log of executed **block instances** (not nodes). Each entry is an immutable snapshot of:
  - The `blockKey` from the flow-map that was executed
  - A unique `instanceId` for that specific execution
  - A monotonic `historySeq` for ordering (Lamport timestamp or ULID)
  - Timestamps and status
  - Data captured during execution (input values, AI prompts and responses, derived values)
  - **`displaySnapshot`**: Required snapshot of what was displayed to the user (prompts, rendered content, responses). Stored per block instance to enable perfect restoration.
  - **Note**: History tracks individual blocks, not nodes. Nodes exist only in `flowMap` as containers.
- For loops/conditions, multiple history entries can reference the same `blockKey` with different `instanceId`s.
- History is append-only and tamper-evident (hash-chain optional).
- History is definitive for replay/restore; flow-map describes possibilities.

### Data Model (per block instance)

- Blocks write named data items (e.g., `userName`, `aiResponse`) into their own history entry.
- Other blocks can read data by `data-name` with selection strategies:
  - `latest` (most recent in chronological history, defaults to current loop context)
  - `all` (array of all values with indices)
  - `nth` (e.g., the k-th value)
- Reads can be scoped (e.g., latest from a specific `blockKey`, or within a loop context).
- **Default scoping**: Within a loop, `latest` resolves to the innermost active `loopContextId`. Use `globalLatest` for cross-loop reads.

## Top-level JSON Shape (proposed)

```json
{
  "id": "session-id-or-template-id",
  "version": 2,
  "schemaVersion": "2.0.0",
  "sessionId": "sess-abc123",
  "userId": "user-789",
  "createdAt": "2025-10-30T08:00:00.000Z",
  "flowMap": {
    "version": "1.0.0",
    "hash": "sha256:abc123...",
    "start": "intro",
    "nodes": {
      "intro": {
        "key": "intro",
        "displayName": "Introduction",
        "blocks": [
          {
            "key": "blk-01a2b3c4",
            "displayName": "Greeting",
            "type": "text",
            "content": { "text": "Good morning!" },
            "schemaVersion": "1.0.0"
          },
          {
            "key": "blk-05d6e7f8",
            "displayName": "Ask Name",
            "type": "input",
            "content": { "label": "What's your name?" },
            "dataDefs": [
              { "name": "userName", "type": "string", "from": "user", "required": true, "sensitive": false }
            ],
            "schemaVersion": "1.0.0"
          }
        ],
        "next": {
          "type": "jump",
          "target": "aiReply"
        }
      },
      "aiReply": {
        "key": "aiReply",
        "displayName": "AI Reply",
        "blocks": [
          {
            "key": "blk-09g0h1i2",
            "displayName": "AI Reply Block",
            "type": "ai",
            "content": {
              "model": "gpt-4o",
              "temperature": 0.7,
              "prompt": "Say hello to {{data.userName.latest}}"
            },
            "dataDefs": [
              { "name": "aiPrompt", "type": "string", "from": "system" },
              { "name": "aiResponse", "type": "string", "from": "ai" }
            ],
            "schemaVersion": "1.0.0"
          }
        ],
        "next": {
          "type": "end"
        }
      }
    }
  },
  "flowHistory": [],
  "metadata": {}
}
```

### Key Design Decisions

- **`nodes` dictionary**: O(1) lookup of nodes by key, prevents duplicate keys. Nodes exist only in `flowMap` (the blueprint).
- **Node keys must be unique**: Each node key must be unique across the entire flow-map.
- **Blocks within nodes**: Ordered array executes linearly (sequentially) within each node.
- **Node transitions**: `next` field handles branching, loops, and flow control (replaces `edges` array at top level).
- **`flowMap.version` and `flowMap.hash`**: Snapshot versioning for deterministic replay.
- **Session header**: `sessionId`, `userId` for user identification and authorization.
- **Block keys must be unique**: Each block key must be unique across the entire flow-map (not just within a node). Block keys are **auto-generated** unique IDs (UUID, ULID, or sequential IDs) - authors don't manually name them.
- **Display names for authoring**: Use `displayName` for human-readable names shown in the editor/UI. This is optional and can be changed freely.
- Block keys are needed because:
  - **Loops**: The same block can execute multiple times (same `blockKey`, different `instanceId`s)
  - **Data scoping**: `{{block.<key>.data.userName.latest}}` references a specific block definition (using auto-generated key)
  - **History references**: History entries reference `blockKey` to identify which block definition was executed
  - **Querying**: Efficient lookups require unique keys (e.g., "all instances of block X")
- **History tracks blocks only**: `flowHistory` contains only block execution instances, not nodes. Nodes are containers in the flow-map.

## Flow History Entry (proposed)

```json
{
  "instanceId": "i-03a1b2c",
  "historySeq": 42,
  "blockKey": "blk-09g0h1i2",
  "type": "ai",
  "startedAt": "2025-10-30T08:15:10.123Z",
  "endedAt": "2025-10-30T08:15:10.987Z",
  "status": "completed",
  "loopContextId": "loop-7a9",
  "iteration": 2,
  "parentInstanceId": "i-parent-01",
  "retryOf": null,
  "retryIndex": 0,
  "decision": {
    "condition": "{{data.score.latest}} > 0.7",
    "conditionHash": "sha256:def456...",
    "evaluatedExpression": "0.85 > 0.7",
    "variableBindings": { "data.score.latest": 0.85 },
    "result": true,
    "branch": "positive"
  },
  "data": [
    {
      "name": "aiPrompt",
      "value": "Say hello to Alex",
      "type": "string",
      "source": "system",
      "createdAt": "2025-10-30T08:15:10.200Z",
      "sensitive": false,
      "tags": []
    },
    {
      "name": "aiResponse",
      "value": "Hello, Alex!",
      "type": "string",
      "source": "ai",
      "createdAt": "2025-10-30T08:15:10.800Z",
      "sensitive": false,
      "tags": []
    }
  ],
  "aiMetadata": {
    "model": "gpt-4o",
    "temperature": 0.7,
    "seed": null,
    "tokensUsed": 15,
    "responseId": "chatcmpl-abc123"
  },
  "error": null,
  "displaySnapshot": {
    "prompt": "Say hello to Alex",
    "renderedContent": "Hello, Alex!"
  },
  "prevHash": "sha256:prev-entry-hash...",
  "hash": "sha256:this-entry-hash..."
}
```

### History Entry Fields

- **`historySeq`**: Monotonic sequence number (ULID or Lamport timestamp) for ordering. Prefer this over `startedAt` for ordering to handle clock skew.
- **`retryOf` and `retryIndex`**: If this entry is a retry, link to the original `instanceId` and track attempt number.
- **`decision`**: Stores expression string, normalized hash, evaluated result, and variable bindings for debugging/replay.
- **`aiMetadata`**: All AI parameters needed for deterministic replay (model, temperature, seed, tokens).
- **`displaySnapshot`**: **Required** snapshot of what was displayed to the user. Enables perfect restoration of the visible UI state. Contains block-specific display data (prompts, rendered content, etc.). Stored per block instance.
- **`prevHash` and `hash`**: Tamper-evident chain (optional but recommended for production).

## TypeScript Types (reference)

```ts
type DataSource = "user" | "ai" | "system" | "runtime";

type DataType = "string" | "number" | "boolean" | "json" | "file" | "ref";

type DataItem = {
  name: string;
  value: unknown;               // string | number | boolean | object | file ref
  type: DataType;               // required logical type
  source: DataSource;
  createdAt: string;            // ISO timestamp
  sensitive?: boolean;          // marks PII/sensitive data
  tags?: string[];             // for categorization/filtering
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
  type: DataType;               // logical type
  from: DataSource;             // who/what produces this data
  required?: boolean;
  many?: boolean;               // block may produce multiple items under the same name
  sensitive?: boolean;          // default sensitive flag for this data name
  description?: string;
  validation?: {
    schema?: unknown;           // JSON Schema for validation
    min?: number;
    max?: number;
    pattern?: string;
  };
};

type BlockDef = {
  key: string;                  // auto-generated unique ID (UUID, ULID, or sequential) - immutable once created
  displayName?: string;         // UI display name (can change) - optional, for authoring convenience
  type: BlockType;
  content: Record<string, unknown>; // block config, prompts, UI text, etc.
  dataDefs?: DataDef[];         // expected data declarations
  exports?: Array<{             // optional public aliases for internal data names
    internal: string;           // data.name from this block
    public: string;            // exported name (must be unique across template)
  }>;
  schemaVersion?: string;       // block schema version for evolution
};

type Transition = 
  | { type: "jump"; target: string }
  | { type: "conditional"; conditions: Array<{ check: string; target: string }>; default?: string }
  | { type: "loop"; target: string; maxIterations: number; exitCondition: string; onExit: string }
  | { type: "return" }
  | { type: "end" };

type NodeDef = {
  key: string;                  // immutable stable key in flow-map
  displayName?: string;         // UI display name (can change)
  blocks: BlockDef[];           // ordered array of blocks (executed linearly)
  next: Transition;             // transition to next node (handles branching/loops)
};

type FlowMap = {
  version: string;              // semver for map schema
  hash: string;                 // content hash for integrity
  start: string;                // starting node key
  nodes: Record<string, NodeDef>; // dictionary of nodes by key
};

type FlowHistoryEntry = {
  instanceId: string;           // unique id for this execution (UUID v4 or ULID)
  historySeq: number;           // monotonic sequence for ordering
  blockKey: string;             // references BlockDef.key
  type: BlockType;
  startedAt: string;
  endedAt?: string;
  status: "completed" | "skipped" | "error" | "in_progress";
  loopContextId?: string;       // correlates iterations
  iteration?: number;           // monotonically increasing within a loop context
  parentInstanceId?: string;     // e.g., loop or caller block instance
  retryOf?: string;             // if retry, instanceId of original attempt
  retryIndex?: number;          // attempt number (0-indexed)
  decision?: {
    condition?: string;         // original expression
    conditionHash?: string;     // normalized hash for dedup
    evaluatedExpression?: string; // resolved expression with values
    variableBindings?: Record<string, unknown>; // snapshot of variables used
    result?: boolean;
    branch?: string;
  };
  data: DataItem[];             // per-instance data
  aiMetadata?: {                // for AI blocks
    model: string;
    temperature?: number;
    topP?: number;
    seed?: number | null;
    tokensUsed?: number;
    responseId?: string;
    toolCalls?: Array<{ name: string; arguments: unknown }>;
  };
  error?: {
    message: string;
    code?: string;
    stack?: string;
  } | null;
  displaySnapshot: {              // REQUIRED: Snapshot of displayed content for perfect restoration
    prompt?: string;              // Resolved prompt text (for input/AI blocks)
    response?: string;            // User response (for input blocks, only when completed)
    renderedContent?: string;     // Final rendered content (for text/heading blocks)
    color?: string;               // Background color (for background blocks)
    image?: string;               // Background image (for background blocks)
    // Block-type-specific display data
    [key: string]: unknown;
  };
  prevHash?: string;            // hash of previous entry (tamper-evident chain)
  hash?: string;                // hash of this entry
};

type SessionDocument = {
  id: string;
  version: number;              // document format version (bump to 2 for this refactor)
  schemaVersion: string;        // semantic version for schema evolution
  sessionId?: string;          // runtime session identifier
  userId?: string;             // user identifier
  createdAt: string;
  updatedAt?: string;
  flowMap: FlowMap;
  flowHistory: FlowHistoryEntry[];
  metadata?: Record<string, unknown>;
};
```

## Data Access Patterns

### Access Syntax

- **Global latest**: `{{data.userName.latest}}` — returns the value of the most recent `userName` in history.
- **Global latest (explicit)**: `{{data.userName.globalLatest}}` — forces global scope, ignoring loop context.
- **All instances**: `{{data.userName.all}}` — returns an array ordered chronologically; indexable like `{{data.userName.all[0]}}`.
- **Nth instance**: `{{data.userName.nth[2]}}` — returns the 3rd instance (0-indexed).
- **Scoped latest by block**: `{{block.<key>.data.userName.latest}}` — only reads from instances of a specific block (using auto-generated block key). Typically accessed via data names rather than direct block key references.
- **Loop-scoped**: Within a loop body, `latest` resolves within the active `loopContextId` unless explicitly overridden.
- **Exported names**: `{{data.greeting.latest}}` where `greeting` is an exported name from a block.

### Scoping Rules

1. **Default scope**: When reading `data.<name>.latest` within a loop, it resolves to the innermost active `loopContextId`.
2. **Explicit scope**: Use `scope.loopContextId` or `scope.blockKey` to override default.
3. **Global override**: Use `.globalLatest` suffix to force global scope.
4. **Block-scoped**: `block.<key>.data.<name>.latest` restricts to instances of that block.

### Engine Helper (illustrative)

```ts
type DataReadStrategy =
  | { kind: "latest"; scope?: "local" | "global" }
  | { kind: "all" }
  | { kind: "nth"; index: number }
  | { kind: "latestFromBlock"; blockKey: string }
  | { kind: "latestFromLoop"; loopContextId: string };

function getData(
  name: string,
  options?: {
    scope?: {
      blockKey?: string;
      loopContextId?: string;
    };
    strategy?: DataReadStrategy;
    expectedType?: DataType;
  }
): unknown | unknown[] {
  // 1. Resolve scope (default to innermost loop context)
  // 2. Filter history entries by scope
  // 3. Apply strategy (latest/all/nth)
  // 4. Validate type if provided
  // 5. Return single value or array
}
```

## Loops, Conditions, and Determinism

### Loops

- Each iteration yields new history entries with a shared `loopContextId` and incremental `iteration` index.
- Data written under the same `name` can be many; selection uses `latest` (within loop context) or `all`.
- Nested loops have separate `loopContextId`s; inner loops create new contexts.
- Loop exit is recorded with `loopContextId` and final `iteration` count.

### Conditions/Branches

- Flow-map stores the expressions in `edges` with `kind: "condition"` and `when` field.
- History records evaluated results and chosen branch in `decision` field to make restores deterministic.
- All AI parameters and variable bindings are stored for exact replay.
- Expression evaluation uses a constrained language (JSONata or sandboxed evaluator), not arbitrary JS.

### Deterministic Flows

- One-to-one mapping between flow-map path and history entries for simple linear flows.
- History is still recorded for replay, debugging, and analytics.
- For AI blocks, store all parameters (model, temperature, seed) to reproduce behavior.
- For condition blocks, store evaluated expression and variable bindings.

## Security & Data Protection

### PII Handling

- Mark sensitive data with `sensitive: true` on `DataItem` or `DataDef`.
- Apply field-level encryption at rest for sensitive fields.
- Implement redaction-on-read by role/permission.
- Enforce retention policies per `data.name` (e.g., auto-delete after 90 days).

### Tamper-Evidence

- Optional hash chain: `prevHash` → `hash` per entry.
- Compute hash using canonical JSON representation (sorted keys, no whitespace).
- Validate chain integrity on read/write.
- Store hashes separately from content for audit trails.

### Access Control

- Include `userId` on every history entry.
- Validate access on read queries (filter by user).
- Support role-based read permissions (e.g., admin can see all, user sees own).

### File Storage

- Store file references (URL/id) with `type: "file"`, not inline blobs.
- Include metadata: mime type, size, checksum, storage location.
- Enforce antivirus/scanning pipelines.
- Gate signed URLs by role and expiration.

## Performance & Indexing

### Required Indexes

For efficient queries, maintain these indexes:

1. **By block key**: `(blockKey, historySeq)` — fast lookups of all instances of a block.
2. **By data name**: `(data.name, historySeq)` — fast "latest" queries.
3. **By loop context**: `(loopContextId, iteration)` — fast iteration queries.
4. **By sequence**: `(historySeq)` — fast chronological traversal.
5. **By instance**: `(instanceId)` — unique lookup.

### Query Patterns

- **Latest by name**: Use index `(data.name, historySeq)` DESC limit 1.
- **All by name**: Use index `(data.name, historySeq)` ASC.
- **Block instances**: Use index `(blockKey, historySeq)` ASC.
- **Loop iterations**: Use index `(loopContextId, iteration)` ASC.

### Compaction Strategy

- For long-running sessions, support checkpointing:
  - Snapshot full state at checkpoint entry.
  - Archive history entries before checkpoint.
  - Keep recent history (last N entries) in hot storage.
- Support aggregation/reduce helpers for analytics queries.

## Schema Evolution

### Versioning Strategy

- **Document `version`**: Integer format version (1, 2, 3...) for breaking changes.
- **Document `schemaVersion`**: Semver for schema evolution (e.g., "2.0.0").
- **`flowMap.version`**: Semver for map structure changes.
- **`flowMap.hash`**: Content hash for integrity checks.
- **`BlockDef.schemaVersion`**: Per-block schema versioning.

### Migration Path

1. **No backward compatibility required**: Breaking changes are acceptable. All sessions will be migrated to new format.
2. **Forward compatibility**: Writers emit latest format; readers upgrade on read.
3. **Explicit migrations**: Provide migration scripts for major version bumps.
4. **Session snapshots**: Store `flowMap.hash` in session to detect map changes.

### Breaking Changes

- Major version bumps require explicit migration.
- Map changes mid-session: refuse to append history if `flowMap.hash` mismatch unless migrating.
- Block key changes: disallow (keys are immutable).
- **Migration is breaking**: Old format sessions will be migrated to new format. No need to support reading old format.

## Migration Notes

### From Current Format

1. **Keep `nodes` structure**: The nodes → blocks hierarchy remains the same.
   - Add `key` to each node (use node ID as key, or auto-generate if needed).
   - **Auto-generate `key` for each block**: Generate unique IDs (UUID, ULID, or sequential IDs like `blk-01a2b3c4`). Don't require manual naming.
   - Add `displayName` to nodes and blocks for UI display (optional, can use existing node/block names).

2. **Add `flowMap.start`**: Ensure `startNode` exists (already present in current format).

3. **Keep `next` transitions**: Transition structure remains the same (jump, conditional, loop, return, end).

4. **Initialize `flowHistory`**: Empty array for templates; populated for sessions.

5. **Add session header**: `sessionId`, `userId`, `createdAt`.

6. **Migrate variables**: Convert global variable references to `data.<name>.*` syntax.

7. **Add versioning**: Set `version: 2`, `schemaVersion: "2.0.0"`, `flowMap.version: "1.0.0"`.

8. **Add block keys**: Auto-generate unique `key` property for each block (UUID, ULID, or sequential IDs). Keys are immutable once created.

9. **Add `displaySnapshot` to history entries**: For existing sessions, generate `displaySnapshot` from `flowMap` block definitions + `data` values. For new sessions, capture during execution.

### During Playback

- **Execution flow**: `flowMap` → execute block → **write to `flowHistory` immediately** → display in Player UI
- **Write-first approach**: History entries are written as blocks execute, not after everything completes.
- **For input blocks**: 
  1. Execute block → create history entry with `status: "in_progress"` + `displaySnapshot` with prompt
  2. Write to `flowHistory` immediately
  3. Display in Player UI (shows prompt, waiting for input)
  4. User submits → update history entry to `status: "completed"` + add response to `displaySnapshot`
  5. Continue to next block
- **For non-input blocks**:
  1. Execute block → create history entry with `status: "completed"` + full `displaySnapshot`
  2. Write to `flowHistory` immediately
  3. Display in Player UI
  4. Continue to next block
- Generate `historySeq` using ULID or Lamport timestamp.
- Record all AI parameters and evaluated expressions for deterministic replay.
- **Capture `displaySnapshot`** at the appropriate time:
  - For `in_progress` blocks: Capture prompt/initial state immediately
  - For `completed` blocks: Capture final state (prompt + response/content)
- Update `flowHistory` atomically (transaction or append-only log).
- **Player rendering**: Player displays blocks live as they execute AND writes to history simultaneously. Player can render from `displaySnapshot` in history entries for perfect restoration.

### Resuming Execution

- **Current execution state**: Find the last entry in `flowHistory` with `status: "in_progress"` - this is the active block waiting for input.
- **Restoration**: 
  1. Iterate through `flowHistory` entries in `historySeq` order
  2. For each entry with `status: "completed"`, render using `displaySnapshot`
  3. For entry with `status: "in_progress"`, render as active input block
  4. Resume execution from that point using `flowMap` - continue executing blocks according to the flow-map's execution direction (nodes → blocks → transitions)
- **No backward compatibility needed**: Migration can make breaking changes. Old sessions will be migrated to new format.

### Player Execution Flow

**During live execution:**
1. **Engine executes block** from `flowMap`
2. **Write to `flowHistory` immediately** (create/update history entry with `displaySnapshot`)
3. **Player displays** the block (can use live state OR read from `flowHistory` entry)
4. **For input blocks**: Wait for user input, then update history entry to `completed`

**During restoration:**
1. **Read `flowHistory`** entries in order
2. **Render from `displaySnapshot`** (source of truth for perfect restoration)
3. **Find last `in_progress` entry** → resume execution from that point using `flowMap`

**Key insight**: `flowHistory` is written **as blocks execute** (write-first), not after everything completes. Player can display live state during execution, but restoration always uses `displaySnapshot` from `flowHistory`.

## Example (end-to-end)

### Flow-map snippet

```json
{
  "version": "1.0.0",
  "hash": "sha256:abc123...",
  "start": "intro",
  "nodes": {
    "intro": {
      "key": "intro",
      "displayName": "Introduction",
      "blocks": [
        {
          "key": "blk-05d6e7f8",
          "displayName": "Ask Name",
          "type": "input",
          "content": { "label": "Name?" },
          "dataDefs": [
            { "name": "userName", "type": "string", "from": "user", "required": true }
          ]
        }
      ],
      "next": {
        "type": "jump",
        "target": "aiReply"
      }
    },
    "aiReply": {
      "key": "aiReply",
      "displayName": "AI Reply",
      "blocks": [
        {
          "key": "blk-09g0h1i2",
          "displayName": "AI Reply Block",
          "type": "ai",
          "content": {
            "model": "gpt-4o",
            "temperature": 0.7,
            "prompt": "Greet {{data.userName.latest}}"
          },
          "dataDefs": [
            { "name": "aiPrompt", "type": "string", "from": "system" },
            { "name": "aiResponse", "type": "string", "from": "ai" }
          ]
        }
      ],
      "next": {
        "type": "end"
      }
    }
  }
}
```

### History after execution

```json
[
  {
    "instanceId": "i-01",
    "historySeq": 1,
    "blockKey": "blk-05d6e7f8",
    "type": "input",
    "startedAt": "2025-10-30T08:15:10.000Z",
    "endedAt": "2025-10-30T08:15:12.000Z",
    "status": "completed",
    "data": [
      {
        "name": "userName",
        "value": "Alex",
        "type": "string",
        "source": "user",
        "createdAt": "2025-10-30T08:15:11.500Z"
      }
    ],
    "displaySnapshot": {
      "prompt": "Name?",
      "response": "Alex"
    }
  },
  {
    "instanceId": "i-02",
    "historySeq": 2,
    "blockKey": "blk-09g0h1i2",
    "type": "ai",
    "startedAt": "2025-10-30T08:15:12.000Z",
    "endedAt": "2025-10-30T08:15:13.500Z",
    "status": "completed",
    "data": [
      {
        "name": "aiPrompt",
        "value": "Greet Alex",
        "type": "string",
        "source": "system",
        "createdAt": "2025-10-30T08:15:12.100Z"
      },
      {
        "name": "aiResponse",
        "value": "Hello, Alex!",
        "type": "string",
        "source": "ai",
        "createdAt": "2025-10-30T08:15:13.200Z"
      }
    ],
    "aiMetadata": {
      "model": "gpt-4o",
      "temperature": 0.7,
      "tokensUsed": 15,
      "responseId": "chatcmpl-abc123"
    },
    "displaySnapshot": {
      "prompt": "Greet Alex",
      "renderedContent": "Hello, Alex!"
    }
  }
]
```

## Resolved Design Decisions

### Block Identity

- **`block.key` is immutable** once created. This ensures history continuity.
- Use `displayName` for UI renames (can change freely).
- If a block is deleted, keep it in history but mark map as "deprecated" for that key.

### Instance Identity

- **Engine issues `instanceId`** (server-side) using UUID v4 or ULID.
- ULID preferred for `historySeq` (provides ordering and uniqueness).

### Map Versioning

- **Templates**: `flowMap` in templates can be updated/modified.
- **Sessions**: When a session is created from a template, it **duplicates/snapshots** the template's `flowMap` at creation time.
- **Session flowMap is immutable**: Once a session is created, its `flowMap` cannot be updated. Even if the source template changes, the session's flowMap remains frozen.
- **`flowMap.version` and `flowMap.hash`**: Snapshot versioning for deterministic replay. Each session's flowMap carries the version/hash from when it was created.
- History entries reference the map version via session document.
- **To use an updated template**: Create a new session from the updated template. Existing sessions keep their original flowMap.

### Data Types

- **Constrained set**: `string`, `number`, `boolean`, `json`, `file`, `ref`.
- Files stored by reference (URL/id) with metadata, not inline.
- Validation via JSON Schema or runtime type checks.

### Concurrency

- **Strictly sequential execution**: Blocks execute in order, one at a time.
- **Async operations only**: Only async operations (like AI calls) fire asynchronously and allow the engine to move on. The engine waits for completion before proceeding to the next block.
- **No parallel block execution**: Blocks within a node execute sequentially, not in parallel.
- **No explicit concurrency groups**: All execution is ordered and sequential.

### Error Handling

- **New `instanceId` per retry attempt** for immutability.
- Link retries via `retryOf` and `retryIndex`.
- Status transitions are immutable once finalized.

### Perfect Restoration & Display Snapshots

- **`displaySnapshot` is required** on every `FlowHistoryEntry` to enable perfect restoration.
- **Stored per block instance**: Each history entry contains its own `displaySnapshot` with what was displayed to the user.
- **Purpose**: When restoring a session, reconstruct the exact visible UI state by iterating through `flowHistory` and using each entry's `displaySnapshot`.
- **Contents**: Block-type-specific display data:
  - **Input blocks**: `prompt` (resolved prompt text), `response` (user's input, only when `status === "completed"`)
  - **AI blocks**: `prompt` (resolved prompt), `renderedContent` (AI response)
  - **Text/Heading blocks**: `renderedContent` (final rendered markdown/HTML)
  - **Background blocks**: `color` and/or `image` (for background state restoration)
  - **Other blocks**: Block-type-specific display data
- **`in_progress` blocks**: When `status === "in_progress"`, `displaySnapshot` contains the prompt/initial state but no response yet. Used for active blocks waiting for input.
- **Error blocks**: When `status === "error"`, `displaySnapshot` should contain error message or last known state for display.
- **Why required**: Restoring from `flowMap` + `data` alone doesn't guarantee exact UI reconstruction. `displaySnapshot` captures the exact rendered state, including resolved prompts, interpolated variables, and final content.
- **Usage**: `displaySnapshot` is the source of truth for restoration. Combine with `flowMap` block definition if needed for additional context.
- **Block visibility**: Derived from block type (e.g., `background` = invisible). All blocks are stored in `flowHistory` regardless of visibility - visibility only affects UI rendering, not history tracking.

### Loop Scoping

- **Default `latest` resolves to innermost active `loopContextId`**.
- Use `globalLatest` suffix to override.
- Explicit `scope.loopContextId` allows reading from outer loops.

### Expression Language

- **Constrained expression language** (JSONata or sandboxed evaluator), not arbitrary JS.
- Pre-validate expressions at author time.
- Restrict resolvable paths to approved namespaces (`data.*`, `block.*`).

### Editor UX

- **`dataDefs` are optional but recommended** for validation and docs.
- Engine can infer from runtime outputs, but explicit declarations enable:
  - Type checking
  - Validation
  - Documentation
  - Author-time error detection

### Deterministic AI

- Store all parameters: model, temperature, topP, seed, tokens, responseId.
- Store tool calls if applicable.
- This enables exact replay and debugging.

## Implementation Checklist

### Phase 1: Schema & Types

- [ ] Define TypeScript types for new structure
- [ ] Create JSON Schema for validation
- [ ] Add migration utilities for v1 → v2

### Phase 2: Engine Updates

- [ ] Update engine to use `nodes` dictionary with block keys
- [ ] Implement `historySeq` generation (ULID)
- [ ] Append history entries on block execution
- [ ] Implement data read resolution with scoping
- [ ] Update condition/loop handling to record decisions

### Phase 3: Data Access

- [ ] Implement `getData()` helper with all strategies
- [ ] Update templating engine to use `data.<name>.*` syntax
- [ ] Add scope resolution (loop context, block scope)
- [ ] Implement type validation and coercion

### Phase 4: Security & Integrity

- [ ] Add PII marking and encryption
- [ ] Implement hash chain (optional but recommended)
- [ ] Add access control checks (user filtering)
- [ ] File reference handling (not inline blobs)

### Phase 5: Performance

- [ ] Design and implement indexes
- [ ] Add query optimization for common patterns
- [ ] Implement compaction/checkpointing strategy
- [ ] Add pagination for large histories

### Phase 6: Migration & Testing

- [ ] Migrate existing session JSON files
- [ ] Test backward compatibility
- [ ] Test forward compatibility
- [ ] Validate deterministic replay

---

If this direction makes sense, we can begin incremental migration (reader compatibility first, then writer, then engine).

---

## Player v2: Snapshot-First Deterministic Renderer

### Goals
- Mirror `flowHistory.displaySnapshot` exactly for historical entries (no variable reads).
- Deterministic ordering by `historySeq`; idempotent updates keyed by `(blockKey, instanceId)`.
- Robust interactivity for a single active `in_progress` entry (text input, cards, future inputs).
- Race-free via a serialized event queue; no direct state mutations from callbacks.
- Perfect resume from history alone.

### Principles
- Snapshot-first: UI renders historical entries strictly from `displaySnapshot`. If data is missing, show an explicit pending/empty state (never re-derive from variables).
- Single source of truth: `flowHistory` is authoritative for UI output. The engine is responsible for producing complete snapshots.
- Single active input: Only the last `in_progress` entry is interactive; all others are frozen.
- Serialized events: Process `historyAppend`, `historyUpdate`, `userSubmit`, `engineWait`, `engineResume` in a single reducer to avoid races.

### Rendering Model
1. Sort `flowHistory` by `historySeq`.
2. Map each entry to a `RenderItem` using only its `displaySnapshot`:
   - background: `{ image?, color? }`
   - heading: `{ topText?, renderedContent }`
   - text: `{ renderedContent }`
   - text-input: `{ prompt, response? }` (response only when completed)
   - ai-process/ai-branch: `{ prompt, response? | renderedContent? }`
   - card-stack/select: `{ prompt?, data }`
3. Identify the last `in_progress` entry as the active interactive block; render its input UI using `prompt` and local state.

### Engine Contracts (Snapshot Guarantees)
- Before setting `status: completed`, engine MUST populate required snapshot fields per block type:
  - text: `renderedContent` (interpolated)
  - heading: `topText`, `renderedContent`
  - text-input: `prompt`, `response`
  - ai-process/ai-branch: `prompt`, `response` (or `renderedContent`)
  - card/select: `prompt?`, `data` (cards)
- Append/Update ordering: write history first, then notify Player.
- Identity: updates target entries by `(blockKey, instanceId)` and are idempotent.
- Resolution: if a value must be resolved, engine reads from variables first, falling back to `flowHistory` (scoped per loop rules), and serializes to snapshot.

### Event Queue & State Machine
- Queue events; reducer updates a pure `RenderModel`.
- Player never advances on its own; it responds to engine updates.
- On submit: disable UI → call engine → wait for `entryUpdated(completed)` → render updated snapshot.

### Resume Semantics
- On load, reconstruct historical items from `flowHistory` and locate the last `in_progress` entry to render as interactive.
- No variable lookups required for restoration.

### Acceptance Criteria
- Historical entries never change when new inputs are submitted.
- Snapshot becomes visible immediately upon completion; no disappearance/flicker.
- Resume reproduces UI exactly from history.
- Identical output across reloads with the same `flowHistory`.
