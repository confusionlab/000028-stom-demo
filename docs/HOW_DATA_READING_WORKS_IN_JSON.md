# How Data Reading Works in JSON (V2 Format)

## Overview

In V2 format, you specify data connections using **data names** - string identifiers that link blocks together. The engine automatically looks up these names in `flowHistory` when needed.

## JSON Specification

### Writing Data (Input Blocks)

**text-input block:**
```json
{
  "key": "blk-7ea1786f",
  "type": "text-input",
  "prompt": "How are you?",
  "data": "yesterday_feeling",        // ← Name of data item to write
  "dataFormat": "text"
}
```

When the user submits, the engine:
1. Creates a `FlowHistoryEntry` with `status: "completed"`
2. Adds a `DataItem` to the entry:
   ```json
   {
     "name": "yesterday_feeling",
     "value": "I feel tired...",
     "source": "user",
     "type": "string"
   }
   ```

### Reading Data (AI Blocks)

**ai-process block:**
```json
{
  "key": "blk-7ea17870",
  "type": "ai-process",
  "prompt": "Analyze this: {{data.yesterday_feeling.latest}}",
  "dataRead": "yesterday_feeling",   // ← Name of data item to read
  "dataWrite": "analysis",            // ← Name of data item to write
  "outputType": "json"
}
```

The engine:
1. Looks up `yesterday_feeling` in `flowHistory` using `getData()`
2. Uses the latest value for the prompt
3. Writes the AI result to `analysis` in `flowHistory`

### Text Blocks Reading Data

**text block:**
```json
{
  "key": "blk-5ce7c9f5",
  "type": "text",
  "content": "You said: {{data.yesterday_feeling.latest}}"
}
```

OR using the `data` field (legacy compatibility):
```json
{
  "key": "blk-5ce7c9f5",
  "type": "text",
  "data": "yesterday_feeling"  // ← Reads latest value automatically
}
```

## How It Works Internally

1. **Text-input writes data:**
   - User submits → `completeInputBlock()` called
   - Creates `DataItem` with `name: "yesterday_feeling"` in `flowHistory`

2. **AI block reads data:**
   - Engine calls `processAIBlock()`
   - Uses `getData('yesterday_feeling', flowHistory)` to get latest value
   - Interpolates prompt: `"Analyze this: {{data.yesterday_feeling.latest}}"` → `"Analyze this: I feel tired..."`
   - Sends to AI service

3. **AI block writes data:**
   - AI completes → Creates `DataItem` with `name: "analysis"` in `flowHistory`

## Example Flow

```json
{
  "blocks": [
    {
      "key": "blk-1",
      "type": "text-input",
      "prompt": "What's your name?",
      "data": "userName"           // ← Writes to "userName"
    },
    {
      "key": "blk-2",
      "type": "ai-process",
      "prompt": "Greet {{data.userName.latest}}",
      "dataRead": "userName",      // ← Reads from "userName"
      "dataWrite": "greeting"       // ← Writes to "greeting"
    },
    {
      "key": "blk-3",
      "type": "text",
      "data": "greeting"           // ← Reads from "greeting"
    }
  ]
}
```

**Execution flow:**
1. `blk-1` executes → user types "Alice" → writes `{name: "userName", value: "Alice"}` to history
2. `blk-2` executes → reads `userName` → gets "Alice" → prompt becomes "Greet Alice" → AI responds → writes `{name: "greeting", value: "Hello Alice!"}` to history
3. `blk-3` executes → reads `greeting` → displays "Hello Alice!"

## Key Points

- **Data names are just strings** - no special syntax needed in JSON
- **`data` field** = name to write (for inputs) or read (for text blocks)
- **`dataRead` field** = name to read (for AI blocks)
- **`dataWrite` field** = name to write (for AI blocks)
- **Engine handles lookup** - automatically searches `flowHistory` for matching `name` values
- **Uses `latest` strategy by default** - gets the most recent value with that name

## Your Example (morning.json)

```json
{
  "type": "text-input",
  "data": "yesterday_feeling"    // ← Writes to "yesterday_feeling"
},
{
  "type": "ai-process",
  "dataRead": "yesterday_feeling",  // ← Reads from "yesterday_feeling"
  "dataWrite": ""                    // ← Writes to empty string (no output)
}
```

The engine will:
1. When text-input completes → write `yesterday_feeling` to history
2. When ai-process executes → read `yesterday_feeling` from history → use in prompt
3. The AI result will be written to history but not stored in a variable (since `dataWrite` is empty)

