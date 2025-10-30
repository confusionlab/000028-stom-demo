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
}

export default function VariablesModal({ isOpen, onClose, variables }: VariablesModalProps) {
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

  const formatBlockInfo = (block: { nodeId: string; blockIndex: number; blockType: string; blockDisplayName?: string } | null) => {
    if (!block) return '-';
    return `${block.blockType}${block.blockDisplayName ? ` (${block.blockDisplayName})` : ''} in ${block.nodeId}`;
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
              No variables found. Variables are created by blocks with 'data' or 'dataWrite' fields.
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
                          <div className="space-y-1">
                            <div className="font-medium">{varInfo.writeBlock.blockType}</div>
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
                              <div key={blockIdx} className="border-l-2 border-blue-200 dark:border-blue-800 pl-2">
                                <div className="font-medium">{block.blockType}</div>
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
          <p className="text-xs text-gray-600 dark:text-gray-400">Press ESC or click outside to close</p>
        </div>
      </div>
    </div>
  );
}

