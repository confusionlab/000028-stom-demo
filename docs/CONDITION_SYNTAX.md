# Condition Syntax for Branching in V2

## Short Answer

**Use `${variable}` syntax**, where `variable` is just the **data name** (not `data.variable.latest`).

## How It Works

### Current Implementation

1. **Variables are extracted from `flowHistory`**: 
   - `FlowEngineV2.extractVariablesFromHistory()` reads all `DataItem` entries from `flowHistory`
   - Each data name becomes a key in `this.state.variables`
   - Values are stored as `VariableStatus` objects with `.value` property

2. **Conditions use `${variable}` syntax**:
   - `evaluateCondition()` uses `interpolateVariables()` which looks for `${variable}` patterns
   - The variable name is just the data name (e.g., `yesterday_feeling`)
   - `interpolateVariables()` automatically extracts `.value` from `VariableStatus` objects

### Example

```json
{
  "type": "conditional",
  "conditions": [
    {
      "check": "${yesterday_feeling_type} === 'good'",
      "target": "node-107874e7"
    },
    {
      "check": "${yesterday_feeling_type} === 'bad'",
      "target": "node-71062495"
    }
  ],
  "default": "node-107874e7"
}
```

**What happens:**
1. `yesterday_feeling_type` is written to `flowHistory` by an AI block
2. `extractVariablesFromHistory()` extracts it → `this.state.variables["yesterday_feeling_type"] = { value: "good", status: "ready" }`
3. Condition: `"${yesterday_feeling_type} === 'good'"`
4. `interpolateVariables()` replaces `${yesterday_feeling_type}` with `"good"` (extracts `.value`)
5. Condition becomes: `"good === 'good'"` → `true`

## Syntax Options

### ✅ Correct: Use `${}` with data name

```json
"check": "${yesterday_feeling_type} === 'good'"
```

Where `yesterday_feeling_type` is the data name from `flowHistory`.

### ❌ Wrong: Just the name (no `${}`)

```json
"check": "yesterday_feeling_type === 'good'"
```

This won't work - the condition evaluator expects `${}` syntax for variable interpolation.

### ❌ Wrong: Using `data.name.latest` syntax

```json
"check": "${data.yesterday_feeling_type.latest} === 'good'"
```

This won't work because:
- `interpolateVariables()` looks for `${variable}` where `variable` is a key in the `variables` object
- `data.yesterday_feeling_type.latest` is not a variable key - it's data access syntax
- Variables are extracted from `flowHistory` and stored as flat keys (just the data name)

## Important Notes

1. **Variable names = Data names**: The data name from `flowHistory` becomes the variable name
   - If you write `{ name: "yesterday_feeling_type", value: "good" }` to history
   - Then `${yesterday_feeling_type}` works in conditions

2. **No `data.` prefix needed**: Since variables are extracted from `flowHistory` and stored as flat keys, you don't need `data.` prefix

3. **Latest value automatically**: `extractVariablesFromHistory()` already gets the latest value for each data name, so you don't need `.latest` suffix

4. **Works with nested values**: If you need to access nested properties, use dot notation:
   ```json
   "check": "${analysis.result} === 'positive'"
   ```
   Where `analysis` is a data name, and `result` is a property within its value

## Migration Note

In V2, conditions still use `${variable}` syntax because:
- Variables are extracted from `flowHistory` into `this.state.variables`
- This maintains backward compatibility with V1
- The condition evaluator hasn't been updated to use `getData()` directly yet

Future enhancement could support `{{data.name.latest}}` syntax directly in conditions, but for now, `${variable}` is the way to go!

