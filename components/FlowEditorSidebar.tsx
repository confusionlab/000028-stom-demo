"use client";

import React, { useMemo, useState } from "react";
import { SessionData, FlowNode, Block, Transition } from "@/types/schemas";
import { validateBlock, validateSessionData, formatValidationError, safeValidateSessionData } from "@/types/validation";

interface Props {
  sessionData: SessionData | null;
  selectedNodeId: string | null;
  showVariablesPanel: boolean;
  onUpdateSessionData: (data: SessionData | null) => void;
  onLoadFile: (filename: string) => void;
  onCopyJSON: () => void;
  onSetStartNode: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
}

export default function FlowEditorSidebar(props: Props) {
  const {
    sessionData,
    selectedNodeId,
    showVariablesPanel,
    onUpdateSessionData,
    onLoadFile,
    onCopyJSON,
    onSetStartNode,
    onDeleteNode,
  } = props;

  const [localError, setLocalError] = useState<string | null>(null);

  // Color scheme for different block types (matching FlowEditorNode)
  const getBlockTypeColor = (blockType: Block["type"]) => {
    const colors: Record<Block["type"], { bg: string; text: string; border: string }> = {
      heading: { bg: "bg-purple-50", text: "text-purple-700", border: "border-purple-300" },
      text: { bg: "bg-blue-50", text: "text-blue-700", border: "border-blue-300" },
      "text-input": { bg: "bg-green-50", text: "text-green-700", border: "border-green-300" },
      "card-stack": { bg: "bg-yellow-50", text: "text-yellow-700", border: "border-yellow-300" },
      "select-card-stack": { bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-300" },
      background: { bg: "bg-gray-50", text: "text-gray-700", border: "border-gray-300" },
      "ai-process": { bg: "bg-pink-50", text: "text-pink-700", border: "border-pink-300" },
      "ai-branch": { bg: "bg-rose-50", text: "text-rose-700", border: "border-rose-300" },
      page: { bg: "bg-indigo-50", text: "text-indigo-700", border: "border-indigo-300" },
    };
    return colors[blockType] || { bg: "bg-gray-50", text: "text-gray-700", border: "border-gray-300" };
  };

  const selectedNode: FlowNode | null = useMemo(() => {
    if (!sessionData || !selectedNodeId) return null;
    return sessionData.nodes[selectedNodeId] || null;
  }, [sessionData, selectedNodeId]);

  const updateNode = (updates: Partial<FlowNode>) => {
    if (!sessionData || !selectedNodeId) return;
    const updated: SessionData = {
      ...sessionData,
      nodes: {
        ...sessionData.nodes,
        [selectedNodeId]: {
          ...sessionData.nodes[selectedNodeId],
          ...updates,
        },
      },
      metadata: {
        ...sessionData.metadata,
        updated: Date.now(),
      },
    };

    // validate before applying
    const result = safeValidateSessionData(updated);
    if (result.success) {
      onUpdateSessionData(result.data);
      setLocalError(null);
    } else {
      setLocalError(formatValidationError(result.error));
    }
  };

  const addBlock = (type: Block["type"]) => {
    if (!selectedNode) return;
    const defaults: any = {
      "heading": { type: "heading", topText: "Top", mainText: "Heading" },
      "text": { type: "text", content: "Text" },
      "text-input": { type: "text-input", prompt: "Prompt", inputType: "paragraph", data: "var" },
      "card-stack": { type: "card-stack", data: "cards" },
      "select-card-stack": { type: "select-card-stack", data: "cards", selectType: "single-select" },
      "background": { type: "background", color: "#ffffff" },
      "ai-process": { type: "ai-process", prompt: "", dataRead: "var", dataWrite: "output", outputType: "text" },
      "ai-branch": { type: "ai-branch", prompt: "", dataRead: "var", dataWrite: "classification", options: ["a","b"] },
      "page": { type: "page", pageId: "page1", action: "create", title: "Title", content: "Content" },
    };
    const block = defaults[type];
    const valid = validateBlock(block);
    updateNode({ blocks: [...selectedNode.blocks, valid] });
  };

  const updateBlock = (index: number, patch: Partial<Block>) => {
    if (!selectedNode) return;
    const blocks = selectedNode.blocks.slice();
    const updated = { ...blocks[index], ...patch } as Block;
    // Validate per block
    try {
      const valid = validateBlock(updated);
      blocks[index] = valid;
      updateNode({ blocks });
    } catch (e: any) {
      setLocalError(e?.message || "Invalid block");
    }
  };

  const removeBlock = (index: number) => {
    if (!selectedNode) return;
    const blocks = selectedNode.blocks.filter((_, i) => i !== index);
    updateNode({ blocks });
  };

  const setTransition = (transition: Transition) => {
    updateNode({ next: transition });
  };

  const updateVariable = (key: string, value: any) => {
    if (!sessionData) return;
    const updated: SessionData = {
      ...sessionData,
      variables: { ...sessionData.variables, [key]: value },
      metadata: { ...sessionData.metadata, updated: Date.now() },
    };
    const result = safeValidateSessionData(updated);
    if (result.success) {
      onUpdateSessionData(result.data);
      setLocalError(null);
    } else {
      setLocalError(formatValidationError(result.error));
    }
  };

  const deleteVariable = (key: string) => {
    if (!sessionData) return;
    const vars = { ...sessionData.variables };
    delete vars[key];
    onUpdateSessionData({ ...sessionData, variables: vars, metadata: { ...sessionData.metadata, updated: Date.now() } });
  };

  const addVariable = () => {
    if (!sessionData) return;
    const baseName = "var";
    let i = 1;
    let name = `${baseName}_${i}`;
    while (sessionData.variables.hasOwnProperty(name)) {
      i++;
      name = `${baseName}_${i}`;
    }
    updateVariable(name, "");
  };

  return (
    <div className="w-96 border-r bg-white h-screen overflow-y-auto p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Editor</h2>
        <button
          onClick={onCopyJSON}
          className="px-3 py-1.5 bg-gray-900 text-white rounded hover:bg-black"
        >Copy as JSON</button>
      </div>

      <div className="space-y-2">
        <div className="text-sm font-medium">Load session</div>
        <div className="grid grid-cols-3 gap-2">
          <button onClick={() => onLoadFile("demo-features.json")} className="px-2 py-1 bg-blue-500 text-white rounded">demo</button>
          <button onClick={() => onLoadFile("fear.json")} className="px-2 py-1 bg-blue-500 text-white rounded">fear</button>
          <button onClick={() => onLoadFile("frustration.json")} className="px-2 py-1 bg-blue-500 text-white rounded">frustration</button>
        </div>
      </div>

      {localError && (
        <div className="text-xs text-red-600 whitespace-pre-wrap border border-red-200 bg-red-50 p-2 rounded">
          {localError}
        </div>
      )}

      {sessionData && (
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="text-sm font-medium">Start Node</div>
            <select
              value={sessionData.startNode}
              onChange={(e) => onSetStartNode(e.target.value)}
              className="w-full border rounded px-2 py-1"
            >
              {Object.keys(sessionData.nodes).map((id) => (
                <option key={id} value={id}>{id}</option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <div className="text-sm font-medium">Variables</div>
            <div className="space-y-2">
              {Object.entries(sessionData.variables).map(([k, v]) => (
                <div key={k} className="flex items-center gap-2">
                  <input
                    className="flex-1 border rounded px-2 py-1"
                    value={k}
                    readOnly
                  />
                  <input
                    className="flex-1 border rounded px-2 py-1"
                    value={typeof v === 'string' ? v : JSON.stringify(v)}
                    onChange={(e) => {
                      let newVal: any = e.target.value;
                      try {
                        // try JSON parse for arrays/objects
                        if (e.target.value.startsWith('{') || e.target.value.startsWith('[')) {
                          newVal = JSON.parse(e.target.value);
                        }
                      } catch {}
                      updateVariable(k, newVal);
                    }}
                  />
                  <button onClick={() => deleteVariable(k)} className="px-2 py-1 text-sm bg-red-100 text-red-600 rounded">Delete</button>
                </div>
              ))}
              <button onClick={addVariable} className="px-2 py-1 bg-gray-100 rounded">+ Add variable</button>
            </div>
          </div>

          {selectedNode && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-medium">Node: {selectedNodeId}</div>
                <button onClick={() => onDeleteNode(selectedNodeId!)} className="px-2 py-1 text-sm bg-red-500 text-white rounded">Delete Node</button>
              </div>

              <div className="space-y-2">
                <div className="text-sm font-medium">Blocks</div>
                <div className="space-y-2">
                  {selectedNode.blocks.map((b, i) => {
                    const blockColor = getBlockTypeColor(b.type);
                    return (
                      <div key={i} className={`border rounded p-2 space-y-2 ${blockColor.border}`}>
                        <div className={`flex items-center justify-between px-2 py-1 rounded ${blockColor.bg}`}>
                          <span className={`text-xs uppercase font-medium ${blockColor.text}`}>{b.type}</span>
                          <button onClick={() => removeBlock(i)} className="text-xs text-red-600 hover:text-red-800">Remove</button>
                        </div>

                      {/* Simple editors per type */}
                      {b.type === 'heading' && (
                        <div className="space-y-2">
                          <input className="w-full border rounded px-2 py-1" value={b.topText} onChange={(e)=>updateBlock(i,{ topText: e.target.value })} placeholder="topText"/>
                          <input className="w-full border rounded px-2 py-1" value={b.mainText} onChange={(e)=>updateBlock(i,{ mainText: e.target.value })} placeholder="mainText"/>
                          <select className="w-full border rounded px-2 py-1" value={b.textColor || ''} onChange={(e)=>updateBlock(i,{ textColor: e.target.value as any })}>
                            <option value="">auto</option>
                            <option value="white">white</option>
                            <option value="black">black</option>
                          </select>
                        </div>
                      )}

                      {b.type === 'text' && (
                        <div className="space-y-2">
                          <textarea className="w-full border rounded px-2 py-1" value={b.content || ''} onChange={(e)=>updateBlock(i,{ content: e.target.value })} placeholder="content"/>
                          <input className="w-full border rounded px-2 py-1" value={b.data || ''} onChange={(e)=>updateBlock(i,{ data: e.target.value })} placeholder="data (variable)"/>
                          <select className="w-full border rounded px-2 py-1" value={b.textColor || ''} onChange={(e)=>updateBlock(i,{ textColor: e.target.value as any })}>
                            <option value="">auto</option>
                            <option value="white">white</option>
                            <option value="black">black</option>
                          </select>
                        </div>
                      )}

                      {b.type === 'text-input' && (
                        <div className="space-y-2">
                          <input className="w-full border rounded px-2 py-1" value={b.prompt} onChange={(e)=>updateBlock(i,{ prompt: e.target.value })} placeholder="prompt"/>
                          <select className="w-full border rounded px-2 py-1" value={b.inputType} onChange={(e)=>updateBlock(i,{ inputType: e.target.value as any })}>
                            <option value="paragraph">paragraph</option>
                            <option value="bullet-points">bullet-points</option>
                          </select>
                          <input className="w-full border rounded px-2 py-1" value={b.data} onChange={(e)=>updateBlock(i,{ data: e.target.value })} placeholder="data (variable)"/>
                          <select className="w-full border rounded px-2 py-1" value={b.dataFormat || ''} onChange={(e)=>updateBlock(i,{ dataFormat: (e.target.value || undefined) as any })}>
                            <option value="">auto</option>
                            <option value="text">text</option>
                            <option value="array">array</option>
                            <option value="kv">kv</option>
                          </select>
                          <select className="w-full border rounded px-2 py-1" value={b.textColor || ''} onChange={(e)=>updateBlock(i,{ textColor: e.target.value as any })}>
                            <option value="">auto</option>
                            <option value="white">white</option>
                            <option value="black">black</option>
                          </select>
                        </div>
                      )}

                      {b.type === 'card-stack' && (
                        <div className="space-y-2">
                          <input className="w-full border rounded px-2 py-1" value={b.data} onChange={(e)=>updateBlock(i,{ data: e.target.value })} placeholder="data (variable)"/>
                          <input className="w-full border rounded px-2 py-1" value={b.topText || ''} onChange={(e)=>updateBlock(i,{ topText: e.target.value })} placeholder="topText"/>
                          <input className="w-full border rounded px-2 py-1" value={b.bottomText || ''} onChange={(e)=>updateBlock(i,{ bottomText: e.target.value })} placeholder="bottomText"/>
                          <select className="w-full border rounded px-2 py-1" value={b.textColor || ''} onChange={(e)=>updateBlock(i,{ textColor: e.target.value as any })}>
                            <option value="">auto</option>
                            <option value="white">white</option>
                            <option value="black">black</option>
                          </select>
                        </div>
                      )}

                      {b.type === 'select-card-stack' && (
                        <div className="space-y-2">
                          <input className="w-full border rounded px-2 py-1" value={b.prompt || ''} onChange={(e)=>updateBlock(i,{ prompt: e.target.value })} placeholder="prompt"/>
                          <input className="w-full border rounded px-2 py-1" value={b.data} onChange={(e)=>updateBlock(i,{ data: e.target.value })} placeholder="data (variable)"/>
                          <input className="w-full border rounded px-2 py-1" value={b.dataWrite || ''} onChange={(e)=>updateBlock(i,{ dataWrite: e.target.value })} placeholder="dataWrite (variable)"/>
                          <input className="w-full border rounded px-2 py-1" value={b.topText || ''} onChange={(e)=>updateBlock(i,{ topText: e.target.value })} placeholder="topText"/>
                          <input className="w-full border rounded px-2 py-1" value={b.bottomText || ''} onChange={(e)=>updateBlock(i,{ bottomText: e.target.value })} placeholder="bottomText"/>
                          <select className="w-full border rounded px-2 py-1" value={b.selectType || ''} onChange={(e)=>updateBlock(i,{ selectType: (e.target.value || undefined) as any })}>
                            <option value="">auto</option>
                            <option value="single-select">single-select</option>
                            <option value="multi-select">multi-select</option>
                          </select>
                          <input className="w-full border rounded px-2 py-1" value={b.limit?.toString() || ''} onChange={(e)=>updateBlock(i,{ limit: e.target.value ? Number(e.target.value) : undefined as any })} placeholder="limit (number)"/>
                          <select className="w-full border rounded px-2 py-1" value={b.textColor || ''} onChange={(e)=>updateBlock(i,{ textColor: e.target.value as any })}>
                            <option value="">auto</option>
                            <option value="white">white</option>
                            <option value="black">black</option>
                          </select>
                        </div>
                      )}

                      {b.type === 'background' && (
                        <div className="space-y-2">
                          <input className="w-full border rounded px-2 py-1" value={b.color || ''} onChange={(e)=>updateBlock(i,{ color: e.target.value })} placeholder="color"/>
                          <input className="w-full border rounded px-2 py-1" value={b.image || ''} onChange={(e)=>updateBlock(i,{ image: e.target.value })} placeholder="image path"/>
                        </div>
                      )}

                      {b.type === 'ai-process' && (
                        <div className="space-y-2">
                          <textarea className="w-full border rounded px-2 py-1" value={b.prompt} onChange={(e)=>updateBlock(i,{ prompt: e.target.value })} placeholder="prompt"/>
                          <input className="w-full border rounded px-2 py-1" value={b.dataRead} onChange={(e)=>updateBlock(i,{ dataRead: e.target.value })} placeholder="dataRead"/>
                          <input className="w-full border rounded px-2 py-1" value={b.dataWrite} onChange={(e)=>updateBlock(i,{ dataWrite: e.target.value })} placeholder="dataWrite"/>
                          <select className="w-full border rounded px-2 py-1" value={b.outputType} onChange={(e)=>updateBlock(i,{ outputType: e.target.value as any })}>
                            <option value="text">text</option>
                            <option value="json">json</option>
                          </select>
                        </div>
                      )}

                      {b.type === 'ai-branch' && (
                        <div className="space-y-2">
                          <textarea className="w-full border rounded px-2 py-1" value={b.prompt} onChange={(e)=>updateBlock(i,{ prompt: e.target.value })} placeholder="prompt"/>
                          <input className="w-full border rounded px-2 py-1" value={b.dataRead} onChange={(e)=>updateBlock(i,{ dataRead: e.target.value })} placeholder="dataRead"/>
                          <input className="w-full border rounded px-2 py-1" value={b.dataWrite} onChange={(e)=>updateBlock(i,{ dataWrite: e.target.value })} placeholder="dataWrite"/>
                          <input className="w-full border rounded px-2 py-1" value={(b.options || []).join(", ")} onChange={(e)=>updateBlock(i,{ options: e.target.value.split(/\s*,\s*/) as any })} placeholder="options (comma separated)"/>
                        </div>
                      )}

                      {b.type === 'page' && (
                        <div className="space-y-2">
                          <input className="w-full border rounded px-2 py-1" value={b.pageId} onChange={(e)=>updateBlock(i,{ pageId: e.target.value })} placeholder="pageId"/>
                          <select className="w-full border rounded px-2 py-1" value={b.action} onChange={(e)=>updateBlock(i,{ action: e.target.value as any })}>
                            <option value="create">create</option>
                            <option value="update">update</option>
                            <option value="display">display</option>
                          </select>
                          <input className="w-full border rounded px-2 py-1" value={b.title || ''} onChange={(e)=>updateBlock(i,{ title: e.target.value })} placeholder="title"/>
                          <textarea className="w-full border rounded px-2 py-1" value={b.content || ''} onChange={(e)=>updateBlock(i,{ content: e.target.value })} placeholder="content"/>
                        </div>
                      )}
                      </div>
                    );
                  })}
                  <div className="grid grid-cols-2 gap-2">
                    {(["heading","text","text-input","card-stack","select-card-stack","background","ai-process","ai-branch","page"] as Block["type"][]).map((t)=> (
                      <button key={t} onClick={()=>addBlock(t)} className="px-2 py-1 bg-gray-100 rounded text-xs text-left">
                        + {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-sm font-medium">Transition</div>
                <div className="space-y-2">
                  <select
                    className="w-full border rounded px-2 py-1"
                    value={selectedNode.next.type}
                    onChange={(e) => {
                      const type = e.target.value as Transition["type"];
                      if (type === 'jump') setTransition({ type: 'jump', target: '' });
                      if (type === 'conditional') setTransition({ type: 'conditional', conditions: [], default: undefined });
                      if (type === 'loop') setTransition({ type: 'loop', target: '', maxIterations: 3, exitCondition: "", onExit: '' });
                      if (type === 'return') setTransition({ type: 'return' });
                      if (type === 'end') setTransition({ type: 'end' });
                    }}
                  >
                    <option value="jump">jump</option>
                    <option value="conditional">conditional</option>
                    <option value="loop">loop</option>
                    <option value="return">return</option>
                    <option value="end">end</option>
                  </select>

                  {selectedNode.next.type === 'jump' && (
                    <input
                      className="w-full border rounded px-2 py-1"
                      value={selectedNode.next.target}
                      onChange={(e)=>setTransition({ type: 'jump', target: e.target.value })}
                      placeholder="target node id"
                    />
                  )}

                  {selectedNode.next.type === 'conditional' && (
                    <div className="space-y-2">
                      {selectedNode.next.conditions.map((c, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input className="flex-1 border rounded px-2 py-1" value={c.check} onChange={(e)=>{
                            const conds = selectedNode.next.conditions.slice();
                            conds[idx] = { ...conds[idx], check: e.target.value };
                            setTransition({ type: 'conditional', conditions: conds, default: selectedNode.next.default });
                          }} placeholder="condition (e.g. ${var} === 'x')"/>
                          <input className="flex-1 border rounded px-2 py-1" value={c.target} onChange={(e)=>{
                            const conds = selectedNode.next.conditions.slice();
                            conds[idx] = { ...conds[idx], target: e.target.value };
                            setTransition({ type: 'conditional', conditions: conds, default: selectedNode.next.default });
                          }} placeholder="target node id"/>
                          <button onClick={()=>{
                            const conds = selectedNode.next.conditions.filter((_,i)=>i!==idx);
                            setTransition({ type: 'conditional', conditions: conds, default: selectedNode.next.default });
                          }} className="text-xs text-red-600">Remove</button>
                        </div>
                      ))}
                      <button onClick={()=>setTransition({ type: 'conditional', conditions: [...selectedNode.next.conditions, { check: "", target: "" }], default: selectedNode.next.default })} className="px-2 py-1 bg-gray-100 rounded">+ Add condition</button>
                      <input className="w-full border rounded px-2 py-1" value={selectedNode.next.default || ''} onChange={(e)=>setTransition({ type: 'conditional', conditions: selectedNode.next.conditions, default: e.target.value || undefined })} placeholder="default target (optional)"/>
                    </div>
                  )}

                  {selectedNode.next.type === 'loop' && (
                    <div className="space-y-2">
                      <input className="w-full border rounded px-2 py-1" value={selectedNode.next.target} onChange={(e)=>setTransition({ ...selectedNode.next, target: e.target.value })} placeholder="loop target node id"/>
                      <input className="w-full border rounded px-2 py-1" value={selectedNode.next.maxIterations.toString()} onChange={(e)=>setTransition({ ...selectedNode.next, maxIterations: Number(e.target.value) || 1 })} placeholder="max iterations"/>
                      <input className="w-full border rounded px-2 py-1" value={selectedNode.next.exitCondition} onChange={(e)=>setTransition({ ...selectedNode.next, exitCondition: e.target.value })} placeholder="exit condition (e.g. ${var} === 'yes')"/>
                      <input className="w-full border rounded px-2 py-1" value={selectedNode.next.onExit} onChange={(e)=>setTransition({ ...selectedNode.next, onExit: e.target.value })} placeholder="onExit node id"/>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
