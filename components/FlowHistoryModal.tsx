"use client";

import React, { useEffect, useState } from 'react';

interface FlowHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  flowHistory: any[];
}

export default function FlowHistoryModal({ isOpen, onClose, flowHistory }: FlowHistoryModalProps) {
  const [displayHistory, setDisplayHistory] = useState<any[]>([]);

  // Update display history when modal opens or flowHistory changes
  useEffect(() => {
    if (isOpen) {
      // Force refresh by creating a new array reference
      setDisplayHistory([...flowHistory]); // Create a new array to ensure React detects changes
      console.log('[FlowHistoryModal] Updated history:', flowHistory.length, 'entries');
    }
  }, [isOpen, flowHistory.length]); // Use length as dependency to trigger on new entries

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

  return (
    <div 
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
      onClick={handleBackdropClick}
      onKeyDown={handleKeyDown}
      tabIndex={-1}
    >
      <div className="bg-white dark:bg-gray-900 rounded-lg shadow-xl w-full max-w-6xl max-h-[88vh] overflow-hidden border border-gray-200/60 dark:border-gray-700/60">
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">Flow History</h2>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setDisplayHistory([...flowHistory])}
              className="text-xs px-2 py-1 rounded bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
            >
              Refresh
            </button>
            <button
              onClick={onClose}
              className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 text-2xl font-bold"
            >
              ×
            </button>
          </div>
        </div>

        <div className="p-4 overflow-auto max-h-[calc(88vh-64px)]">
          <div className="text-sm text-gray-600 dark:text-gray-300 mb-4">
            Total entries: {displayHistory.length}
          </div>

          <div className="space-y-4">
            {displayHistory.length === 0 ? (
              <div className="text-gray-400 text-center py-8">
                No history entries yet
              </div>
            ) : (
              displayHistory.map((entry, index) => (
                <div
                  key={entry.instanceId || index}
                  className="rounded-lg border border-gray-200 dark:border-gray-700 p-4 bg-gray-50 dark:bg-gray-800"
                >
                  <div className="flex items-start justify-between gap-4 mb-2">
                    <div className="flex-1">
                      <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                        #{entry.historySeq || index}: {entry.blockKey || 'unknown'}
                      </div>
                      <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                        Type: {entry.type || 'unknown'} | Status: {entry.status || 'unknown'}
                      </div>
                    </div>
                    <div className="text-xs text-gray-400 dark:text-gray-500">
                      {entry.startedAt ? new Date(entry.startedAt).toLocaleTimeString() : '-'}
                    </div>
                  </div>

                  {entry.loopContextId && (
                    <div className="text-xs text-gray-600 dark:text-gray-400 mb-2">
                      Loop: {entry.loopContextId} (iteration {entry.iteration})
                    </div>
                  )}

                  {entry.data && entry.data.length > 0 && (
                    <div className="mt-3">
                      <div className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2">Data Items:</div>
                      <div className="space-y-2">
                        {entry.data.map((dataItem: any, dataIndex: number) => (
                          <div
                            key={dataIndex}
                            className="bg-white dark:bg-gray-700 rounded p-2 border border-gray-200 dark:border-gray-600"
                          >
                            <div className="text-xs font-medium text-gray-800 dark:text-gray-200">
                              {dataItem.name}
                            </div>
                            <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                              Source: {dataItem.source} | Type: {dataItem.type}
                            </div>
                            <div className="text-sm text-gray-700 dark:text-gray-300 mt-2 whitespace-pre-wrap break-words">
                              {typeof dataItem.value === 'string'
                                ? dataItem.value
                                : JSON.stringify(dataItem.value, null, 2)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {entry.displaySnapshot && Object.keys(entry.displaySnapshot).length > 0 && (
                    <div className="mt-3">
                      <div className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2">Display Snapshot:</div>
                      <div className="bg-white dark:bg-gray-700 rounded p-2 border border-gray-200 dark:border-gray-600">
                        <pre className="text-xs text-gray-700 dark:text-gray-300 overflow-x-auto whitespace-pre-wrap">
                          {JSON.stringify(entry.displaySnapshot, null, 2)}
                        </pre>
                      </div>
                    </div>
                  )}

                  {entry.error && (
                    <div className="mt-3 bg-red-50 dark:bg-red-900/20 rounded p-2 border border-red-200 dark:border-red-800">
                      <div className="text-xs font-semibold text-red-800 dark:text-red-200">Error:</div>
                      <div className="text-sm text-red-700 dark:text-red-300">
                        {entry.error.message || JSON.stringify(entry.error)}
                      </div>
                    </div>
                  )}

                  {entry.aiMetadata && (
                    <div className="mt-3">
                      <div className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2">AI Metadata:</div>
                      <div className="text-xs text-gray-600 dark:text-gray-400">
                        Model: {entry.aiMetadata.model || '-'} | Temperature: {entry.aiMetadata.temperature || '-'}
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="p-3 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800">
          <p className="text-xs text-gray-600 dark:text-gray-400">Press ESC or click outside to close</p>
        </div>
      </div>
    </div>
  );
}
