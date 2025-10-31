"use client";

import React from 'react';
import { buildDataCacheFromHistory, getLatestData, getAllData, type DataCache } from '../lib/dataCache';
import { SessionDocument } from '../types/schemas';

interface VariablesModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessionData?: SessionDocument;
  onZoomToBlock?: (nodeId: string, blockIndex: number) => void;
}

export default function VariablesModal({ isOpen, onClose, sessionData, onZoomToBlock }: VariablesModalProps) {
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

  // Build data cache from flowHistory (V2 format)
  const dataCache: DataCache = sessionData?.flowHistory 
    ? buildDataCacheFromHistory(sessionData.flowHistory)
    : {};

  const dataIds = Object.keys(dataCache).sort();

  const formatValue = (value: unknown): string => {
    if (value === undefined || value === null) return 'null';
    if (typeof value === 'string') return value.length > 100 ? value.slice(0, 100) + '...' : value;
    if (typeof value === 'object') {
      try {
        const json = JSON.stringify(value, null, 2);
        return json.length > 200 ? json.slice(0, 200) + '...' : json;
      } catch {
        return String(value);
      }
    }
    return String(value);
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
          <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">Data Cache</h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 text-2xl font-bold"
          >
            ×
          </button>
        </div>

        <div className="p-4 overflow-auto max-h-[calc(88vh-64px)]">
          {dataIds.length === 0 ? (
            <div className="text-center py-8 text-gray-400">
              No data found. Data cache is built from flow-history entries as blocks execute.
              <div className="mt-2 text-sm text-gray-500">
                Each data-id stores an array of values (chronological by historySeq).
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {dataIds.map((dataId) => {
                const values = getAllData(dataCache, dataId);
                const latest = getLatestData(dataCache, dataId);
                const count = values.length;

                return (
                  <div 
                    key={dataId}
                    className="rounded-lg border border-gray-200 dark:border-gray-700 p-4 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 font-mono">
                          {dataId}
                        </h3>
                        <span className="px-2 py-1 text-xs font-medium rounded bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200">
                          {count} value{count !== 1 ? 's' : ''}
                        </span>
                      </div>
                    </div>

                    {/* Latest Value */}
                    <div className="mb-3">
                      <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
                        Latest Value [{count - 1}]
                      </div>
                      <div className="bg-gray-50 dark:bg-gray-800 rounded p-3 border border-gray-200 dark:border-gray-700">
                        <pre className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap wrap-break-word font-mono">
                          {formatValue(latest)}
                        </pre>
                      </div>
                    </div>

                    {/* All Values (collapsible) */}
                    {count > 1 && (
                      <details className="mt-3">
                        <summary className="text-sm font-medium text-gray-700 dark:text-gray-300 cursor-pointer select-none hover:text-gray-900 dark:hover:text-gray-100">
                          All Values ({count} total) - Chronological Order
                        </summary>
                        <div className="mt-2 space-y-2 max-h-64 overflow-auto">
                          {values.map((value, index) => (
                            <div 
                              key={index}
                              className="bg-gray-50 dark:bg-gray-800 rounded p-2 border border-gray-200 dark:border-gray-700"
                            >
                              <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
                                [{index}]
                              </div>
                              <pre className="text-xs text-gray-800 dark:text-gray-200 whitespace-pre-wrap wrap-break-word font-mono">
                                {formatValue(value)}
                              </pre>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}

                    {/* Array Access Syntax */}
                    <div className="mt-3 pt-3 border-t border-gray-200 dark:border-gray-700">
                      <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
                        Access Syntax
                      </div>
                      <div className="text-xs font-mono text-gray-700 dark:text-gray-300 space-y-1">
                        <div><code className="bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded">${'{'}{dataId}{'}'}</code> → full array</div>
                        <div><code className="bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded">${'{'}{dataId}[0]{'}'}</code> → first value</div>
                        <div><code className="bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded">${'{'}{dataId}[{dataId}.length-1]{'}'}</code> → last value</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="p-3 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800">
          <p className="text-xs text-gray-600 dark:text-gray-400">
            Data cache shows runtime values from flow-history. Each data-id maintains an array of all values written chronologically.
            {onZoomToBlock ? " • Click block badges to zoom to them in the editor • " : ""}
            Press ESC or click outside to close
          </p>
        </div>
      </div>
    </div>
  );
}
