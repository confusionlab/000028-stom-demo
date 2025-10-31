- Structure
    - flow-map
        - Immutable
        - Blueprint
        - Instruction set on what blocks to execute and in what order
        - Condition, branching, recursion
        - Contains all hard-coded content data
    - flow-history
        - Record of all the blocks executed
        - Chronological order
        - Contains all the hard-coded + dynamic data
            - Dynamic data are user inputs and AI generated responses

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
        - Write data
        - Request AI
        - Create or edit “pages”
    - All blocks are defined by block-type
    - All blocks have unique block-id and block-instance-id
        - Each block in a flow-map has unique block-id.
        - These block-id is auto generated.
        - When the same block-id is created multiple times (due to recursion) they have different block-instance-id. The instance acts as counter starting from 0.
    - Schema
        - block-id
        - block-type
        - content?
        - data-id?
        - status: pending | processing | active | complete
            - Pending is waiting for data to be ready → three dots
            - processing is always for AI and is in the background → move on
            - active is for display or input
            - complete is when its moved on from active or AI processing finished.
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
    - All data are stored per block within the block.
    - Data have data-id.
        - data-id must be named by human and must be unique.
    - data-id can be queried and interpolated with ${data-id}
    - The engine will keep track of all the data-id.
        - It will keep a kv of data-id and its content.
    - Since block-id can have multiple instances, the value of each data-id will always be an array with each instance of data-id being appended.
    - By default if querying ${data-id} it will provide the full array.
        - This will be useful for instance when there’s a recursion that aims to dig deeper on one particular topic that user is exploring. It will give full context to llm.
    - ${data-id.last} will give the latest (or data-id.first).
        - This will be useful for instance when there’s a recursion and the prompt should directly follow up the last prompt.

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
                    1. Process the prompts in order of queue and write to the appropriate data-id in block-instance-id and mark its status to ready.
                        1. Whenever a data-id changes, the cache will update.
                    2. Remove from queue and do next one.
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
        5. If this is the last block of the node, check the node’s transition
            1. Jump → go to that node
            2. Conditional jump → go to that node based on condition
- Renderer
    - Purely deterministic
    - Reads the flow-history and render it.
    - First check the type:
        - Only display: display or input. If AI, don’t display.
    - based on block-instance-id status
        - processing → means ai, no rendering at all
        - pending → three dots
        - active → display
        - complete → display
    - Complete will be dimmed 40% opacity.
        - If the user scrolls up (and active/pending is bellow the center of the viewport) (intersection observer) then all opacity 100%
    - Active block is 100% opacity always.
    - When a new block is inserted, auto scroll down to center that block.
    - Animation
        - Animation like gsap text in and card stagger animation will happen per block component. render doesn’t take care of bespoke animation. It only adds the components in order and scroll to appropriate place.
    - BG there’s a display component called background. It is considered display but the component will have display as none. It will have attribute of bg color or bg image. When it is at above the center of the viewport (intersection observer) change the background to that.