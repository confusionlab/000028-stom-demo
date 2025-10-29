## Stom AI + Flow Execution Guide

This document explains how flows execute, how branching, conditions, and loops work, and how AI integrates into the runtime. It also covers variable handling, non-blocking AI, and the `Player` UI integration.

### Flow Model

- **Nodes**: Each node contains an ordered list of blocks and a `next` transition definition.
- **Blocks**: Building units rendered or processed in order. Some are visible, some are invisible/process-only.
- **Transitions**: Decide where to navigate after a node completes. Types: `jump`, `conditional`, `loop`, `return`, `end`.
- **Session**: A flow run with mutable `variables`, `pages`, and `metadata` (position, call stack, loops, rendered history).

Schemas (subset) are defined via Zod:

```184:189:/Users/kihaahn/code/028_Stom/stom-demo/types/schemas.ts
export const flowNodeSchema = z.object({
  blocks: z.array(blockSchema).describe('Array of blocks to execute in this node'),
  next: transitionSchema.describe('Transition definition for what happens after blocks execute'),
});
```

```173:179:/Users/kihaahn/code/028_Stom/stom-demo/types/schemas.ts
export const transitionSchema = z.discriminatedUnion('type', [
  jumpTransitionSchema,
  conditionalTransitionSchema,
  loopTransitionSchema,
  returnTransitionSchema,
  endTransitionSchema,
]);
```

### Execution Lifecycle

The `FlowEngine` executes one block at a time, tracks the current node and block index, and navigates when a node’s blocks are finished.

```176:207:/Users/kihaahn/code/028_Stom/stom-demo/lib/flowEngine.ts
async executeCurrentNode(): Promise<ExecutionResult> {
  const node = this.session.nodes[this.state.currentNode];
  if (this.currentNodeBlockIndex >= node.blocks.length) {
    const nextNode = this.evaluateTransition(node.next);
    this.currentNodeBlockIndex = 0;
    if (nextNode && nextNode !== null) {
      this.state.currentNode = nextNode;
    }
    return { blocks: [], nextNode, needsInput: false };
  }
  const block = node.blocks[this.currentNodeBlockIndex];
  if (block.type === 'page') { await this.processPageBlock(block); }
  const blockMeta = getBlockMetadata(block);
  if (blockMeta.isAIProcessing) { this.processAIBlock(block); }
  if (blockRequiresInput(block)) {
    const blockKey = `${this.state.currentNode}_${this.currentNodeBlockIndex}`;
    if (this.inputBlockProcessed.has(blockKey)) { this.currentNodeBlockIndex++; return this.executeCurrentNode(); }
    this.inputBlockProcessed.add(blockKey);
    this.state.renderedPositions.push({ nodeId: this.state.currentNode, blockIndex: this.currentNodeBlockIndex });
    return { blocks: [block], nextNode: this.state.currentNode, needsInput: true };
  }
  this.currentNodeBlockIndex++;
  this.state.renderedPositions.push({ nodeId: this.state.currentNode, blockIndex: this.currentNodeBlockIndex - 1 });
  return { blocks: [block], nextNode: this.state.currentNode, needsInput: false };
}
```

Key points:

- Page blocks are executed immediately (invisible) to create/update pages.
- AI blocks fire non-blocking work; UI can continue to next block while AI runs.
- Input blocks pause the engine and return `needsInput: true`. After the user submits, `advanceBlockIndex()` is called and execution resumes.

### Blocks and Metadata

Block behavior is centralized in a registry: visibility, input requirements, whether the block triggers AI, etc.

```48:66:/Users/kihaahn/code/028_Stom/stom-demo/lib/blockMetadata.ts
export const BLOCK_METADATA: Record<Block['type'], BlockMetadata> = {
  'heading': { name: 'Heading', category: 'display', visible: true, requiresInput: false, autoAdvanceable: true, ... },
  'text': { name: 'Text', category: 'display', visible: true, requiresInput: false, autoAdvanceable: true, ... },
```

```127:152:/Users/kihaahn/code/028_Stom/stom-demo/lib/blockMetadata.ts
'ai-process': { ... isAIProcessing: true },
'ai-branch': { ... affectsFlow: true, isAIProcessing: true },
'page': { ... visible: false, ... },
```

Helper functions:

```171:187:/Users/kihaahn/code/028_Stom/stom-demo/lib/blockMetadata.ts
export function getBlockMetadata(block: Block): BlockMetadata { return BLOCK_METADATA[block.type]; }
export function isBlockVisible(block: Block): boolean { return BLOCK_METADATA[block.type]?.visible ?? true; }
export function requiresUserInput(block: Block): boolean { return BLOCK_METADATA[block.type]?.requiresInput ?? false; }
```

### Variables and Status

- Variables are stored with a status: `ready`, `pending`, or `error`.
- AI sets outputs to `pending` immediately, then updates to `ready` when results arrive.

```15:20:/Users/kihaahn/code/028_Stom/stom-demo/lib/asyncAIService.ts
export interface VariableStatus {
  value: any;
  status: 'ready' | 'pending' | 'error';
  aiTask?: AITask;
}
```

Engine APIs:

```134:144:/Users/kihaahn/code/028_Stom/stom-demo/lib/flowEngine.ts
setVariableReady(key: string, value: any): void { this.state.variables[key] = { value, status: 'ready' }; }
```

```148:155:/Users/kihaahn/code/028_Stom/stom-demo/lib/flowEngine.ts
setVariablePending(key: string, aiTask?: AITask): void { this.state.variables[key] = { value: null, status: 'pending', aiTask }; }
```

```159:164:/Users/kihaahn/code/028_Stom/stom-demo/lib/flowEngine.ts
setVariableError(key: string, error: string): void { this.state.variables[key] = { value: error, status: 'error' }; }
```

### Branching with Conditions

The engine supports `conditional` transitions that evaluate a list of condition checks; the first true condition decides the target, otherwise a `default` applies.

```309:316:/Users/kihaahn/code/028_Stom/stom-demo/lib/flowEngine.ts
case 'conditional':
  for (const condition of transition.conditions) {
    if (evaluateCondition(condition.check, this.state.variables)) {
      return condition.target;
    }
  }
  return transition.default || null;
```

Condition syntax is safe and supports:

- Comparison: `===`, `!==`, `>`, `<`, `>=`, `<=`
- Boolean operators: `&&`, `||`, negation `!`
- Parentheses for grouping
- Variable interpolation like `${sentiment} === 'negative'`

```33:52:/Users/kihaahn/code/028_Stom/stom-demo/lib/conditionEvaluator.ts
export function evaluateCondition(condition: string, variables: Record<string, any>): boolean {
  const interpolated = interpolateVariables(condition, variables);
  const node = parseCondition(interpolated);
  return evaluateConditionNode(node);
}
```

### Loops

Loops are transitions with type `loop`. They track iterations per `loopKey` and evaluate an `exitCondition`. If the exit condition is met (or `maxIterations` reached), control jumps to `onExit`; otherwise execution jumps back to `target`.

```329:360:/Users/kihaahn/code/028_Stom/stom-demo/lib/flowEngine.ts
private handleLoopTransition(transition: any): string {
  const loopKey = `${this.state.currentNode}_${transition.target}`;
  const loopState = this.state.loopStates[loopKey];
  if (!loopState) { this.state.loopStates[loopKey] = { iterations: 0, targetNode: transition.target }; return transition.target; }
  const shouldExit = evaluateCondition(transition.exitCondition, this.state.variables);
  if (shouldExit || loopState.iterations >= transition.maxIterations - 1) {
    delete this.state.loopStates[loopKey];
    return transition.onExit;
  }
  loopState.iterations++;
  return transition.target;
}
```

Schema for loops:

```157:163:/Users/kihaahn/code/028_Stom/stom-demo/types/schemas.ts
export const loopTransitionSchema = z.object({
  type: z.literal('loop'),
  target: z.string(),
  maxIterations: z.number().int().positive(),
  exitCondition: z.string(),
  onExit: z.string(),
});
```

Guidelines:

- Ensure the `exitCondition` eventually becomes true or rely on `maxIterations` as a hard stop.
- Because AI work is non-blocking, your exit condition should check variable readiness and value, e.g., `${summary_ready} === true` or `${confidence} >= 0.8`.

### AI Processing (Non-blocking)

Two block types integrate AI:

- `ai-process`: Prompts AI using `dataRead` as input and writes result to `dataWrite`.
- `ai-branch`: Classifies input against `options` and writes the chosen label to `dataWrite`.

Both are invisible and auto-advance while work runs in the background.

```363:439:/Users/kihaahn/code/028_Stom/stom-demo/lib/flowEngine.ts
private processAIBlock(block: Block): void {
  if (block.type === 'ai-process') {
    const inputDataStatus = this.state.variables[block.dataRead];
    if (!inputDataStatus || inputDataStatus.status !== 'ready') { return; }
    this.setVariablePending(block.dataWrite);
    if (!this.aiSubscriptions.has(block.dataWrite)) {
      const unsubscribe = asyncAIService.subscribeToVariable(block.dataWrite, (status) => { /* mirrors status */ });
      this.aiSubscriptions.set(block.dataWrite, unsubscribe);
    }
    asyncAIService.queueAITask({ prompt: block.prompt, dataRead: block.dataRead, dataWrite: block.dataWrite, outputType: block.outputType || 'text' }, this.convertToLegacyVariables(this.state.variables));
  } else if (block.type === 'ai-branch') {
    const inputDataStatus = this.state.variables[block.dataRead];
    if (!inputDataStatus || inputDataStatus.status !== 'ready') { return; }
    this.setVariablePending(block.dataWrite);
    const optionsList = block.options.map((opt, i) => `${i + 1}. ${opt}`).join('\n');
    const prompt = `${block.prompt}\n\nOptions:\n${optionsList}\n\nRespond with ONLY the option name ...`;
    asyncAIService.queueAITask({ prompt, dataRead: block.dataRead, dataWrite: block.dataWrite, outputType: 'text' }, this.convertToLegacyVariables(this.state.variables));
  }
}
```

The queued task is processed via a Convex action, and variable subscribers (including the engine and UI) are notified on updates.

```74:83:/Users/kihaahn/code/028_Stom/stom-demo/lib/asyncAIService.ts
public queueAITask(task: AITask, currentVariables: Record<string, any>): Promise<void> {
  this.updateVariableStatus(task.dataWrite, { value: null, status: 'pending', aiTask: task });
  this.queue.push(task);
  this.processQueue(currentVariables);
  return Promise.resolve();
}
```

```117:123:/Users/kihaahn/code/028_Stom/stom-demo/lib/asyncAIService.ts
const result = await this.processAIAction({ prompt: task.prompt, inputData: ..., variables: currentVariables, outputType: task.outputType });
```

The Convex action calls OpenRouter with a prompt, interpolated variables, and optional classification options. It returns either parsed JSON or plain text.

```20:28:/Users/kihaahn/code/028_Stom/stom-demo/convex/ai.ts
export const processText = action({
  args: { prompt: v.string(), inputData: v.string(), variables: v.optional(v.any()), outputType: v.optional(v.string()), options: v.optional(v.array(v.string())) },
  handler: async (ctx, args) => { /* OpenRouter call */ }
});
```

```48:55:/Users/kihaahn/code/028_Stom/stom-demo/convex/ai.ts
const { text } = await generateText({
  model: openrouter('google/gemini-2.5-flash-lite'),
  system: 'You are a helpful assistant ...',
  prompt: finalPrompt,
  temperature: 0.7,
});
```

### Variable Interpolation

Anywhere you can write text (prompts, pages, conditions), you can reference variables using `${var}`. Strings, arrays, and objects are supported.

```7:13:/Users/kihaahn/code/028_Stom/stom-demo/lib/variableInterpolation.ts
export function interpolateVariables(text: string | undefined | null, variables?: Record<string, ...>): string {
  if (!text || !variables) return text || '';
  return text.replace(/\$\{([^}]+)\}/g, (match, variableName) => { /* returns substituted string */ });
}
```

### Player Integration and UX

The `Player` component wires the engine to the UI. It initializes the engine, renders blocks, handles input/advance, and auto-saves to Convex.

```27:36:/Users/kihaahn/code/028_Stom/stom-demo/components/Player.tsx
export default function Player({ data }: PlayerProps) {
  const flowEngineRef = useRef<FlowEngine | null>(null);
  const [sessionData, setSessionData] = useState<SessionData>(data);
}
```

- Press `⌘+Enter` on input blocks to submit; engine sets the variable, advances instantly, and continues until the next visible block.
- Non-input blocks advance one at a time with `Enter`, stopping at each visible block.
- AI variable updates stream back via `asyncAIService.subscribeToVariable`, and UI reacts automatically.
- Resume support: previously rendered positions are replayed and page scroll is restored.

```659:723:/Users/kihaahn/code/028_Stom/stom-demo/components/Player.tsx
if (lastItem?.type === "text-input") { /* set variable, save, advance, then advance to next visible */ }
```

### Pages

`page` blocks create/update a side panel “page” store with interpolated `title` and `content`. Display is done by the UI.

```444:484:/Users/kihaahn/code/028_Stom/stom-demo/lib/flowEngine.ts
private async processPageBlock(block: Block): Promise<void> {
  if (block.type !== 'page') return;
  const content = block.content ? interpolateVariables(block.content, ...) : '';
  const title = block.title ? interpolateVariables(block.title, ...) : block.pageId;
  /* create or update page in this.state.pages */
}
```

### Best Practices

- Use `ai-process` to compute structured data before branches; wait on variables in conditions like `${summary} !== ''` or `${summary.status} === 'ready'` (by modeling a readiness boolean).
- Keep `exitCondition` deterministic; guard with `maxIterations`.
- Prefer invisible blocks for orchestration and visible blocks for UX steps.
- Store raw user input, keep AI outputs in separate keys (e.g., `notes_raw` → `notes_summary`).

### Troubleshooting

- Condition not matching: check variable interpolation and types. Log variables or render them in a `text` block.
- AI not updating: ensure `asyncAIService.init` is called with the Convex action and that `OPENROUTER_API_KEY` is set.
- Infinite advancement: input blocks are paused; ensure you call `advanceBlockIndex()` on submit (handled by `Player`).


