"use client";

import React, { useMemo, useState } from "react";
import { SessionData, FlowNode, Block, Transition } from "@/types/schemas";
import { validateBlock, validateSessionData, formatValidationError, safeValidateSessionData } from "@/types/validation";

interface Props {
  sessionData: SessionData | null;
  selectedNodeId: string | null;
  onUpdateSessionData: (data: SessionData | null) => void;
  onCopyJSON: () => void;
  onSetStartNode: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
}

export default function FlowEditorSidebar(props: Props) {
  const {
    sessionData,
    selectedNodeId,
    onUpdateSessionData,
    onCopyJSON,
    onSetStartNode,
    onDeleteNode,
  } = props;

  const [localError, setLocalError] = useState<string | null>(null);
  const [variablesExpanded, setVariablesExpanded] = useState(true);
  const [draggedBlockIndex, setDraggedBlockIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [clipboardBlocks, setClipboardBlocks] = useState<{ blocks: Block[]; action: 'copy' | 'cut' } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; blockIndex: number } | null>(null);
  const [selectedBlockIndices, setSelectedBlockIndices] = useState<Set<number>>(new Set());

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

  // Clear block selection when node changes
  React.useEffect(() => {
    setSelectedBlockIndices(new Set());
  }, [selectedNodeId]);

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

  const autoResizeTextarea = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  // Auto-resize all textareas when blocks change
  React.useEffect(() => {
    if (!selectedNode) return;
    const timer = setTimeout(() => {
      const textareas = document.querySelectorAll('textarea[data-auto-resize="true"]');
      textareas.forEach((el) => autoResizeTextarea(el as HTMLTextAreaElement));
    }, 10);
    return () => clearTimeout(timer);
  }, [selectedNodeId, selectedNode?.blocks]);

  // Also auto-resize when sidebar width changes (during drag resize)
  React.useEffect(() => {
    const onSidebarResize = () => {
      const textareas = document.querySelectorAll('textarea[data-auto-resize="true"]');
      textareas.forEach((el) => autoResizeTextarea(el as HTMLTextAreaElement));
    };
    window.addEventListener('flow-editor:sidebar-resized', onSidebarResize as EventListener);
    return () => window.removeEventListener('flow-editor:sidebar-resized', onSidebarResize as EventListener);
  }, []);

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

  const reorderBlocks = (fromIndex: number, toIndex: number) => {
    if (!selectedNode || fromIndex === toIndex) return;
    const blocks = [...selectedNode.blocks];
    const [moved] = blocks.splice(fromIndex, 1);
    blocks.splice(toIndex, 0, moved);
    updateNode({ blocks });
  };

  const handleDragStart = (index: number) => {
    setDraggedBlockIndex(index);
    setDragOverIndex(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    setDragOverIndex(index);
  };

  const handleDrop = (e: React.DragEvent, dropIndex: number) => {
    e.preventDefault();
    e.stopPropagation();
    const targetIndex = dragOverIndex !== null ? dragOverIndex : dropIndex;
    if (draggedBlockIndex !== null && targetIndex !== null) {
      reorderBlocks(draggedBlockIndex, targetIndex);
    }
    setDraggedBlockIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDraggedBlockIndex(null);
    setDragOverIndex(null);
  };

  const handleBlockClick = (e: React.MouseEvent, blockIndex: number) => {
    if (e.shiftKey) {
      // Multi-select mode
      setSelectedBlockIndices((prev) => {
        const newSet = new Set(prev);
        if (newSet.has(blockIndex)) {
          newSet.delete(blockIndex);
        } else {
          newSet.add(blockIndex);
        }
        return newSet;
      });
    } else {
      // Single click - select only this block
      setSelectedBlockIndices(new Set([blockIndex]));
    }
  };

  const handleBlockContextMenu = (e: React.MouseEvent, blockIndex: number) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, blockIndex });
    // If right-clicked block isn't selected, select only it
    if (!selectedBlockIndices.has(blockIndex)) {
      setSelectedBlockIndices(new Set([blockIndex]));
    }
  };

  const copyBlocks = React.useCallback((blockIndices?: number[]) => {
    if (!selectedNode) return;
    const indicesToCopy = blockIndices || Array.from(selectedBlockIndices);
    if (indicesToCopy.length === 0) return;
    
    const blocks = indicesToCopy
      .sort((a, b) => a - b)
      .map(idx => ({ ...selectedNode.blocks[idx] }));
    
    setClipboardBlocks({ blocks, action: 'copy' });
    setContextMenu(null);
  }, [selectedNode, selectedBlockIndices]);

  const cutBlocks = React.useCallback((blockIndices?: number[]) => {
    if (!selectedNode) return;
    const indicesToCut = blockIndices || Array.from(selectedBlockIndices);
    if (indicesToCut.length === 0) return;
    
    const blocks = indicesToCut
      .sort((a, b) => a - b)
      .map(idx => ({ ...selectedNode.blocks[idx] }));
    
    setClipboardBlocks({ blocks, action: 'cut' });
    
    // Remove all blocks at once to avoid index shifting issues
    const sortedIndices = [...indicesToCut].sort((a, b) => a - b);
    const remainingBlocks = selectedNode.blocks.filter((_, idx) => !sortedIndices.includes(idx));
    updateNode({ blocks: remainingBlocks });
    
    setSelectedBlockIndices(new Set());
    setContextMenu(null);
  }, [selectedNode, selectedBlockIndices, updateNode]);

  const pasteBlocks = React.useCallback((targetBlockIndex: number) => {
    if (!selectedNode || !clipboardBlocks) return;
    const blocks = [...selectedNode.blocks];
    const insertIndex = targetBlockIndex + 1; // Insert after the target block
    
    // Insert all clipboard blocks
    clipboardBlocks.blocks.forEach((block, idx) => {
      blocks.splice(insertIndex + idx, 0, { ...block });
    });
    
    updateNode({ blocks });
    
    if (clipboardBlocks.action === 'cut') {
      setClipboardBlocks(null); // Clear clipboard after paste
      setSelectedBlockIndices(new Set());
    } else {
      // Select the newly pasted blocks
      const pastedIndices = clipboardBlocks.blocks.map((_, idx) => insertIndex + idx);
      setSelectedBlockIndices(new Set(pastedIndices));
    }
    
    setContextMenu(null);
  }, [selectedNode, clipboardBlocks, updateNode]);

  const closeContextMenu = () => {
    setContextMenu(null);
  };

  // Keyboard shortcuts for copy/cut/paste
  React.useEffect(() => {
    if (!selectedNode) return;
    
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing in an input/textarea
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return;
      }
      
      if ((e.metaKey || e.ctrlKey) && e.key === 'c' && selectedBlockIndices.size > 0) {
        e.preventDefault();
        copyBlocks();
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'x' && selectedBlockIndices.size > 0) {
        e.preventDefault();
        cutBlocks();
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'v' && clipboardBlocks) {
        e.preventDefault();
        // Paste after the last selected block, or at the end if none selected
        if (selectedBlockIndices.size > 0) {
          const maxIndex = Math.max(...Array.from(selectedBlockIndices));
          pasteBlocks(maxIndex);
        } else if (selectedNode.blocks.length > 0) {
          pasteBlocks(selectedNode.blocks.length - 1);
        }
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedNode, selectedBlockIndices, clipboardBlocks, copyBlocks, cutBlocks, pasteBlocks]);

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

  const renameVariable = (oldKey: string, newKey: string) => {
    if (!sessionData) return;
    const trimmed = newKey.trim();
    if (!trimmed || trimmed === oldKey) return;
    if (sessionData.variables.hasOwnProperty(trimmed)) {
      setLocalError(`Variable "${trimmed}" already exists.`);
      return;
    }

    // Update variables map
    const newVariables = { ...sessionData.variables } as Record<string, any>;
    newVariables[trimmed] = newVariables[oldKey];
    delete newVariables[oldKey];

    // Update references across all nodes/blocks
    const updatedNodes: SessionData["nodes"] = {} as any;
    Object.entries(sessionData.nodes).forEach(([nodeId, node]) => {
      const updatedBlocks = node.blocks.map((b) => {
        const copy: any = { ...b };
        const replaceField = (field: string) => {
          if (copy[field] === oldKey) copy[field] = trimmed;
        };
        replaceField('data');
        replaceField('dataWrite');
        replaceField('dataRead');
        // Best-effort: update variable placeholders in prompt/content strings
        const replaceInString = (s?: string) => (typeof s === 'string' ? s.replaceAll(`\${${oldKey}}`, `\${${trimmed}}`) : s);
        if (typeof copy.prompt === 'string') copy.prompt = replaceInString(copy.prompt);
        if (typeof copy.content === 'string') copy.content = replaceInString(copy.content);
        if (typeof copy.topText === 'string') copy.topText = replaceInString(copy.topText);
        if (typeof copy.bottomText === 'string') copy.bottomText = replaceInString(copy.bottomText);
        return copy as typeof b;
      });

      // Update transitions that may reference vars inside check strings
      const updatedNext: Transition = (() => {
        const t = node.next;
        if (t.type === 'conditional') {
          return {
            type: 'conditional',
            conditions: t.conditions.map(c => ({
              check: typeof c.check === 'string' ? c.check.replaceAll(`\${${oldKey}}`, `\${${trimmed}}`) : c.check,
              target: c.target,
            })),
            default: t.default,
          } as Transition;
        }
        return t;
      })();

      updatedNodes[nodeId] = { ...node, blocks: updatedBlocks, next: updatedNext } as any;
    });

    const updated: SessionData = {
      ...sessionData,
      variables: newVariables as any,
      nodes: updatedNodes,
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

  return (
    <div className="w-full h-full border-r bg-white overflow-y-auto p-4 space-y-4" onClick={closeContextMenu}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Editor</h2>
        <button
          onClick={onCopyJSON}
          className="px-3 py-1.5 bg-gray-900 text-white rounded hover:bg-black"
        >Copy as JSON</button>
      </div>
      <div className="border-t" />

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

          <div className="border-t" />

          <div className="space-y-2">
            <div 
              className="flex items-center justify-between cursor-pointer hover:bg-gray-50 px-2 py-1 rounded"
              onClick={() => setVariablesExpanded(!variablesExpanded)}
            >
              <div className="text-sm font-medium">Variables</div>
              <span className="text-xs text-gray-500">{variablesExpanded ? '▼' : '▶'}</span>
            </div>
            {variablesExpanded && (
              <div className="space-y-2">
                {Object.entries(sessionData.variables).map(([k, v]) => (
                  <div key={k} className="flex items-center gap-2">
                    <input
                      className="flex-1 border rounded px-2 py-1"
                      defaultValue={k}
                      onBlur={(e) => renameVariable(k, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          (e.target as HTMLInputElement).blur();
                        }
                      }}
                      placeholder="variable name"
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
            )}
          </div>

          <div className="border-t" />

          {selectedNode && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-medium">Node: {selectedNodeId}</div>
                <button onClick={() => onDeleteNode(selectedNodeId!)} className="px-2 py-1 text-sm bg-red-500 text-white rounded">Delete Node</button>
              </div>

              <div className="space-y-2">
                <div className="text-sm font-medium">Blocks</div>
                <div 
                  className="space-y-2"
                  onDragOver={(e) => handleDragOver(e, selectedNode.blocks.length)}
                  onDrop={(e) => handleDrop(e, selectedNode.blocks.length)}
                >
                  {selectedNode.blocks.map((b, i) => {
                    const blockColor = getBlockTypeColor(b.type);
                    const isDragging = draggedBlockIndex === i;
                    const showDropAbove = dragOverIndex === i;
                    return (
                      <div key={i}>
                        {showDropAbove && (
                          <div className="h-1 rounded bg-blue-500/60 border border-blue-600" />
                        )}
                        <div 
                          className={`border rounded p-2 space-y-2 ${blockColor.border} ${isDragging ? 'opacity-60' : ''}`}
                          onDragOver={(e) => {
                            if (draggedBlockIndex !== null) {
                              handleDragOver(e, i);
                            }
                          }}
                          onDrop={(e) => handleDrop(e, i)}
                        >
                          <div
                            className={`flex items-center justify-between px-2 py-1 rounded ${blockColor.bg} cursor-move select-none ${
                              isDragging ? 'ring-2 ring-blue-500' : ''
                            } ${
                              selectedBlockIndices.has(i) ? 'ring-2 ring-blue-400 bg-blue-100' : ''
                            }`}
                            draggable
                            onDragStart={(e) => {
                              handleDragStart(i);
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("text/plain", String(i));
                            }}
                            onDragEnd={handleDragEnd}
                            onContextMenu={(e) => handleBlockContextMenu(e, i)}
                            onClick={(e) => handleBlockClick(e, i)}
                          >
                            <span className={`text-xs uppercase font-medium ${blockColor.text}`}>{b.type}</span>
                            <button
                              onClick={(event) => {
                                event.stopPropagation();
                                removeBlock(i);
                              }}
                              onMouseDown={(event) => event.stopPropagation()}
                              className="text-xs text-red-600 hover:text-red-800"
                            >
                              Remove
                            </button>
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
                              <textarea 
                                data-auto-resize="true"
                                className="w-full border rounded px-2 py-1 overflow-hidden resize-none"
                                value={b.content || ''}
                                onChange={(e)=>{ updateBlock(i,{ content: e.target.value }); autoResizeTextarea(e.currentTarget); }}
                                onFocus={(e)=> autoResizeTextarea(e.currentTarget)}
                                placeholder="content"
                              />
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
                              <textarea 
                                data-auto-resize="true"
                                className="w-full border rounded px-2 py-1 overflow-hidden resize-none"
                                value={b.prompt}
                                onChange={(e)=>{ updateBlock(i,{ prompt: e.target.value }); autoResizeTextarea(e.currentTarget); }}
                                onFocus={(e)=> autoResizeTextarea(e.currentTarget)}
                                placeholder="prompt"
                              />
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
                              <textarea 
                                data-auto-resize="true"
                                className="w-full border rounded px-2 py-1 overflow-hidden resize-none"
                                value={b.prompt}
                                onChange={(e)=>{ updateBlock(i,{ prompt: e.target.value }); autoResizeTextarea(e.currentTarget); }}
                                onFocus={(e)=> autoResizeTextarea(e.currentTarget)}
                                placeholder="prompt"
                              />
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
                              <textarea 
                                data-auto-resize="true"
                                className="w-full border rounded px-2 py-1 overflow-hidden resize-none"
                                value={b.content || ''}
                                onChange={(e)=>{ updateBlock(i,{ content: e.target.value }); autoResizeTextarea(e.currentTarget); }}
                                onFocus={(e)=> autoResizeTextarea(e.currentTarget)}
                                placeholder="content"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {draggedBlockIndex !== null && dragOverIndex === selectedNode.blocks.length && (
                    <div className="h-1 rounded bg-blue-500/60 border border-blue-600" />
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    {(["heading","text","text-input","card-stack","select-card-stack","background","ai-process","ai-branch","page"] as Block["type"][]).map((t)=> (
                      <button key={t} onClick={()=>addBlock(t)} className="px-2 py-1 bg-gray-100 rounded text-xs text-left">
                        + {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="border-t" />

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

                  {selectedNode.next.type === 'conditional' && (() => {
                    const conditionalNext = selectedNode.next;
                    return (
                      <div className="space-y-2">
                        {conditionalNext.conditions.map((c, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <input className="flex-1 border rounded px-2 py-1" value={c.check} onChange={(e)=>{
                              const conds = conditionalNext.conditions.slice();
                              conds[idx] = { ...conds[idx], check: e.target.value };
                              setTransition({ type: 'conditional', conditions: conds, default: conditionalNext.default });
                            }} placeholder="condition (e.g. ${var} === 'x')"/>
                            <input className="flex-1 border rounded px-2 py-1" value={c.target} onChange={(e)=>{
                              const conds = conditionalNext.conditions.slice();
                              conds[idx] = { ...conds[idx], target: e.target.value };
                              setTransition({ type: 'conditional', conditions: conds, default: conditionalNext.default });
                            }} placeholder="target node id"/>
                            <button onClick={()=>{
                              const conds = conditionalNext.conditions.filter((_,i)=>i!==idx);
                              setTransition({ type: 'conditional', conditions: conds, default: conditionalNext.default });
                            }} className="text-xs text-red-600">Remove</button>
                          </div>
                        ))}
                        <button onClick={()=>setTransition({ type: 'conditional', conditions: [...conditionalNext.conditions, { check: "", target: "" }], default: conditionalNext.default })} className="px-2 py-1 bg-gray-100 rounded">+ Add condition</button>
                        <input className="w-full border rounded px-2 py-1" value={conditionalNext.default || ''} onChange={(e)=>setTransition({ type: 'conditional', conditions: conditionalNext.conditions, default: e.target.value || undefined })} placeholder="default target (optional)"/>
                      </div>
                    );
                  })()}

                  {selectedNode.next.type === 'loop' && (() => {
                    const loopNext = selectedNode.next;
                    return (
                      <div className="space-y-2">
                        <input className="w-full border rounded px-2 py-1" value={loopNext.target} onChange={(e)=>setTransition({ type: 'loop', target: e.target.value, maxIterations: loopNext.maxIterations, exitCondition: loopNext.exitCondition, onExit: loopNext.onExit })} placeholder="loop target node id"/>
                        <input className="w-full border rounded px-2 py-1" value={loopNext.maxIterations.toString()} onChange={(e)=>setTransition({ type: 'loop', target: loopNext.target, maxIterations: Number(e.target.value) || 1, exitCondition: loopNext.exitCondition, onExit: loopNext.onExit })} placeholder="max iterations"/>
                        <input className="w-full border rounded px-2 py-1" value={loopNext.exitCondition} onChange={(e)=>setTransition({ type: 'loop', target: loopNext.target, maxIterations: loopNext.maxIterations, exitCondition: e.target.value, onExit: loopNext.onExit })} placeholder="exit condition (e.g. ${var} === 'yes')"/>
                        <input className="w-full border rounded px-2 py-1" value={loopNext.onExit} onChange={(e)=>setTransition({ type: 'loop', target: loopNext.target, maxIterations: loopNext.maxIterations, exitCondition: loopNext.exitCondition, onExit: e.target.value })} placeholder="onExit node id"/>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Context Menu */}
      {contextMenu && (
        <div
          className="fixed bg-white border border-gray-300 rounded shadow-lg py-1 z-50"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          {selectedBlockIndices.size > 0 && (
            <>
              <button
                className="w-full px-3 py-1 text-left text-sm hover:bg-gray-100"
                onClick={() => copyBlocks()}
              >
                Copy ({selectedBlockIndices.size} block{selectedBlockIndices.size > 1 ? 's' : ''})
              </button>
              <button
                className="w-full px-3 py-1 text-left text-sm hover:bg-gray-100"
                onClick={() => cutBlocks()}
              >
                Cut ({selectedBlockIndices.size} block{selectedBlockIndices.size > 1 ? 's' : ''})
              </button>
            </>
          )}
          {selectedBlockIndices.size === 0 && (
            <>
              <button
                className="w-full px-3 py-1 text-left text-sm hover:bg-gray-100"
                onClick={() => copyBlocks([contextMenu.blockIndex])}
              >
                Copy
              </button>
              <button
                className="w-full px-3 py-1 text-left text-sm hover:bg-gray-100"
                onClick={() => cutBlocks([contextMenu.blockIndex])}
              >
                Cut
              </button>
            </>
          )}
          {clipboardBlocks && clipboardBlocks.blocks.length > 0 && (
            <button
              className="w-full px-3 py-1 text-left text-sm hover:bg-gray-100"
              onClick={() => pasteBlocks(contextMenu.blockIndex)}
            >
              Paste after ({clipboardBlocks.blocks.length} block{clipboardBlocks.blocks.length > 1 ? 's' : ''})
            </button>
          )}
        </div>
      )}
    </div>
  );
}
