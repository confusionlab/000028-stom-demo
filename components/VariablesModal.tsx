"use client";

import React from 'react';

interface VariableInfo {
  name: string;
  writeBlock: { nodeId: string; blockIndex: number; blockType: string; blockDisplayName?: string } | null;
  readBlocks: Array<{ nodeId: string; blockIndex: number; blockType: string; blockDisplayName?: string }>;
}

interface VariablesModalProps {
  isOpen: boolean;
  onClose: () => void;
  variables: VariableInfo[];
  onZoomToBlock?: (nodeId: string, blockIndex: number) => void;
}

// Color scheme for different block types (matching FlowEditorSidebar)
const getBlockTypeColor = (blockType: string) => {
  const colors: Record<string, { bg: string; text: string; border: string }> = {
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

export default function VariablesModal({ isOpen, onClose, variables, onZoomToBlock }: VariablesModalProps) {
  if (!isOpen) return null;

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose();
    }
  };

  const handleBlockClick = (nodeId: string, blockIndex: number) => {
    if (onZoomToBlock) {
      onZoomToBlock(nodeId, blockIndex);
      onClose();
    }
  };

  const BlockTypeBadge = ({ blockType, nodeId, blockIndex, blockDisplayName, onClick }: {
    blockType: string;
    nodeId: string;
    blockIndex: number;
    blockDisplayName?: string;
    onClick?: () => void;
  }) => {
    const colors = getBlockTypeColor(blockType);
    return (
      <div
        onClick={onClick}
        className={`inline-flex items-center gap-2 px-2 py-1 rounded cursor-pointer hover:opacity-80 transition-opacity ${colors.bg} ${colors.border} border ${colors.text}`}
        title={`Click to zoom to ${blockType} block in ${nodeId}`}
      >
        <span className="text-xs font-medium uppercase">{blockType}</span>
        {onClick && (
          <span className="text-xs opacity-60">→</span>
        )}
      </div>
    );
  };

  return (
    <div 
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
      onClick={handleBackdropClick}
      onKeyDown={handleKeyDown}
      tabIndex={-1}
    >
      <div className="bg-white dark:bg-gray-900 rounded-lg shadow-xl w-full max-w-5xl max-h-[88vh] overflow-hidden border border-gray-200/60 dark:border-gray-700/60">
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">Variables</h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 text-2xl font-bold"
          >
            ×
          </button>
        </div>

        <div className="p-4 overflow-auto max-h-[calc(88vh-64px)]">
          {variables.length === 0 ? (
            <div className="text-center py-8 text-gray-400">
              No variables found. Variables are created by blocks with 'data-id' (writer) or 'data-id-read' (reader).
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-700">
                    <th className="text-left px-4 py-3 text-sm font-semibold text-gray-700 dark:text-gray-300">Name</th>
                    <th className="text-left px-4 py-3 text-sm font-semibold text-gray-700 dark:text-gray-300">Write Block</th>
                    <th className="text-left px-4 py-3 text-sm font-semibold text-gray-700 dark:text-gray-300">Read Blocks</th>
                  </tr>
                </thead>
                <tbody>
                  {variables.map((varInfo, idx) => (
                    <tr key={idx} className="border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50">
                      <td className="px-4 py-3 text-sm font-medium text-gray-900 dark:text-gray-100">
                        {varInfo.name}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300">
                        {varInfo.writeBlock ? (
                          <div className="space-y-2">
                            <BlockTypeBadge
                              blockType={varInfo.writeBlock.blockType}
                              nodeId={varInfo.writeBlock.nodeId}
                              blockIndex={varInfo.writeBlock.blockIndex}
                              blockDisplayName={varInfo.writeBlock.blockDisplayName}
                              onClick={onZoomToBlock ? () => handleBlockClick(varInfo.writeBlock!.nodeId, varInfo.writeBlock!.blockIndex) : undefined}
                            />
                            <div className="text-xs text-gray-500 dark:text-gray-400">
                              {varInfo.writeBlock.blockDisplayName || `Block #${varInfo.writeBlock.blockIndex}`}
                              {' '}in {varInfo.writeBlock.nodeId}
                            </div>
                          </div>
                        ) : (
                          <span className="text-gray-400 italic">None</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300">
                        {varInfo.readBlocks.length > 0 ? (
                          <div className="space-y-2">
                            {varInfo.readBlocks.map((block, blockIdx) => (
                              <div key={blockIdx} className="border-l-2 border-blue-200 dark:border-blue-800 pl-2 space-y-2">
                                <BlockTypeBadge
                                  blockType={block.blockType}
                                  nodeId={block.nodeId}
                                  blockIndex={block.blockIndex}
                                  blockDisplayName={block.blockDisplayName}
                                  onClick={onZoomToBlock ? () => handleBlockClick(block.nodeId, block.blockIndex) : undefined}
                                />
                                <div className="text-xs text-gray-500 dark:text-gray-400">
                                  {block.blockDisplayName || `Block #${block.blockIndex}`}
                                  {' '}in {block.nodeId}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-gray-400 italic">None</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="p-3 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800">
          <p className="text-xs text-gray-600 dark:text-gray-400">
            {onZoomToBlock ? "Click block badges to zoom to them in the editor • " : ""}
            Press ESC or click outside to close
          </p>
        </div>
      </div>
    </div>
  );
}
