# Clean Data API Design

## Core Principles

1. **Explicit Separation**: All blocks use `dataRead` for reading, `dataWrite` for writing
2. **Type Safety**: Support complex data types (arrays, objects, KV pairs, JSON)
3. **Extensible**: Easy to add new data formats in the future
4. **No Backward Compatibility**: Clean break, no legacy support

## Data Format Types

```typescript
type DataFormat = 
  | 'text'           // Plain string
  | 'array'          // Array of strings
  | 'kv'             // Key-value pairs: [{ key: string, value?: string }]
  | 'object'         // Complex object (e.g., card objects)
  | 'json'           // JSON data (arbitrary structure)
  | 'cards'          // Array of card objects (specific type)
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
  dataWrite: string,             // Variable to write user input to
  dataFormat: 'text' | 'array' | 'kv'  // How to format/store the input
}
```

**`select-card-stack` block**:
```typescript
{
  type: 'select-card-stack',
  prompt?: string,
  dataRead?: string,             // Variable containing array of cards (alternative to inline cards)
  cards?: CardData[],             // Inline cards (alternative to dataRead)
  dataWrite: string,              // Variable to write selection to
  dataFormat?: 'text' | 'array' | 'cards',  // Format: 'text' = just textContent, 'array' = array of textContent, 'cards' = full card objects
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

## Implementation Plan

1. **Schema Updates**: Update all block schemas to use `dataRead`/`dataWrite`
2. **Type Definitions**: Create shared data format types
3. **Flow Engine**: Update to handle new schema
4. **Components**: Update components to use new props
5. **Data Processing**: Add utilities to format data according to `dataFormat`

## Migration Notes

- All existing `data` properties become `dataRead` or `dataWrite` as appropriate
- `select-card-stack`: `data` → `dataRead`, keep `dataWrite` (make required)
- `text-input`: `data` → `dataWrite`
- `card-stack`: `data` → `dataRead` with `dataType: 'cards'`
- `text`: `data` → `dataRead`

