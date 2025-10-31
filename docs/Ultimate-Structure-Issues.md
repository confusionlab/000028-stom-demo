# Missing or Ambiguous Items in Ultimate-Structure.md

## Critical Ambiguities

### 1. **Data Cache Aggregation Logic** (Contradictory)
**Issue**: 
- Says "data-id must be unique within the whole session" (line 68)
- But also says "Each data-id value is an array (since block-id can have multiple instances)" (line 76)
- **Question**: If data-id is unique in whole session, how can it have multiple instances? Or does the cache aggregate the same data-id across different block-instance-ids?

**Clarification needed**:
- Does the cache aggregate all instances of the same data-id across different block-instance-ids into one array?
- Or does each block-instance-id's data-id create a separate cache entry?
- How does `${data-id}` work when the same data-id appears in multiple block-instance-ids?

### 2. **Block-Instance-ID Generation** (Unclear)
**Issue**: Says "instance acts as counter starting from 0" but doesn't explain:
- Who generates it? (Engine? Database?)
- When is it created? (At block execution time? When adding to flow-history?)
- Is it sequential per block-id or globally unique?
- What's the format? (UUID? ULID? Sequential number?)

**Clarification needed**: Clear mechanism for block-instance-id generation and uniqueness

### 3. **Node Keys** (Missing)
**Issue**: Nodes must have keys (based on V2 schema), but this isn't mentioned in the structure document.
- Are node keys unique?
- Are they auto-generated or human-named?
- Are they immutable like block-id?

**Clarification needed**: Document node key requirements and uniqueness

### 4. **Restoration/Resume Logic** (Missing)
**Issue**: Says "When restoring: Same cache is built from flow-history" but doesn't explain:
- How does engine determine where to resume from?
- What identifies the "active" block-instance-id or current node?
- Does engine replay all history entries or jump to a specific point?
- How is execution state reconstructed?

**Clarification needed**: Complete restoration process documentation

### 5. **Content Interpolation Timing** (Unclear)
**Issue**: When blocks have content with `${data-id}`:
- Is interpolation done BEFORE adding block-instance-id to flow-history? (resolved content stored)
- Or is raw content stored and interpolation done at RENDER time?
- If stored resolved: What if data isn't ready yet?
- If rendered at runtime: How does restoration work without resolved content?

**Clarification needed**: When interpolation happens in the execution lifecycle

### 6. **Data Writing Timing** (Unclear)
**Issue**: For AI and input blocks with data-id:
- Is data written atomically with block-instance-id creation in flow-history?
- Or is block-instance-id created first with pending data, then updated later?
- When exactly does data appear in flow-history?

**Clarification needed**: Exact timing of data writes to flow-history

### 7. **Status Transitions** (Incomplete)
**Issue**: Lists statuses but transitions are unclear:
- When does "processing" → "complete"? (when AI finishes)
- When does "pending" → "active"? (when data becomes ready)
- When does "active" → "complete"? (when user progresses or input submitted)
- What triggers "error" status?
- Can status go backwards? (e.g., complete → error if later validation fails?)

**Clarification needed**: State transition diagram or clear rules

### 8. **Recursion Mechanism** (Vague)
**Issue**: Says "Recursion works by conditionally chaining to recurring nodes" but doesn't explain:
- How does node know it's being called recursively vs first time?
- Does same node execute multiple times (creating multiple instances)?
- How does engine track recursion depth?
- What prevents infinite recursion?

**Clarification needed**: Detailed recursion mechanics with examples

### 9. **Block Visibility Rules** (Ambiguous)
**Issue**: Says "Block can be visible or invisible" but doesn't specify:
- Which block-types are invisible by default? (background mentioned, but are there others?)
- Is visibility determined by block-type or a field?
- How does renderer know which blocks to display?

**Clarification needed**: Clear visibility rules per block-type

### 10. **AI Prompt Interpolation Timing** (Unclear)
**Issue**: When AI blocks have prompts with `${data-id}`:
- Is interpolation done BEFORE queuing the AI request? (resolved prompt queued)
- Or at AI QUEUE PROCESSING time? (when AI service receives it)
- What if data-id referenced in prompt isn't ready yet?
- Does AI block wait for data before queuing, or queue with pending interpolation?

**Clarification needed**: AI prompt interpolation timing in execution flow

### 11. **Error Recovery Details** (Vague)
**Issue**: Says "Engine can retry or skip based on block-type and error type" but doesn't specify:
- When does engine retry vs skip?
- How many retries?
- What error types trigger what actions?
- Does retry create new block-instance-id or update existing?

**Clarification needed**: Error handling decision tree

### 12. **Starting Node** (Missing)
**Issue**: Flow-map must have a starting node, but this isn't mentioned in structure.
- Where is starting node defined?
- How does engine know where to begin?

**Clarification needed**: Starting node specification

### 13. **Execution State Tracking** (Missing)
**Issue**: Engine needs to track current position, but mechanism unclear:
- How does engine know current node?
- How does engine know current block within node?
- Is this stored in flow-history or separate state?
- How is this reconstructed on restore?

**Clarification needed**: Current execution position tracking

### 14. **Node Transitions** (Incomplete)
**Issue**: Only mentions "Jump" and "Conditional jump" explicitly:
- Are there other transition types? (return? end?)
- What happens on "end" transition?
- What does "return" transition do? (call stack mentioned earlier)
- How are transitions evaluated?

**Clarification needed**: Complete transition type reference

### 15. **Pages Storage** (Ambiguous)
**Issue**: Says "Pages stored separately from flow-history (managed by engine state)" but:
- Are pages persisted in session storage?
- How do pages relate to flow-history?
- Are page changes tracked in history?
- How are pages restored?

**Clarification needed**: Page persistence and restoration

### 16. **Background Block Behavior** (Vague)
**Issue**: Background block mentioned but details unclear:
- What makes it invisible? (component has display: none?)
- When does it change background? (intersection observer)
- Is background state persisted in flow-history?
- How is background restored on reload?

**Clarification needed**: Background block mechanics

### 17. **Session Persistence** (Missing)
**Issue**: Not mentioned anywhere:
- How are sessions saved?
- When are they saved? (auto-save? manual?)
- Where are they stored? (database? file?)
- What triggers save?

**Clarification needed**: Session persistence mechanism

### 18. **Block-ID Uniqueness Scope** (Unclear)
**Issue**: Says "Each block in a flow-map has unique block-id" but:
- Unique within a node? Or across entire flow-map?
- Based on your V2 design, should be unique across entire flow-map

**Clarification needed**: Confirm block-id uniqueness scope

### 19. **Data-ID Read Dependencies** (Missing)
**Issue**: Says "Check what data is required to read" but doesn't explain:
- How does engine know what data a block needs?
- Does it parse `${data-id}` in content to find dependencies?
- What if block has multiple data dependencies?
- Does engine wait for ALL dependencies or ANY?

**Clarification needed**: Data dependency resolution

### 20. **Input Block Data Write** (Unclear)
**Issue**: Line 107 mentions "data-id[index]" but this syntax isn't explained:
- What is the index referring to?
- Is data-id an array in input blocks?
- Or is this referring to array access in cache?

**Clarification needed**: Data-id array access syntax

---

## Minor Clarifications Needed

1. **Block-type schema**: What does "AI?: how to process the content" mean? What properties are included?
2. **Component field**: How is component determined? Is it based on block-type or explicitly set?
3. **Content schema**: "string | [string,] | {object}" - what determines which format?
4. **Recursion exit**: How is recursion depth limited? What prevents infinite loops?
5. **Conditional transitions**: What happens if all conditions fail and no default?

---

## Suggested Additions

1. **Execution Flow Diagram**: Visual representation of execution lifecycle
2. **State Transition Diagram**: Visual representation of status transitions
3. **Data Flow Diagram**: How data moves from flow-map → execution → flow-history → cache → renderer
4. **Restoration Flow**: Step-by-step restoration process
5. **Example Execution Trace**: Concrete example showing execution from start to finish with flow-history entries
