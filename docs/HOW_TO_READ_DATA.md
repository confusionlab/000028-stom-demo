# How to Read Data in V2 Format

## Overview

In V2, data is stored in `flowHistory` entries, not in a `variables` object. Each block execution creates a `FlowHistoryEntry` with `data` items that contain the values produced.

## Methods

### 1. Direct Access with `getData()` Helper

```typescript
import { getData } from './lib/dataAccess';
import { SessionDocument } from './types/schemas';

// Get latest value (defaults to innermost loop context if in a loop)
const userName = getData('userName', sessionDocument.flowHistory);

// Get latest globally (ignore loop context)
const userName = getData('userName', sessionDocument.flowHistory, {
  strategy: { kind: 'globalLatest' }
});

// Get all values (useful for arrays)
const allAnswers = getData('answer', sessionDocument.flowHistory, {
  strategy: { kind: 'all' }
});

// Get nth value (0-indexed)
const firstAnswer = getData('answer', sessionDocument.flowHistory, {
  strategy: { kind: 'nth', index: 0 }
});

// Get latest from specific block
const analysis = getData('problem_analysis', sessionDocument.flowHistory, {
  strategy: { kind: 'latestFromBlock', blockKey: 'blk-0155c104' }
});

// Get latest from specific loop iteration
const loopAnswer = getData('answer', sessionDocument.flowHistory, {
  strategy: { kind: 'latestFromLoop', loopContextId: 'loop-abc123' }
});
```

### 2. Text Interpolation (New Syntax)

Use `{{data.<name>.*}}` syntax in text strings:

```typescript
import { interpolateVariablesV2 } from './lib/variableInterpolationV2';

const text = "Hello {{data.userName.latest}}!";
const resolved = interpolateVariablesV2(text, {
  flowHistory: sessionDocument.flowHistory
});
// Result: "Hello John!" (if userName was set to "John")
```

**Available patterns:**
- `{{data.userName.latest}}` - Latest value (loop-scoped if in loop)
- `{{data.userName.globalLatest}}` - Latest globally
- `{{data.userName.all}}` - All values as comma-separated string
- `{{data.userName.nth[0]}}` - First value (0-indexed)
- `{{block.blk-123.data.result.latest}}` - Latest from specific block

### 3. Legacy Syntax Still Works

The old `${variable}` syntax still works for backward compatibility:

```typescript
const text = "Hello ${userName}!";
const resolved = interpolateVariablesV2(text, {
  variables: { userName: 'John' }, // Legacy fallback
  flowHistory: sessionDocument.flowHistory
});
```

### 4. Accessing in Blocks

Blocks automatically get data from `flowHistory` when they execute. The engine extracts data items based on `dataDefs` in the block definition.

**Example:**
```typescript
// In a text block:
{
  type: 'text',
  content: "Your answer: {{data.userAnswer.latest}}"
}

// In an AI block:
{
  type: 'ai-process',
  prompt: "Analyze this: {{data.problemDescription.latest}}",
  dataRead: "problemDescription",  // Reads from history
  dataWrite: "analysis"            // Writes to history
}
```

## Scoping Rules

### Loop Scoping (Default)
When inside a loop, `latest` defaults to the innermost loop context:

```typescript
// Inside a loop iteration
const currentAnswer = getData('answer', flowHistory);
// Returns the latest answer from THIS loop iteration
```

### Global Scoping
To get the latest value regardless of loop context:

```typescript
const globalAnswer = getData('answer', flowHistory, {
  strategy: { kind: 'globalLatest' }
});
```

### Block Scoping
To get data from a specific block:

```typescript
const blockData = getData('result', flowHistory, {
  strategy: { kind: 'latestFromBlock', blockKey: 'blk-abc123' }
});
```

## Data Items Structure

Each `FlowHistoryEntry` contains a `data` array:

```typescript
{
  instanceId: "inst-123",
  blockKey: "blk-456",
  status: "completed",
  data: [
    {
      name: "userName",
      value: "John",
      source: "user",  // 'user' | 'ai' | 'system' | 'computed'
      type: "string"
    },
    {
      name: "analysis",
      value: { summary: "...", solutions: [...] },
      source: "ai",
      type: "json"
    }
  ]
}
```

## Examples

### Example 1: Get Latest User Input
```typescript
const lastInput = getData('userResponse', sessionDocument.flowHistory);
// Returns the latest userResponse value
```

### Example 2: Get All Values from a Loop
```typescript
const allIterations = getData('iterationResult', sessionDocument.flowHistory, {
  strategy: { kind: 'all' }
});
// Returns array of all iterationResult values
```

### Example 3: Interpolate in Text Block
```typescript
const block = {
  type: 'text',
  content: "Based on your input '{{data.userInput.latest}}', here's the analysis: {{data.aiAnalysis.latest}}"
};

const rendered = interpolateVariablesV2(block.content, {
  flowHistory: sessionDocument.flowHistory
});
```

### Example 4: Conditional Logic
```typescript
// Check if data exists
const value = getData('someData', flowHistory);
if (value !== undefined) {
  // Use the value
  console.log('Data:', value);
} else {
  // Data not found
  console.log('No data yet');
}
```

## Migration from V1

**Old way (V1):**
```typescript
const userName = sessionData.variables.userName;
```

**New way (V2):**
```typescript
const userName = getData('userName', sessionDocument.flowHistory);
```

Both work! The engine handles both formats automatically during the transition period.

