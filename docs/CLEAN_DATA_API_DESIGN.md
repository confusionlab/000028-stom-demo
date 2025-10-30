# Clean Data API Design

## ✅ Implementation Complete

This document describes the implemented clean data API using `dataRead` and `dataWrite` consistently across all blocks.

## Core Principles

1. **Explicit Separation**: All blocks use `dataRead` for reading, `dataWrite` for writing
2. **Type Safety**: Support complex data types (arrays, objects, KV pairs, JSON)
3. **Extensible**: Easy to add new data formats in the future
4. **No Backward Compatibility**: Clean break, no legacy support

## Data Format Types

Defined in `types/schemas.ts`:

```typescript
export type DataFormat = 
  | 'text'           // Plain string
  | 'array'          // Array of strings
  | 'kv'             // Key-value pairs: [{ key: string, value?: string }]
  | 'object'         // Complex object (e.g., card objects)
  | 'json'           // JSON data (arbitrary structure)
  | 'cards'          // Array of card objects (specific type)

export type BlockDataType = 
  | 'text'           // Plain string
  | 'array'          // Array of strings
  | 'object'         // Complex object
  | 'json'           // JSON data
  | 'cards'          // Array of card objects
```

## Block Schema Updates

### Read-Only Blocks

**`text` block**:
```typescript
{
  type: 'text',
  content?: string,              // Static content (alternative to dataRead)
  dataRead?: string,             // Variable to read and display
  dataType?: 'text' | 'json'     // Expected type (optional, inferred if not specified)
}
```

**`card-stack` block**:
```typescript
{
  type: 'card-stack',
  dataRead: string,              // Variable containing array of card objects
  dataType: 'cards',             // Explicit type: expects card objects
  topText?: string,
  bottomText?: string
}
```

### Write-Only Blocks

**`text-input` block**:
```typescript
{
  type: 'text-input',
  prompt: string,
  inputType: 'bullet-points' | 'paragraph',
  dataWrite: string,             // Variable to write user input to (REQUIRED)
  dataFormat?: 'text' | 'array' | 'kv' | 'object' | 'json'  // How to format/store the input (defaults to 'text')
}
```

**`select-card-stack` block**:
```typescript
{
  type: 'select-card-stack',
  prompt?: string,
  dataRead?: string,             // Variable containing array of cards (alternative to inline cards)
  cards?: CardData[],            // Inline cards (alternative to dataRead)
  dataWrite: string,              // Variable to write selection to (REQUIRED)
  dataFormat?: 'text' | 'array' | 'cards',  // Format: 'text' = just textContent, 'array' = array of textContent, 'cards' = full card objects (defaults to 'text')
  topText?: string,
  bottomText?: string,
  selectType?: 'single-select' | 'multi-select',
  limit?: number
}
```

### Read+Write Blocks

**`ai-process` block**:
```typescript
{
  type: 'ai-process',
  prompt: string,
  dataRead: string,              // Variable to read input from
  dataWrite: string,              // Variable to write output to
  outputType: 'text' | 'json'     // AI output format
}
```

**`ai-branch` block**:
```typescript
{
  type: 'ai-branch',
  prompt: string,
  dataRead: string,              // Variable to read input from
  dataWrite: string,              // Variable to write classification to
  options: string[]              // Classification options
}
```

## Data Format Specifications

### `text`
- **Input**: Plain string
- **Storage**: String value
- **Example**: `"Hello world"`

### `array`
- **Input**: Array of strings
- **Storage**: `string[]`
- **Example**: `["item1", "item2", "item3"]`

### `kv`
- **Input**: Key-value pairs
- **Storage**: `[{ key: string, value?: string }]`
- **Example**: `[{ key: "name", value: "John" }, { key: "age" }]`

### `object`
- **Input**: Complex object
- **Storage**: `Record<string, unknown>`
- **Example**: `{ name: "John", age: 30, tags: ["dev", "js"] }`

### `json`
- **Input**: JSON data
- **Storage**: `unknown` (parsed JSON)
- **Example**: Any valid JSON structure

### `cards`
- **Input**: Array of card objects
- **Storage**: `CardData[]`
- **CardData**: `{ textContent: string, textTop?: string, textBottom?: string, bgColor?: string, imageUrl?: string }`
- **Example**: `[{ textContent: "Card 1", textTop: "Top", textBottom: "Bottom" }]`

## Implementation Details

### ✅ Schema Updates (`types/schemas.ts`)
- All block schemas updated to use `dataRead`/`dataWrite`
- Added `dataFormatSchema` and `dataTypeSchema` enums
- Updated both V1 and V2 schemas

### ✅ Data Formatting Utilities (`lib/dataFormatting.ts`)
- `formatCardSelection()`: Formats card selections according to `dataFormat`
- `formatTextInput()`: Formats text input according to `dataFormat`  
- `formatAIOutput()`: Formats AI output according to `outputType`

### ✅ Flow Engine Updates
- `flowEngineV2.ts`: Uses `dataWrite` and applies formatting based on `dataFormat`
- `flowEngine.ts`: Updated to use `dataRead` for dependency tracking
- `extractDataItems()`: Now reads from `dataRead` property

### ✅ Component Updates
- `Player.tsx`: Updated to pass `dataRead`/`dataWrite` values to components
- Block components updated to receive correct prop names

## Usage Examples

### Text Input with Array Format
```json
{
  "type": "text-input",
  "prompt": "List your top priorities:",
  "inputType": "bullet-points",
  "dataWrite": "priorities",
  "dataFormat": "array"
}
```
Stores as: `["priority1", "priority2", "priority3"]`

### Select Card Stack with Cards Format
```json
{
  "type": "select-card-stack",
  "prompt": "Choose your approach:",
  "cards": [
    { "textContent": "Iterative", "textTop": "Approach" },
    { "textContent": "Big Bang", "textTop": "Approach" }
  ],
  "dataWrite": "selected_approach",
  "dataFormat": "cards"
}
```
Stores as: `[{ textContent: "Iterative", textTop: "Approach" }]`

### Text Input with KV Format
```json
{
  "type": "text-input",
  "prompt": "Enter key-value pairs (format: key: value):",
  "inputType": "bullet-points",
  "dataWrite": "config",
  "dataFormat": "kv"
}
```
Input: `"name: John\nage: 30\ncity"`
Stores as: `[{ key: "name", value: "John" }, { key: "age", value: "30" }, { key: "city" }]`

## Migration Guide

Update existing JSON session files:

1. **`text` blocks**: Change `"data"` → `"dataRead"`
2. **`text-input` blocks**: Change `"data"` → `"dataWrite"` (add `dataFormat` if needed)
3. **`card-stack` blocks**: Change `"data"` → `"dataRead"`
4. **`select-card-stack` blocks**: Change `"data"` → `"dataRead"`, ensure `dataWrite` is present and required

### Example Migration

**Before:**
```json
{
  "type": "select-card-stack",
  "data": "",
  "dataWrite": "card_selected",
  "cards": [...]
}
```

**After:**
```json
{
  "type": "select-card-stack",
  "dataRead": "",  // Optional - can use inline cards instead
  "dataWrite": "card_selected",  // Required
  "dataFormat": "text",  // Optional, defaults to 'text'
  "cards": [...]
}
```

## Future Extensibility

To add new data formats:
1. Add to `dataFormatSchema` enum in `types/schemas.ts`
2. Add formatting logic in `lib/dataFormatting.ts`
3. Update flow engine to handle new format

No backward compatibility needed - clean API going forward!

