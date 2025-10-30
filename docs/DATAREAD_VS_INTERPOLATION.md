# dataRead vs Interpolation: What's the Difference?

## TL;DR

**They're NOT the same thing!** They serve different purposes:

- **`dataRead` field** = Declarative: "Read this data name for processing/validation"
- **`${variable}` or `{{data.name.latest}}`** = Interpolation: "Replace this placeholder in the prompt text"

## How They Work Together

### Example 1: Using `dataRead` only

```json
{
  "type": "ai-process",
  "prompt": "Analyze this input",
  "dataRead": "yesterday_feeling",
  "dataWrite": "analysis"
}
```

**What happens:**
1. `dataRead: "yesterday_feeling"` → Engine validates data exists and passes it to AI service
2. The AI service reads `currentVariables["yesterday_feeling"]` and passes it as `inputData` parameter
3. The **prompt text stays as-is**: "Analyze this input"
4. The AI service receives both the prompt AND the inputData separately

### Example 2: Using interpolation in prompt

```json
{
  "type": "ai-process",
  "prompt": "Analyze: {{data.yesterday_feeling.latest}}",
  "dataRead": "yesterday_feeling",
  "dataWrite": "analysis"
}
```

**What happens:**
1. `{{data.yesterday_feeling.latest}}` → Interpolates the prompt BEFORE sending to AI
2. Prompt becomes: "Analyze: I feel tired..." (actual value inserted)
3. `dataRead: "yesterday_feeling"` → Still validates and passes to AI service
4. The AI service receives:
   - `prompt`: "Analyze: I feel tired..." (interpolated)
   - `inputData`: "I feel tired..." (from dataRead)

### Example 3: Using only interpolation (no dataRead)

```json
{
  "type": "ai-process",
  "prompt": "Analyze: {{data.yesterday_feeling.latest}}",
  "dataWrite": "analysis"
}
```

**What happens:**
1. `{{data.yesterday_feeling.latest}}` → Interpolates the prompt
2. Prompt becomes: "Analyze: I feel tired..."
3. **No `dataRead`** → No validation, no separate inputData parameter
4. AI service receives:
   - `prompt`: "Analyze: I feel tired..." (interpolated)
   - `inputData`: "" (empty, since no dataRead)

## The Key Difference

| Feature | `dataRead` | `{{data.name.latest}}` / `${variable}` |
|---------|-----------|----------------------------------------|
| **Purpose** | Declarative data reference | Text interpolation |
| **When used** | Validation, AI service input | Prompt text replacement |
| **Result** | Passes data separately to AI | Replaces placeholder in prompt |
| **Required** | Optional (but recommended) | Optional |
| **Location** | Block field | Inside prompt text |

## Best Practice

**Use BOTH** for clarity and flexibility:

```json
{
  "type": "ai-process",
  "prompt": "Based on this: {{data.yesterday_feeling.latest}}, analyze it.",
  "dataRead": "yesterday_feeling",
  "dataWrite": "analysis"
}
```

**Why?**
- `{{data.yesterday_feeling.latest}}` makes the prompt readable and includes context
- `dataRead: "yesterday_feeling"` ensures validation and can be used by the AI service for separate processing

## Current Implementation

Looking at the code:

1. **FlowEngineV2** (line 487): Validates `dataRead` exists
2. **FlowEngineV2** (line 502): Interpolates prompt using `interpolateVariablesV2()`
3. **AsyncAIService** (line 105): Reads `inputData` from `currentVariables[task.dataRead]`

So the AI service receives:
- `prompt`: Interpolated text (with `{{}}` replaced)
- `inputData`: Raw value from `dataRead` field

Both can reference the same data, but they're used differently!

