"use client";

import React from "react";
import { Handle, Position, NodeProps } from "reactflow";
import { FlowNode, Block } from "@/types/schemas";

interface FlowEditorNodeData {
  nodeId: string;
  node: FlowNode;
  isStart: boolean;
  onUpdate: (nodeId: string, updates: Partial<FlowNode>) => void;
}

export default function FlowEditorNode({ data }: NodeProps<FlowEditorNodeData>) {
  const { nodeId, node, isStart, onUpdate } = data;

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
          <span className="font-bold text-sm">{nodeId}</span>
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
            node.blocks.map((block, idx) => (
              <div
                key={idx}
                className="text-xs bg-gray-50 px-2 py-1 rounded flex items-center justify-between"
              >
                <span className="capitalize">{getBlockTypeLabel(block)}</span>
                <span className="text-gray-400 text-xs">#{idx}</span>
              </div>
            ))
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

