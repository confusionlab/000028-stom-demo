"use client";

import React, { useMemo, useState, useRef, useCallback } from "react";
import { SessionData, SessionDocument, FlowNode, Block, Transition } from "@/types/schemas";
import { validateBlock, validateSessionData, formatValidationError, safeValidateSessionData } from "@/types/validation";
import { generateBlockKey } from '@/lib/idGenerator';
import VariablesModal from "./VariablesModal";

interface Props {
  sessionData: SessionDocument | null;
  selectedNodeId: string | null;
  onUpdateSessionData: (data: SessionDocument | null) => void;
  onCopyJSON: () => void;
  onSetStartNode: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onZoomToBlock?: (nodeId: string, blockIndex: number) => void;
}

export default function FlowEditorSidebar(props: Props) {
  const {
    sessionData,
    selectedNodeId,
    onUpdateSessionData,
    onCopyJSON,
    onSetStartNode,
    onDeleteNode,
    onZoomToBlock,
  } = props;

  const [localError, setLocalError] = useState<string | null>(null);
  const [isVariablesModalOpen, setIsVariablesModalOpen] = useState(false);
  const [draggedBlockIndex, setDraggedBlockIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  
  // Debounce timer for validation
  const validationTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pendingUpdateRef = useRef<{ sessionData: SessionDocument } | null>(null);
  const [clipboardBlocks, setClipboardBlocks] = useState<{ blocks: Block[]; action: 'copy' | 'cut' } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; blockIndex: number } | null>(null);
  const [selectedBlockIndices, setSelectedBlockIndices] = useState<Set<number>>(new Set());

  // Extract all variables with their write and read blocks (V2 format only)
  // Only compute when modal is open or when sessionData changes significantly
  const blockVariables = useMemo(() => {
    if (!sessionData || !isVariablesModalOpen) return [];
    
    // V2 format: extract from flowMap.nodes
    const varsMap = new Map<string, {
      name: string;
      writeBlock: { nodeId: string; blockIndex: number; blockType: string; blockDisplayName?: string } | null;
      readBlocks: Array<{ nodeId: string; blockIndex: number; blockType: string; blockDisplayName?: string }>;
    }>();
    
    // V2 format: extract from flowMap.nodes
    let nodesToScan: Record<string, any> = {};
    if ('flowMap' in sessionData && sessionData.flowMap?.nodes) {
      nodesToScan = sessionData.flowMap.nodes;
    } else {
      return []; // Invalid format
    }
    
    // Cache regex for performance
    const varRegex = /\$\{([^}]+)\}/g;
    
    Object.entries(nodesToScan).forEach(([nodeId, node]) => {
      const blocks = node.blocks || [];
      blocks.forEach((block: any, blockIndex: number) => {
        // Blocks that write variables
        if (block.type === 'text-input' && block.dataWrite) {
          if (!varsMap.has(block.dataWrite)) {
            varsMap.set(block.dataWrite, {
              name: block.dataWrite,
              writeBlock: { nodeId, blockIndex, blockType: block.type, blockDisplayName: block.displayName },
              readBlocks: [],
            });
          } else {
            varsMap.get(block.dataWrite)!.writeBlock = { nodeId, blockIndex, blockType: block.type, blockDisplayName: block.displayName };
          }
        }
        
        if (block.type === 'select-card-stack' && block.dataWrite) {
          if (!varsMap.has(block.dataWrite)) {
            varsMap.set(block.dataWrite, {
              name: block.dataWrite,
              writeBlock: { nodeId, blockIndex, blockType: block.type, blockDisplayName: block.displayName },
              readBlocks: [],
            });
          } else {
            varsMap.get(block.dataWrite)!.writeBlock = { nodeId, blockIndex, blockType: block.type, blockDisplayName: block.displayName };
          }
        }
        
        if ((block.type === 'ai-process' || block.type === 'ai-branch') && block.dataWrite) {
          if (!varsMap.has(block.dataWrite)) {
            varsMap.set(block.dataWrite, {
              name: block.dataWrite,
              writeBlock: { nodeId, blockIndex, blockType: block.type, blockDisplayName: block.displayName },
              readBlocks: [],
            });
          } else {
            varsMap.get(block.dataWrite)!.writeBlock = { nodeId, blockIndex, blockType: block.type, blockDisplayName: block.displayName };
          }
        }
        
        // Blocks that read variables
        // Text blocks with dataRead field read (display) variables
        if (block.type === 'text' && block.dataRead) {
          if (!varsMap.has(block.dataRead)) {
            varsMap.set(block.dataRead, {
              name: block.dataRead,
              writeBlock: null,
              readBlocks: [{ nodeId, blockIndex, blockType: block.type, blockDisplayName: block.displayName }],
            });
          } else {
            const existing = varsMap.get(block.dataRead)!;
            if (!existing.readBlocks.some(r => r.nodeId === nodeId && r.blockIndex === blockIndex)) {
              existing.readBlocks.push({ nodeId, blockIndex, blockType: block.type, blockDisplayName: block.displayName });
            }
          }
        }
        
        if (block.type === 'card-stack' && block.dataRead) {
          if (!varsMap.has(block.dataRead)) {
            varsMap.set(block.dataRead, {
              name: block.dataRead,
              writeBlock: null,
              readBlocks: [{ nodeId, blockIndex, blockType: block.type, blockDisplayName: block.displayName }],
            });
          } else {
            const existing = varsMap.get(block.dataRead)!;
            if (!existing.readBlocks.some(r => r.nodeId === nodeId && r.blockIndex === blockIndex)) {
              existing.readBlocks.push({ nodeId, blockIndex, blockType: block.type, blockDisplayName: block.displayName });
            }
          }
        }
        
        if (block.type === 'select-card-stack' && block.dataRead) {
          if (!varsMap.has(block.dataRead)) {
            varsMap.set(block.dataRead, {
              name: block.dataRead,
              writeBlock: null,
              readBlocks: [{ nodeId, blockIndex, blockType: block.type, blockDisplayName: block.displayName }],
            });
          } else {
            const existing = varsMap.get(block.dataRead)!;
            if (!existing.readBlocks.some(r => r.nodeId === nodeId && r.blockIndex === blockIndex)) {
              existing.readBlocks.push({ nodeId, blockIndex, blockType: block.type, blockDisplayName: block.displayName });
            }
          }
        }
        
        if ((block.type === 'ai-process' || block.type === 'ai-branch') && block.dataRead) {
          if (!varsMap.has(block.dataRead)) {
            varsMap.set(block.dataRead, {
              name: block.dataRead,
              writeBlock: null,
              readBlocks: [{ nodeId, blockIndex, blockType: block.type, blockDisplayName: block.displayName }],
            });
          } else {
            const existing = varsMap.get(block.dataRead)!;
            if (!existing.readBlocks.some(r => r.nodeId === nodeId && r.blockIndex === blockIndex)) {
              existing.readBlocks.push({ nodeId, blockIndex, blockType: block.type, blockDisplayName: block.displayName });
            }
          }
        }
        
        // Check for variable references in prompts/content (for read tracking)
        // Only check strings that are likely to contain variables
        const checkStringForVars = (str: string) => {
          if (!str || typeof str !== 'string' || str.length > 10000) return; // Skip very long strings
          // Use cached regex with reset
          varRegex.lastIndex = 0;
          const matches = str.match(varRegex);
          if (!matches) return;
          
          matches.forEach(match => {
            const varName = match.slice(2, -1).trim();
            if (!varName) return; // Skip empty variable names
            
            if (!varsMap.has(varName)) {
              varsMap.set(varName, {
                name: varName,
                writeBlock: null,
                readBlocks: [{ nodeId, blockIndex, blockType: block.type, blockDisplayName: block.displayName }],
              });
            } else {
              const existing = varsMap.get(varName)!;
              // Only add if not already in readBlocks
              if (!existing.readBlocks.some(r => r.nodeId === nodeId && r.blockIndex === blockIndex)) {
                existing.readBlocks.push({ nodeId, blockIndex, blockType: block.type, blockDisplayName: block.displayName });
              }
            }
          });
        };
        
        if (block.prompt) checkStringForVars(block.prompt);
        if (block.content) checkStringForVars(block.content);
        if (block.topText) checkStringForVars(block.topText);
        if (block.bottomText) checkStringForVars(block.bottomText);
        
        // Check conditions for variable references
        if (node.next?.type === 'conditional') {
          node.next.conditions?.forEach((cond: any) => {
            if (cond.check) checkStringForVars(cond.check);
          });
        }
        if (node.next?.type === 'loop' && node.next.exitCondition) {
          checkStringForVars(node.next.exitCondition);
        }
      });
    });
    
    return Array.from(varsMap.values());
  }, [sessionData, isVariablesModalOpen]);

  // Quick count calculation for button display (much faster)
  const variableCount = useMemo(() => {
    if (!sessionData) return 0;
    
    let nodesToScan: Record<string, any> = {};
    if ('flowMap' in sessionData && sessionData.flowMap?.nodes) {
      nodesToScan = sessionData.flowMap.nodes;
    } else {
      return 0;
    }
    
    const varsSet = new Set<string>();
    Object.values(nodesToScan).forEach((node: any) => {
      const blocks = node.blocks || [];
      blocks.forEach((block: any) => {
        if (block.dataWrite) varsSet.add(block.dataWrite);
        if (block.dataRead) varsSet.add(block.dataRead);
      });
    });
    
    return varsSet.size;
  }, [sessionData]);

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

  // Get available nodes for dropdown (V2 format)
  const availableNodes = useMemo(() => {
    if (!sessionData) return [];
    
    if ('flowMap' in sessionData && sessionData.flowMap?.nodes) {
      // V2 format: return node keys with displayNames
      return Object.entries(sessionData.flowMap.nodes).map(([nodeKey, nodeDef]: [string, any]) => ({
        key: nodeKey,
        displayName: nodeDef.displayName || nodeKey,
      }));
    }
    return [];
  }, [sessionData]);

  const selectedNode: FlowNode | null = useMemo(() => {
    if (!sessionData || !selectedNodeId) return null;
    
    // Handle V2 format only
    if ('flowMap' in sessionData && sessionData.flowMap?.nodes) {
      const flowMap = sessionData.flowMap;
      // Find node by key or displayName (selectedNodeId might be displayName from editor)
      let nodeDef = flowMap.nodes[selectedNodeId];
      if (!nodeDef) {
        // Try to find by displayName
        nodeDef = Object.values(flowMap.nodes).find((n: any) => n.displayName === selectedNodeId || n.key === selectedNodeId);
      }
      if (!nodeDef) return null;
      
      // Convert V2 node to V1 format for editor compatibility
      const blocks = (nodeDef as any).blocks.map((block: any) => {
        const { key, displayName, dataDefs, exports, schemaVersion, ...blockRest } = block;
        return blockRest;
      });
      
      // Preserve the next transition as-is (it contains node keys)
      return {
        blocks,
        next: nodeDef.next,
      } as FlowNode;
    }
    
    return null; // Invalid format
  }, [sessionData, selectedNodeId]);

  // Clear block selection when node changes
  React.useEffect(() => {
    setSelectedBlockIndices(new Set());
  }, [selectedNodeId]);

  const updateNode = useCallback((updates: Partial<FlowNode>, skipDebounce: boolean = false) => {
    if (!sessionData || !selectedNodeId) return;
    
    // Handle V2 format only
    if ('flowMap' in sessionData && sessionData.flowMap?.nodes) {
      const flowMap = sessionData.flowMap;
      const nodeDef = flowMap.nodes[selectedNodeId] || 
        Object.values(flowMap.nodes).find((n: any) => n.displayName === selectedNodeId || n.key === selectedNodeId);
      if (!nodeDef) return;
      
      const nodeKey = (nodeDef as any).key || selectedNodeId;
      
      // If updating blocks, preserve V2 metadata fields (key, displayName, dataDefs, exports, schemaVersion)
      let processedUpdates = { ...updates };
      if (updates.blocks) {
        const originalBlocks = (nodeDef as any).blocks || [];
        processedUpdates.blocks = updates.blocks.map((updatedBlock: any, index: number) => {
          const originalBlock = originalBlocks[index];
          // Preserve V2 metadata fields from original block
          const preservedFields: any = {};
          if (originalBlock) {
            // Block exists - preserve metadata
            if (originalBlock.key) preservedFields.key = originalBlock.key;
            if (originalBlock.displayName) preservedFields.displayName = originalBlock.displayName;
            if (originalBlock.dataDefs) preservedFields.dataDefs = originalBlock.dataDefs;
            if (originalBlock.exports) preservedFields.exports = originalBlock.exports;
            if (originalBlock.schemaVersion) preservedFields.schemaVersion = originalBlock.schemaVersion;
          } else {
            // New block - ensure it has a key if missing
            if (!updatedBlock.key) {
              preservedFields.key = generateBlockKey();
            }
          }
          return { ...updatedBlock, ...preservedFields };
        });
      }
      
      const updatedFlowMap = {
        ...flowMap,
        nodes: {
          ...flowMap.nodes,
          [nodeKey]: {
            ...nodeDef,
            ...processedUpdates,
          },
        },
      };
      
      const updated: SessionDocument = {
        ...sessionData,
        flowMap: updatedFlowMap,
        updatedAt: new Date().toISOString(),
      };
      
      // Store pending update
      pendingUpdateRef.current = { sessionData: updated };
      
      // Update UI immediately (optimistic update)
      onUpdateSessionData(updated);
      
      // Clear existing timeout
      if (validationTimeoutRef.current) {
        clearTimeout(validationTimeoutRef.current);
      }
      
      // For immediate actions (like delete, add), validate immediately
      // For typing (blocks updates), debounce validation
      if (skipDebounce) {
        // Validate immediately
        const result = safeValidateSessionData(updated);
        if (result.success) {
          setLocalError(null);
        } else {
          setLocalError(formatValidationError(result.error));
          // Revert to last valid state on validation error
          if (sessionData) {
            onUpdateSessionData(sessionData);
          }
        }
      } else {
        // Debounce validation (300ms delay)
        validationTimeoutRef.current = setTimeout(() => {
          const pending = pendingUpdateRef.current;
          if (pending) {
            const result = safeValidateSessionData(pending.sessionData);
            if (result.success) {
              setLocalError(null);
              // Update with validated data to ensure consistency
              onUpdateSessionData(result.data);
            } else {
              setLocalError(formatValidationError(result.error));
              // Revert to last valid state
              if (sessionData) {
                onUpdateSessionData(sessionData);
              }
            }
            pendingUpdateRef.current = null;
          }
        }, 300);
      }
      return;
    }
    
    // Should not reach here - V2 format required
    setLocalError('Invalid session format - V2 required');
  }, [sessionData, selectedNodeId, onUpdateSessionData]);

  const addBlock = (type: Block["type"]) => {
    if (!selectedNode) return;
    const defaults: any = {
      "heading": { type: "heading", topText: "Top", mainText: "Heading" },
      "text": { type: "text", content: "Text" },
      "text-input": { type: "text-input", prompt: "Prompt", inputType: "paragraph", dataWrite: "var" },
      "card-stack": { type: "card-stack", dataRead: "cards" },
      "select-card-stack": { type: "select-card-stack", dataWrite: "selected", selectType: "single-select" },
      "background": { type: "background", color: "#ffffff" },
      "ai-process": { type: "ai-process", prompt: "", dataRead: "var", dataWrite: "output", outputType: "text" },
      "ai-branch": { type: "ai-branch", prompt: "", dataRead: "var", dataWrite: "classification", options: ["a","b"] },
      "page": { type: "page", pageId: "page1", action: "create", title: "Title", content: "Content" },
    };
    const block = defaults[type];
    // Add V2 required fields: key
    const blockWithKey = { ...block, key: generateBlockKey() };
    const valid = validateBlock(blockWithKey);
    updateNode({ blocks: [...selectedNode.blocks, valid] }, true); // Immediate validation for add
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
    // Validate per block (lightweight)
    try {
      const valid = validateBlock(updated);
      blocks[index] = valid;
      // Don't debounce typing - let updateNode handle debouncing
      updateNode({ blocks }, false);
    } catch (e: any) {
      setLocalError(e?.message || "Invalid block");
    }
  };

  const removeBlock = (index: number) => {
    if (!selectedNode) return;
    const blocks = selectedNode.blocks.filter((_, i) => i !== index);
    updateNode({ blocks }, true); // Immediate validation for delete
  };

  const reorderBlocks = (fromIndex: number, toIndex: number) => {
    if (!selectedNode || fromIndex === toIndex) return;
    const blocks = [...selectedNode.blocks];
    const [moved] = blocks.splice(fromIndex, 1);
    blocks.splice(toIndex, 0, moved);
    updateNode({ blocks }, true); // Immediate validation for reorder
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
    updateNode({ blocks: remainingBlocks }, true); // Immediate validation for cut
    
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
    
    updateNode({ blocks }, true); // Immediate validation for paste
    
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
    updateNode({ next: transition }, true); // Immediate validation for transitions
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
              value={sessionData.flowMap?.start || ''}
              onChange={(e) => {
                if ('flowMap' in sessionData && sessionData.flowMap?.nodes) {
                  // V2 format: update flowMap.start
                  const updated: SessionDocument = {
                    ...sessionData,
                    flowMap: {
                      ...sessionData.flowMap,
                      start: e.target.value,
                    },
                    updatedAt: new Date().toISOString(),
                  };
                  onUpdateSessionData(updated);
                }
              }}
              className="w-full border rounded px-2 py-1"
            >
              {availableNodes.map((node) => (
                <option key={node.key} value={node.key}>
                  {node.displayName} ({node.key})
                </option>
              ))}
            </select>
          </div>

          <div className="border-t" />

          <div className="space-y-2">
            <button
              onClick={() => setIsVariablesModalOpen(true)}
              className="w-full px-3 py-2 bg-gray-100 hover:bg-gray-200 rounded text-sm font-medium text-gray-700"
            >
              View Variables {variableCount > 0 ? `(${variableCount})` : ''}
            </button>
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
                              <input className="w-full border rounded px-2 py-1" value={b.topText} onChange={(e)=>updateBlock(i,{ topText: e.target.value })} placeholder="topText" autoComplete="off" data-lpignore="true"/>
                              <input className="w-full border rounded px-2 py-1" value={b.mainText} onChange={(e)=>updateBlock(i,{ mainText: e.target.value })} placeholder="mainText" autoComplete="off" data-lpignore="true"/>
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
                                autoComplete="off"
                                data-lpignore="true"
                              />
                              <input className="w-full border rounded px-2 py-1" value={b.dataRead || ''} onChange={(e)=>updateBlock(i,{ dataRead: e.target.value })} placeholder="dataRead (variable)" autoComplete="off" data-lpignore="true"/>
                              <select className="w-full border rounded px-2 py-1" value={b.textColor || ''} onChange={(e)=>updateBlock(i,{ textColor: e.target.value as any })}>
                                <option value="">auto</option>
                                <option value="white">white</option>
                                <option value="black">black</option>
                              </select>
                            </div>
                          )}

                          {b.type === 'text-input' && (
                            <div className="space-y-2">
                              <input className="w-full border rounded px-2 py-1" value={b.prompt} onChange={(e)=>updateBlock(i,{ prompt: e.target.value })} placeholder="prompt" autoComplete="off" data-lpignore="true"/>
                              <select className="w-full border rounded px-2 py-1" value={b.inputType} onChange={(e)=>updateBlock(i,{ inputType: e.target.value as any })}>
                                <option value="paragraph">paragraph</option>
                                <option value="bullet-points">bullet-points</option>
                              </select>
                              <input className="w-full border rounded px-2 py-1" value={b.dataWrite || ''} onChange={(e)=>updateBlock(i,{ dataWrite: e.target.value })} placeholder="dataWrite (variable)" autoComplete="off" data-lpignore="true"/>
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
                              <input className="w-full border rounded px-2 py-1" value={b.data} onChange={(e)=>updateBlock(i,{ data: e.target.value })} placeholder="data (variable)" autoComplete="off" data-lpignore="true"/>
                              <input className="w-full border rounded px-2 py-1" value={b.topText || ''} onChange={(e)=>updateBlock(i,{ topText: e.target.value })} placeholder="topText" autoComplete="off" data-lpignore="true"/>
                              <input className="w-full border rounded px-2 py-1" value={b.bottomText || ''} onChange={(e)=>updateBlock(i,{ bottomText: e.target.value })} placeholder="bottomText" autoComplete="off" data-lpignore="true"/>
                              <select className="w-full border rounded px-2 py-1" value={b.textColor || ''} onChange={(e)=>updateBlock(i,{ textColor: e.target.value as any })}>
                                <option value="">auto</option>
                                <option value="white">white</option>
                                <option value="black">black</option>
                              </select>
                            </div>
                          )}

                          {b.type === 'select-card-stack' && (
                            <div className="space-y-2">
                              <input className="w-full border rounded px-2 py-1" value={b.prompt || ''} onChange={(e)=>updateBlock(i,{ prompt: e.target.value })} placeholder="prompt" autoComplete="off" data-lpignore="true"/>
                              <input className="w-full border rounded px-2 py-1" value={b.dataRead || ''} onChange={(e)=>updateBlock(i,{ dataRead: e.target.value })} placeholder="dataRead (variable name for dynamic cards)" autoComplete="off" data-lpignore="true"/>
                              <input className="w-full border rounded px-2 py-1" value={b.dataWrite || ''} onChange={(e)=>updateBlock(i,{ dataWrite: e.target.value })} placeholder="dataWrite (variable to store selection)" autoComplete="off" data-lpignore="true"/>
                              <input className="w-full border rounded px-2 py-1" value={b.topText || ''} onChange={(e)=>updateBlock(i,{ topText: e.target.value })} placeholder="topText" autoComplete="off" data-lpignore="true"/>
                              <input className="w-full border rounded px-2 py-1" value={b.bottomText || ''} onChange={(e)=>updateBlock(i,{ bottomText: e.target.value })} placeholder="bottomText" autoComplete="off" data-lpignore="true"/>
                              <select className="w-full border rounded px-2 py-1" value={b.selectType || ''} onChange={(e)=>updateBlock(i,{ selectType: (e.target.value || undefined) as any })}>
                                <option value="">auto</option>
                                <option value="single-select">single-select</option>
                                <option value="multi-select">multi-select</option>
                              </select>
                              <input className="w-full border rounded px-2 py-1" value={b.limit?.toString() || ''} onChange={(e)=>updateBlock(i,{ limit: e.target.value ? Number(e.target.value) : undefined as any })} placeholder="limit (number)" autoComplete="off" data-lpignore="true"/>
                              
                              {/* Cards Editor */}
                              <div className="border-t pt-2 mt-2">
                                <div className="flex items-center justify-between mb-2">
                                  <label className="text-xs font-medium">Cards (inline - hard-coded in flow-map)</label>
                                  <button 
                                    onClick={() => {
                                      const currentCards = (b as any).cards || [];
                                      updateBlock(i, { cards: [...currentCards, { textContent: 'New Card' }] });
                                    }}
                                    className="text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded hover:bg-blue-200"
                                  >
                                    + Add Card
                                  </button>
                                </div>
                                {((b as any).cards || []).map((card: any, cardIndex: number) => (
                                  <div key={cardIndex} className="mb-2 p-2 border rounded bg-gray-50">
                                    <div className="flex items-center justify-between mb-1">
                                      <span className="text-xs font-medium">Card {cardIndex + 1}</span>
                                      <button
                                        onClick={() => {
                                          const currentCards = (b as any).cards || [];
                                          updateBlock(i, { cards: currentCards.filter((_: any, idx: number) => idx !== cardIndex) });
                                        }}
                                        className="text-xs text-red-600 hover:text-red-800"
                                      >
                                        Remove
                                      </button>
                                    </div>
                                    <input 
                                      className="w-full border rounded px-2 py-1 text-xs mb-1" 
                                      value={card.textContent || ''} 
                                      onChange={(e) => {
                                        const currentCards = (b as any).cards || [];
                                        const updatedCards = [...currentCards];
                                        updatedCards[cardIndex] = { ...updatedCards[cardIndex], textContent: e.target.value };
                                        updateBlock(i, { cards: updatedCards });
                                      }}
                                      placeholder="textContent (required)"
                                      autoComplete="off"
                                      data-lpignore="true"
                                    />
                                    <input 
                                      className="w-full border rounded px-2 py-1 text-xs mb-1" 
                                      value={card.textTop || ''} 
                                      onChange={(e) => {
                                        const currentCards = (b as any).cards || [];
                                        const updatedCards = [...currentCards];
                                        updatedCards[cardIndex] = { ...updatedCards[cardIndex], textTop: e.target.value };
                                        updateBlock(i, { cards: updatedCards });
                                      }}
                                      placeholder="textTop (optional)"
                                      autoComplete="off"
                                      data-lpignore="true"
                                    />
                                    <input 
                                      className="w-full border rounded px-2 py-1 text-xs mb-1" 
                                      value={card.textBottom || ''} 
                                      onChange={(e) => {
                                        const currentCards = (b as any).cards || [];
                                        const updatedCards = [...currentCards];
                                        updatedCards[cardIndex] = { ...updatedCards[cardIndex], textBottom: e.target.value };
                                        updateBlock(i, { cards: updatedCards });
                                      }}
                                      placeholder="textBottom (optional)"
                                      autoComplete="off"
                                      data-lpignore="true"
                                    />
                                    <input 
                                      className="w-full border rounded px-2 py-1 text-xs mb-1" 
                                      value={card.bgColor || ''} 
                                      onChange={(e) => {
                                        const currentCards = (b as any).cards || [];
                                        const updatedCards = [...currentCards];
                                        updatedCards[cardIndex] = { ...updatedCards[cardIndex], bgColor: e.target.value };
                                        updateBlock(i, { cards: updatedCards });
                                      }}
                                      placeholder="bgColor (optional, e.g. #ffffff)"
                                      autoComplete="off"
                                      data-lpignore="true"
                                    />
                                    <input 
                                      className="w-full border rounded px-2 py-1 text-xs" 
                                      value={card.imageUrl || ''} 
                                      onChange={(e) => {
                                        const currentCards = (b as any).cards || [];
                                        const updatedCards = [...currentCards];
                                        updatedCards[cardIndex] = { ...updatedCards[cardIndex], imageUrl: e.target.value };
                                        updateBlock(i, { cards: updatedCards });
                                      }}
                                      placeholder="imageUrl (optional)"
                                      autoComplete="off"
                                      data-lpignore="true"
                                    />
                                    {cardIndex < ((b as any).cards || []).length - 1 && (
                                      <div className="flex gap-1 mt-1">
                                        <button
                                          onClick={() => {
                                            const currentCards = (b as any).cards || [];
                                            const updatedCards = [...currentCards];
                                            [updatedCards[cardIndex], updatedCards[cardIndex + 1]] = [updatedCards[cardIndex + 1], updatedCards[cardIndex]];
                                            updateBlock(i, { cards: updatedCards });
                                          }}
                                          className="text-xs px-1 py-0.5 bg-gray-200 text-gray-700 rounded hover:bg-gray-300"
                                        >
                                          ↓
                                        </button>
                                        {cardIndex > 0 && (
                                          <button
                                            onClick={() => {
                                              const currentCards = (b as any).cards || [];
                                              const updatedCards = [...currentCards];
                                              [updatedCards[cardIndex], updatedCards[cardIndex - 1]] = [updatedCards[cardIndex - 1], updatedCards[cardIndex]];
                                              updateBlock(i, { cards: updatedCards });
                                            }}
                                            className="text-xs px-1 py-0.5 bg-gray-200 text-gray-700 rounded hover:bg-gray-300"
                                          >
                                            ↑
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                ))}
                                {(!(b as any).cards || (b as any).cards.length === 0) && (
                                  <div className="text-xs text-gray-500 italic">No cards defined. Click "Add Card" to add one.</div>
                                )}
                              </div>
                              
                              <select className="w-full border rounded px-2 py-1" value={b.textColor || ''} onChange={(e)=>updateBlock(i,{ textColor: e.target.value as any })}>
                                <option value="">auto</option>
                                <option value="white">white</option>
                                <option value="black">black</option>
                              </select>
                            </div>
                          )}

                          {b.type === 'background' && (
                            <div className="space-y-2">
                              <input className="w-full border rounded px-2 py-1" value={b.color || ''} onChange={(e)=>updateBlock(i,{ color: e.target.value })} placeholder="color" autoComplete="off" data-lpignore="true"/>
                              <input className="w-full border rounded px-2 py-1" value={b.image || ''} onChange={(e)=>updateBlock(i,{ image: e.target.value })} placeholder="image path" autoComplete="off" data-lpignore="true"/>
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
                                autoComplete="off"
                                data-lpignore="true"
                              />
                              <input className="w-full border rounded px-2 py-1" value={b.dataRead} onChange={(e)=>updateBlock(i,{ dataRead: e.target.value })} placeholder="dataRead" autoComplete="off" data-lpignore="true"/>
                              <input className="w-full border rounded px-2 py-1" value={b.dataWrite} onChange={(e)=>updateBlock(i,{ dataWrite: e.target.value })} placeholder="dataWrite" autoComplete="off" data-lpignore="true"/>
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
                                autoComplete="off"
                                data-lpignore="true"
                              />
                              <input className="w-full border rounded px-2 py-1" value={b.dataRead} onChange={(e)=>updateBlock(i,{ dataRead: e.target.value })} placeholder="dataRead" autoComplete="off" data-lpignore="true"/>
                              <input className="w-full border rounded px-2 py-1" value={b.dataWrite} onChange={(e)=>updateBlock(i,{ dataWrite: e.target.value })} placeholder="dataWrite" autoComplete="off" data-lpignore="true"/>
                              <input className="w-full border rounded px-2 py-1" value={(b.options || []).join(", ")} onChange={(e)=>updateBlock(i,{ options: e.target.value.split(/\s*,\s*/) as any })} placeholder="options (comma separated)" autoComplete="off" data-lpignore="true"/>
                            </div>
                          )}

                          {b.type === 'page' && (
                            <div className="space-y-2">
                              <input className="w-full border rounded px-2 py-1" value={b.pageId} onChange={(e)=>updateBlock(i,{ pageId: e.target.value })} placeholder="pageId" autoComplete="off" data-lpignore="true"/>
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
                    <select
                      className="w-full border rounded px-2 py-1"
                      value={selectedNode.next.target || ''}
                      onChange={(e) => {
                        setTransition({ type: 'jump', target: e.target.value });
                      }}
                    >
                      <option value="">Select target node...</option>
                      {availableNodes.map((node) => (
                        <option key={node.key} value={node.key}>
                          {node.displayName} ({node.key})
                        </option>
                      ))}
                    </select>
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
                            <select className="flex-1 border rounded px-2 py-1" value={c.target || ''} onChange={(e)=>{
                              const conds = conditionalNext.conditions.slice();
                              conds[idx] = { ...conds[idx], target: e.target.value };
                              setTransition({ type: 'conditional', conditions: conds, default: conditionalNext.default });
                            }}>
                              <option value="">Select target...</option>
                              {availableNodes.map((node) => (
                                <option key={node.key} value={node.key}>
                                  {node.displayName} ({node.key})
                                </option>
                              ))}
                            </select>
                            <button onClick={()=>{
                              const conds = conditionalNext.conditions.filter((_,i)=>i!==idx);
                              setTransition({ type: 'conditional', conditions: conds, default: conditionalNext.default });
                            }} className="text-xs text-red-600">Remove</button>
                          </div>
                        ))}
                        <button onClick={()=>setTransition({ type: 'conditional', conditions: [...conditionalNext.conditions, { check: "", target: "" }], default: conditionalNext.default })} className="px-2 py-1 bg-gray-100 rounded">+ Add condition</button>
                        <select className="w-full border rounded px-2 py-1" value={conditionalNext.default || ''} onChange={(e)=>setTransition({ type: 'conditional', conditions: conditionalNext.conditions, default: e.target.value || undefined })}>
                          <option value="">Select default target (optional)...</option>
                          {availableNodes.map((node) => (
                            <option key={node.key} value={node.key}>
                              {node.displayName} ({node.key})
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })()}

                  {selectedNode.next.type === 'loop' && (() => {
                    const loopNext = selectedNode.next;
                    return (
                      <div className="space-y-2">
                        <select className="w-full border rounded px-2 py-1" value={loopNext.target || ''} onChange={(e)=>setTransition({ type: 'loop', target: e.target.value, maxIterations: loopNext.maxIterations, exitCondition: loopNext.exitCondition, onExit: loopNext.onExit })}>
                          <option value="">Select loop target...</option>
                          {availableNodes.map((node) => (
                            <option key={node.key} value={node.key}>
                              {node.displayName} ({node.key})
                            </option>
                          ))}
                        </select>
                        <input className="w-full border rounded px-2 py-1" value={loopNext.maxIterations.toString()} onChange={(e)=>setTransition({ type: 'loop', target: loopNext.target, maxIterations: Number(e.target.value) || 1, exitCondition: loopNext.exitCondition, onExit: loopNext.onExit })} placeholder="max iterations"/>
                        <input className="w-full border rounded px-2 py-1" value={loopNext.exitCondition} onChange={(e)=>setTransition({ type: 'loop', target: loopNext.target, maxIterations: loopNext.maxIterations, exitCondition: e.target.value, onExit: loopNext.onExit })} placeholder="exit condition (e.g. ${var} === 'yes')"/>
                        <select className="w-full border rounded px-2 py-1" value={loopNext.onExit || ''} onChange={(e)=>setTransition({ type: 'loop', target: loopNext.target, maxIterations: loopNext.maxIterations, exitCondition: loopNext.exitCondition, onExit: e.target.value })}>
                          <option value="">Select onExit target...</option>
                          {availableNodes.map((node) => (
                            <option key={node.key} value={node.key}>
                              {node.displayName} ({node.key})
                            </option>
                          ))}
                        </select>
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

      {/* Variables Modal */}
      <VariablesModal
        isOpen={isVariablesModalOpen}
        onClose={() => setIsVariablesModalOpen(false)}
        variables={blockVariables}
        onZoomToBlock={onZoomToBlock}
      />
    </div>
  );
}
