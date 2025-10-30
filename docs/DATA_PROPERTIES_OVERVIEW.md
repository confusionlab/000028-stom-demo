# Data Properties Overview

## Current State Analysis

### Block Types and Their Data Properties

| Block Type | Read Property | Write Property | Purpose | Notes |
|-----------|--------------|----------------|---------|-------|
| `text` | `data` | N/A | Display variable content | Reads from `data` variable |
| `text-input` | N/A | `data` | Store user input | **Uses `data` for writing** |
| `card-stack` | `data` | N/A | Display cards from variable | Reads array of cards from `data` |
| `select-card-stack` | `data` | `dataWrite` | Read cards + write selection | **DUAL PURPOSE**: `data` reads cards, `dataWrite` writes selection |
| `ai-process` | `dataRead` | `dataWrite` | Read input + write AI output | Explicit separation |
| `ai-branch` | `dataRead` | `dataWrite` | Read input + write classification | Explicit separation |
| `heading` | N/A | N/A | Static content | No data properties |
| `background` | N/A | N/A | Visual styling | No data properties |
| `page` | N/A | N/A | Page management | No data properties |

### Inconsistencies Identified

1. **Mixed Patterns:**
   - `text-input` uses `data` for writing (implicit)
   - `select-card-stack` uses `data` for reading AND `dataWrite` for writing (mixed)
   - AI blocks use `dataRead` + `dataWrite` (explicit separation)

2. **Ambiguity:**
   - `data` means different things:
     - For `text`: READ variable content
     - For `text-input`: WRITE user input
     - For `card-stack`: READ cards array
     - For `select-card-stack`: READ cards array (but also can write if `dataWrite` not specified)

3. **Special Case: `select-card-stack`**
   - Has both `data` (read) and `dataWrite` (write)
   - `data` is optional (can use inline `cards` instead)
   - `dataWrite` defaults to `data` if not specified
   - This creates confusion: what does `data` mean in this context?

### Current Schema Definitions

```typescript
// text-input
data: z.string().describe('Key in data object where user input will be stored')

// select-card-stack  
data: z.string().optional().describe('Variable name containing array of available card objects (alternative to inline cards)')
dataWrite: z.string().optional().describe('Key to write selected cards to (defaults to data if not specified)')

// ai-process & ai-branch
dataRead: z.string().describe('Variable name to read input data from')
dataWrite: z.string().describe('Variable name to write AI output to')
```

### Implementation Details

**Player.tsx** (line 1271):
```typescript
const writeKey = item.dataWrite || item.data; // Fallback logic for select-card-stack
```

**flowEngineV2.ts** (completeInputBlock):
- Currently handles `select-card-stack` specially to prefer `dataWrite` over `data`
- Other blocks use `data` directly

## Issues to Resolve

1. **Naming Consistency**: Should all write operations use `dataWrite`?
2. **Read Operations**: Should all read operations use `dataRead`?
3. **Dual-Purpose Blocks**: How to handle blocks that both read and write?
4. **Backward Compatibility**: What about existing sessions using `data` for writing?

## Recommendations

### Option A: Explicit Separation (Recommended)
- **Read-only blocks**: Use `dataRead` (or `data` for simple cases)
- **Write-only blocks**: Use `dataWrite`
- **Read+Write blocks**: Use both `dataRead` and `dataWrite`

**Pros:**
- Clear intent
- Consistent with AI blocks
- Self-documenting

**Cons:**
- Breaking change for `text-input` blocks
- More verbose

### Option B: Single `data` Property (Simpler)
- **Read-only blocks**: `data` for reading
- **Write-only blocks**: `data` for writing  
- **Read+Write blocks**: `data` for writing, use inline or separate property for reading

**Pros:**
- Less verbose
- No breaking changes needed
- Simpler API

**Cons:**
- Less explicit about intent
- `select-card-stack` still needs special handling

### Option C: Hybrid (Current State Improved)
- Keep `data` for simple read/write operations
- Use `dataRead`/`dataWrite` explicitly when block does both

**Pros:**
- Minimal changes
- Flexible

**Cons:**
- Still inconsistent
- Requires understanding which blocks need which

## Proposed Clean API

### Recommended Approach: Explicit Separation

```typescript
// Read-only blocks
text: { dataRead?: string }  // or just data for backward compat
card-stack: { dataRead: string }

// Write-only blocks  
text-input: { dataWrite: string }  // Changed from data
select-card-stack: { dataRead?: string, dataWrite: string }  // Explicit

// Read+Write blocks
ai-process: { dataRead: string, dataWrite: string }
ai-branch: { dataRead: string, dataWrite: string }
```

**Migration Strategy:**
1. Support both `data` and `dataWrite` for `text-input` (backward compat)
2. Prefer `dataWrite` when present
3. Deprecate `data` for writing in documentation
4. Eventually remove `data` fallback

## Questions to Answer

1. Should `text-input` use `data` or `dataWrite`?
2. Should `select-card-stack` always require `dataWrite` explicitly?
3. Should read-only blocks use `dataRead` for consistency?
4. What's the migration path for existing sessions?

