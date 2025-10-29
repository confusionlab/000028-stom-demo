"use client";

import React from "react";
import { Handle, Position, NodeProps } from "reactflow";
import { FlowNode, Block } from "@/types/schemas";

interface FlowEditorNodeData {
  nodeId: string;
  node: FlowNode;
  isStart: boolean;
  onUpdate: (nodeId: string, updates: Partial<FlowNode>) => void;
  onRename: (oldId: string, newId: string) => void;
}

export default function FlowEditorNode({ data }: NodeProps<FlowEditorNodeData>) {
  const { nodeId, node, isStart, onUpdate, onRename } = data;
  const [isEditing, setIsEditing] = React.useState(false);
  const [editValue, setEditValue] = React.useState(nodeId);
  const inputRef = React.useRef<HTMLInputElement>(null);

  // Update edit value when nodeId changes externally
  React.useEffect(() => {
    setEditValue(nodeId);
  }, [nodeId]);

  React.useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const handleBlur = () => {
    if (editValue !== nodeId && editValue.trim() !== "") {
      onRename(nodeId, editValue.trim());
    } else {
      setEditValue(nodeId);
    }
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      handleBlur();
    } else if (e.key === "Escape") {
      setEditValue(nodeId);
      setIsEditing(false);
    }
  };

  // Color scheme for different block types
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

  // Get primary block type for node border color (first block or most common)
  const getPrimaryBlockType = (): Block["type"] | null => {
    if (node.blocks.length === 0) return null;
    // Use the first block type, or find the most common non-background block
    const nonBackgroundBlocks = node.blocks.filter(b => b.type !== "background");
    if (nonBackgroundBlocks.length > 0) {
      return nonBackgroundBlocks[0].type;
    }
    return node.blocks[0].type;
  };

  const primaryBlockType = getPrimaryBlockType();
  const primaryColor = primaryBlockType ? getBlockTypeColor(primaryBlockType) : null;

  const getBlockTypeLabel = (block: Block) => {
    return block.type.replace(/-/g, " ");
  };

  const getTransitionLabel = () => {
    const transition = node.next;
    switch (transition.type) {
      case "jump":
        return `→ ${transition.target}`;
      case "conditional":
        return `? ${transition.conditions.length} branches`;
      case "loop":
        return `⟲ ${transition.target}`;
      case "return":
        return "↩ return";
      case "end":
        return "⏹ end";
    }
  };

  return (
    <div
      className={`bg-white border-2 rounded-lg shadow-lg min-w-[250px] ${
        isStart ? "border-green-500" : "border-gray-300"
      }`}
    >
      <div
        className={`px-4 py-2 rounded-t-lg ${
          isStart ? "bg-green-500 text-white" : "bg-gray-100"
        }`}
      >
        <div className="flex items-center justify-between">
          {isEditing ? (
            <input
              ref={inputRef}
              type="text"
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onBlur={handleBlur}
              onKeyDown={handleKeyDown}
              className="font-bold text-sm bg-white border border-blue-300 rounded px-1 py-0.5 flex-1 mr-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <span
              className="font-bold text-sm cursor-text hover:bg-gray-200 px-1 py-0.5 rounded"
              onClick={(e) => {
                e.stopPropagation();
                setIsEditing(true);
              }}
              title="Click to edit node name"
            >
              {nodeId}
            </span>
          )}
          {isStart && <span className="text-xs">START</span>}
        </div>
      </div>

      <div className="p-3">
        <div className="text-xs text-gray-600 mb-2">
          Blocks ({node.blocks.length}):
        </div>
        <div className="space-y-1 max-h-32 overflow-y-auto">
          {node.blocks.length === 0 ? (
            <div className="text-xs text-gray-400 italic">No blocks</div>
          ) : (
            node.blocks.map((block, idx) => {
              const blockColor = getBlockTypeColor(block.type);
              return (
                <div
                  key={idx}
                  className={`text-xs px-2 py-1 rounded flex items-center justify-between border ${blockColor.bg} ${blockColor.text} ${blockColor.border}`}
                >
                  <span className="capitalize font-medium">{getBlockTypeLabel(block)}</span>
                  <span className="text-xs opacity-60">#{idx}</span>
                </div>
              );
            })
          )}
        </div>

        <div className="mt-3 pt-3 border-t text-xs">
          <div className="text-gray-600 mb-1">Transition:</div>
          <div className="font-mono text-xs bg-blue-50 px-2 py-1 rounded">
            {getTransitionLabel()}
          </div>
        </div>
      </div>

      {/* Handles on all 4 sides - ReactFlow will automatically use the closest ones */}
      <Handle type="target" position={Position.Top} id="top-target" />
      <Handle type="target" position={Position.Right} id="right-target" />
      <Handle type="target" position={Position.Bottom} id="bottom-target" />
      <Handle type="target" position={Position.Left} id="left-target" />
      
      <Handle type="source" position={Position.Top} id="top-source" />
      <Handle type="source" position={Position.Right} id="right-source" />
      <Handle type="source" position={Position.Bottom} id="bottom-source" />
      <Handle type="source" position={Position.Left} id="left-source" />
    </div>
  );
}

