# Missing Elements from Ultimate-Structure.md

This document identifies concepts, details, and clarifications missing from `Ultimate-Structure.md` that are critical for the ground-up rethinking.

## Critical Missing Concepts

### 1. **displaySnapshot** (Essential for Restoration)
**Status**: Completely missing

The doc doesn't mention `displaySnapshot` which is critical for perfect restoration:
- Required field on every `FlowHistoryEntry`
- Stores what was actually displayed to the user (prompts, responses, rendered content)
- Enables deterministic UI restoration without re-computing from flowMap + data
- Contains block-type-specific display data (prompt, response, renderedContent, color, image, etc.)
- Source of truth for Player restoration

**Should Add**: 
- Section explaining `displaySnapshot` purpose and structure
- How it's captured during execution (for in_progress vs completed blocks)
- How Player uses it for restoration

---

### 2. **Template vs Session Distinction**
**Status**: Not mentioned

Critical distinction:
- **Templates**: `flowMap` can be edited/updated
- **Sessions**: Created from templates, `flowMap` is an immutable snapshot
- Session's `flowMap` never changes even if source template is updated
- Each session carries `flowMap.version` and `flowMap.hash` from creation time

**Should Add**:
- Clear explanation of template vs session lifecycle
- Immutability of session flowMap

---

### 3. **Data Access Patterns & Syntax**
**Status**: Incomplete - only mentions `${data-id}`

Missing syntax options:
- `${data-id}` - basic access (should clarify this is legacy/conditions)
- `{{data.name.latest}}` - V2 interpolation syntax
- `{{data.name.globalLatest}}` - force global scope
- `{{data.name.all}}` - all values as array
- `{{data.name.nth[2]}}` - nth value (0-indexed)
- `{{block.<key>.data.name.latest}}` - block-scoped access
- Loop-scoped `latest` resolves to innermost loop context by default

**Should Add**:
- Complete data access syntax reference
- Scoping rules (loop context, global, block-scoped)
- Distinction between `${variable}` (conditions) and `{{data.name.*}}` (interpolation)

---

### 4. **Data Definitions (dataDefs)**
**Status**: Not mentioned

Blocks declare expected data via `dataDefs`:
- Declares what data a block produces/consumes
- Includes: name, type, source (user/ai/system/runtime), required flag, sensitive flag
- Used for validation, type checking, documentation
- Optional but recommended

**Should Add**:
- Section on `dataDefs` purpose and structure
- How they relate to `dataRead`/`dataWrite` properties
- Relationship to block execution

---

### 5. **Exports/Public Data Names**
**Status**: Not mentioned

Blocks can export data with public aliases:
- `exports: [{ internal: "privateName", public: "publicName" }]`
- Allows blocks to expose data under different names
- Enables better encapsulation and API design

**Should Add**:
- Explanation of exports mechanism
- Use cases (encapsulation, API design)

---

### 6. **dataRead vs Interpolation Distinction**
**Status**: Not mentioned

Critical distinction:
- **`dataRead` field**: Declarative data reference for validation/processing
- **`${variable}` / `{{data.name.latest}}`**: Text interpolation for prompt replacement
- They serve different purposes and can be used together

**Should Add**:
- Explanation of the difference
- When to use each
- How they work together

---

### 7. **Page Management**
**Status**: Mentioned but not explained

Pages are created/edited by blocks but the doc doesn't explain:
- How blocks create/edit pages
- What pages are used for
- How pages relate to the flow execution
- Storage structure for pages

**Should Add**:
- Section explaining page concept
- How page blocks work
- Integration with flow execution

---

### 8. **Error Handling & Recovery**
**Status**: Missing critical details

Doc mentions error status but doesn't explain:
- What happens when blocks fail (AI errors, validation errors)
- Retry mechanism (`retryOf`, `retryIndex`)
- Error recovery flow
- How errors affect execution
- Error state in `displaySnapshot`

**Should Add**:
- Error handling section
- Retry mechanism explanation
- Error recovery strategies
- Error display in UI

---

### 9. **Status Transitions**
**Status**: States listed but transitions unclear

Missing:
- How status transitions work (pending → active → complete)
- When each transition happens
- Special case: `in_progress` for input blocks
- Error state transitions
- Processing state for AI blocks

**Should Add**:
- Status transition diagram/flow
- Clear explanation of each transition trigger

---

### 10. **AI Queue Processing Details**
**Status**: Mentioned but vague

Missing details about:
- Queue ordering (FIFO? Priority?)
- Concurrency limits (how many AI requests at once?)
- Queue persistence across sessions
- How queue handles failures
- Background processing details

**Should Add**:
- AI queue processing section
- Ordering and concurrency rules
- Failure handling

---

### 11. **Transition Types**
**Status**: Mentioned but not detailed

Should document all transition types:
- `jump`: Unconditional jump to node
- `conditional`: Branch based on condition
- `loop`: Loop with exit condition
- `return`: Return from called node (call stack)
- `end`: End of flow

**Should Add**:
- Complete transition types reference
- Each type's structure and behavior

---

### 12. **Loop Scoping Rules**
**Status**: Mentioned but not detailed

Missing:
- Default scoping (innermost loop context)
- How nested loops work (separate loopContextIds)
- Explicit scoping options
- Global override (`.globalLatest`)
- Block-scoped access within loops

**Should Add**:
- Complete loop scoping rules
- Examples of nested loop behavior

---

### 13. **Block Instance Identity**
**Status**: Mentioned but could be clearer

Should clarify:
- `block-id` vs `block-instance-id` distinction
- When same block-id creates new instances (loops/recursion)
- InstanceId uniqueness requirements
- InstanceId generation (UUID/ULID)

**Should Add**:
- Clearer explanation of instance identity
- Examples of when instances are created

---

### 14. **Block Schema Structure**
**Status**: Incomplete

Doc mentions block-type but doesn't explain full schema:
- `key`: Auto-generated unique ID (immutable)
- `displayName`: Optional UI name (mutable)
- `type`: Block type
- `content`: Block configuration
- `dataDefs`: Data declarations (optional)
- `exports`: Public data aliases (optional)
- `schemaVersion`: Block schema version

**Should Add**:
- Complete block schema documentation
- Purpose of each field

---

### 15. **History Sequencing (historySeq)**
**Status**: Mentioned but importance unclear

Should emphasize:
- Monotonic ordering requirement (ULID/Lamport timestamp)
- Used for chronological traversal
- Prevents clock skew issues
- Used for "latest" queries
- Required for deterministic ordering

**Should Add**:
- Emphasis on historySeq importance
- Ordering guarantees
- Usage in queries

---

### 16. **Data Source Tracking**
**Status**: Not mentioned

Each data item has a `source` field:
- `user`: User input
- `ai`: AI generated
- `system`: System/computed
- `runtime`: Runtime computed

**Should Add**:
- Data source types
- Purpose (audit, security, processing)

---

### 17. **Deterministic Replay Requirements**
**Status**: Mentioned but details missing

For deterministic replay, must store:
- All AI parameters (model, temperature, seed, tokens, responseId)
- Evaluated expressions with variable bindings
- Decision results
- displaySnapshot

**Should Add**:
- Section on deterministic replay
- Required stored data
- Replay guarantees

---

### 18. **Session Persistence**
**Status**: Not mentioned

Missing:
- How sessions are saved/loaded
- Persistence mechanism (database, file)
- Auto-save vs manual save
- Session restoration process

**Should Add**:
- Session persistence section
- Save/load mechanisms

---

### 19. **Write-First Execution Model**
**Status**: Not explicitly stated

Critical detail:
- History entries written immediately as blocks execute
- Not written after completion
- Player displays live state AND writes to history simultaneously
- Restoration uses history entries (displaySnapshot), not live computation

**Should Add**:
- Clear statement of write-first model
- Execution vs restoration distinction

---

### 20. **Node Key vs Block Key Uniqueness**
**Status**: Mentioned but could be clearer

Should emphasize:
- Node keys: Unique across entire flowMap
- Block keys: Unique across entire flowMap (not just within node)
- Both are auto-generated
- Both are immutable once created
- Display names are separate (mutable, UI-only)

**Should Add**:
- Clearer uniqueness rules
- Immutability guarantees

---

## Minor Clarifications Needed

1. **Block visibility**: Mentioned but should clarify which blocks are visible (all except background?)
2. **Background block**: Mentioned but details about how it works (intersection observer, viewport detection) could be clearer
3. **Animation**: Mentioned but should clarify it's per-component, not renderer responsibility
4. **Component assignment**: `component?` field mentioned but usage not explained
5. **AI processing**: "Move onto next block instantly" - should clarify this is non-blocking but execution waits for result before proceeding to blocks that depend on it

---

## Recommended Additions Summary

1. Add `displaySnapshot` section (critical)
2. Add Template vs Session section
3. Expand Data access patterns with full syntax
4. Add dataDefs explanation
5. Add exports explanation
6. Add dataRead vs interpolation distinction
7. Expand Page management
8. Add Error handling section
9. Add Status transitions diagram/explanation
10. Expand AI queue details
11. Document all transition types
12. Expand Loop scoping rules
13. Clarify Block instance identity
14. Document complete Block schema
15. Emphasize historySeq importance
16. Add Data source tracking
17. Expand Deterministic replay
18. Add Session persistence
19. Clarify Write-first model
20. Clarify Key uniqueness rules

---

## Structure Improvements

Consider reorganizing to have:
- **Core Concepts**: flow-map, flow-history, blocks, nodes, data
- **Execution Model**: FlowEngine, write-first, status transitions
- **Data System**: Access patterns, scoping, dataDefs, exports
- **AI System**: Queue processing, background execution
- **Restoration**: displaySnapshot, deterministic replay
- **Advanced Features**: Loops, conditions, pages, errors
- **Persistence**: Templates, sessions, save/load
