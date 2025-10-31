- Structure
    - flow-map
        - Immutable blueprint
        - Instruction set on what blocks to execute and in what order
        - Condition, branching, recursion
        - Contains all hard-coded content data
        - Template vs Session:
            - Template: flow-map can be edited/updated
            - Session: Created from template, flow-map is an immutable snapshot at creation time
            - Session's flow-map never changes even if source template is updated
    - flow-history
        - Record of all the blocks executed
        - Chronological order
        - Contains all the hard-coded + dynamic data
            - Dynamic data are user inputs and AI generated responses
        - Source of truth for full restoration (no separate displaySnapshot needed)
        - Structure: flow-history → block-instance-id → data-id

- Block
    - Blocks always go linearly/sequentially
        - Block doesn’t have branching or loop. Only nodes have.
        - All blocks are grouped in nodes.
    - Block can be visible or invisible (To be displayed by renderer or not)
    - Block can require input or not.
    - Block can execute commands
        - Ask for user input
            - text input
            - selection
            - etc
        - Write data (via data-id field in schema, only for AI and input block-types)
        - Request AI
        - Create or edit "pages" (page block-type)
    - All blocks are defined by block-type
    - All blocks have unique block-id and block-instance-id
        - Each block in a flow-map has unique block-id.
        - These block-id is auto generated.
        - When the same block-id is created multiple times (due to recursion) they have different block-instance-id. The instance acts as counter starting from 0.
    - Schema
        - block-id
        - block-type
        - content?
        - data-id? (optional, only for AI and input block-types - where data is written)
        - status: pending | processing | active | complete | error
            - Pending is waiting for data to be ready → three dots
            - processing is always for AI and is in the background → move on
            - active is for both display and input (not separate "in_progress")
            - complete is when its moved on from active or AI processing finished
            - error is when block execution fails
    - block-type schema
        - flow-type: AI | display | input
            - AI — fire AI request and move onto next block instantly by the engine
            - Display — show the block and move onto next by pressing enter
            - Input — wait for the user’s input
                - Some input progress next by pressing command+enter (text) or some by clicking (selecting card)
        - content-schema: string | [string,] | {object}
        - component?: // (which react component to display) only for display and input
        - AI?: how to process the content passed along
- Node
    - Node contains blocks.
    - Nodes are the fork in the branching pathway.
    - It decides with conditionals on which node to go next to.
    - There is no explicit loop. Recursion works by conditionally chaining to recurring nodes. Condition works as exit. There is no “max number of iteration” feature separately (it can technically be done by checking the number of instances of same data-id and if it goes over specific number, that acts as conditions, but this is unnecessary)

- Data
    - All data are stored per block-instance within flow-history
    - Source of truth hierarchy: flow-history → block-instance-id → data-id
    - Data have data-id (no separate "data-name" or "data-instance-id")
        - data-id must be named by human and must be unique within the whole session
        - Since block-instance-id is unique, different instances of data-id are unique (as children of unique block-instance-id)
    - Reading data: Only through interpolation ${data-id} in prompts/content
        - No separate dataRead field - only interpolation syntax
    - Writing data: Via data-id field in block schema (optional, only for AI and input block-types)
        - No separate dataWrite field
    - Data cache (reactive KV store maintained by engine):
        - Engine maintains cache of all data-id values
        - Each data-id value is an array (since block-id can have multiple instances)
        - Array ordering is strictly chronological by historySeq (deterministic)
        - By default ${data-id} provides full array
        - ${data-id[0]} provides first value (or data-id[data-id.length-1] for last)
        - Cache updates reactively whenever data-id changes in flow-history
    - When restoring: Same cache is built from flow-history
    - Data-id design clarifications
        - Authors choose a single, globally unique semantic name per concept (e.g., "feeling") for the entire session
        - Recursion or repeated blocks may produce multiple values under the same data-id across many block-instance-ids; the cache aggregates all of them under that one id (array)
        - Access patterns:
            - ${feeling} → full array
            - ${feeling[0]} / ${feeling[feeling.length-1]} → first / latest
        - There is no separate data-instance-id; the array index acts as the implicit instance identifier
        - Guardrails: the editor should warn on accidental reuse of a data-id across unrelated concepts (naming conventions + linting)

- FlowEngine
    - Engine is the orchestrator and traffic control of what block to execute and write that executed block into flow-history.
    - Engine first looks at the starting node, then execute the first block.
    - Engine execution order:
        1. Check the flow-type:
            1. If AI
                1. Create the block-instance-id and add to flow-history as “processing” (the block-instance-id will have a data so it will add to the data-cache. The data will have status of pending.)
                2. Queue the AI request. (provide the prompt and the block-instance-id with the data-id so it knows where to write the response)
                3. Move onto next block
                4. In the background, the AIQueue will…
                    1. Process prompts in FIFO order (first in, first out)
                    2. No priority system - strictly sequential
                    3. No concurrency - one AI request at a time
                    4. Process prompts in order and write to the appropriate data-id in block-instance-id and mark its status to ready
                    5. Whenever a data-id changes, the cache will update reactively
                    6. Remove from queue and process next one
                    7. If user closes during AI processing: AI request may complete in background, but session state is saved on block creation
            2. If display or input move to step 2.
        2. Check what data is required to read. If the data status is pending:
            1. Create the block-instance-id and add to flow-history as “pending” (if the block has a data-id, then it creates a data-id in the block-instance-id and creates a kv record of all the data-ids. All data-id starts pending.)
            2. Wait until data its trying to read is ready and not pending. (display or input always wait for pending data. It’s blocking. While blocked, show three dots.)
            3. Once data is ready, change the block-instance-id status to active.
        3. If already ready, just create the block-instance-id straight to active.
        4. Check the flow-type
            1. If flow-type is display, wait for enter key press. 
            2. If flow-type is input, wait for the data-id[index].status to turn ready. 
                1. Engine itself doesn’t manage inputs. It only calls the input component (which can be input-text-simple, input-select-cards, etc.) and pass on content and the data-id[index] to write on. Once the component writes it and mark it ready, then engine takes on from there.
        5. If this is the last block of the node, check the node's transition
            1. Jump → go to that node
            2. Conditional jump → go to that node based on condition
    - Error handling:
        - If block execution fails: mark status as "error" in flow-history
        - Error information stored in block-instance-id in flow-history
        - Engine can retry or skip based on block-type and error type
        - User-facing error messages displayed via renderer based on error status
- Renderer
    - Purely deterministic
    - Reads the flow-history and render it.
    - First check the type:
        - Only display: display or input. If AI, don’t display.
    - based on block-instance-id status
        - processing → means ai, no rendering at all
        - pending → three dots (waiting for data to be ready)
        - active → display (for both display and input block-types)
        - complete → display (dimmed 40% opacity)
        - error → display error message
    - Complete blocks will be dimmed 40% opacity.
        - If the user scrolls up (and active/pending is bellow the center of the viewport) (intersection observer) then all opacity 100%
    - Active block is 100% opacity always.
    - When a new block is inserted, auto scroll down to center that block.
    - Animation
        - Animation like gsap text in and card stagger animation will happen per block component. render doesn’t take care of bespoke animation. It only adds the components in order and scroll to appropriate place.
    - BG there's a display component called background. It is considered display but the component will have display as none. It will have attribute of bg color or bg image. When it is at above the center of the viewport (intersection observer) change the background to that.
- Pages
    - Pages are separate documents/content areas that can be created, updated, or displayed by blocks
    - Page block-type can:
        - Create new page with title and content
        - Update existing page (edit title/content)
        - Display page in sidebar or main area
    - Pages stored separately from flow-history (managed by engine state)
    - Pages can reference data via ${data-id} interpolation in their content
    - Pages can be edited by AI if aiEditable flag is set