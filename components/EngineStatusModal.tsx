"use client";

import React from 'react';
import { buildDataCacheFromHistory, getLatestData, getAllData, type DataCache } from '../lib/dataCache';
import { FlowHistoryEntry } from '../types/schemas';

interface EngineStatusModalProps {
  isOpen: boolean;
  onClose: () => void;
  status: {
    currentNode?: string;
    currentNodeBlockIndex?: number;
    callStack?: string[];
    loopStates?: Record<string, { iterations: number; targetNode: string }>;
    variables?: Record<string, { status: string; value: any }>;
    waitingOn?: string[];
    nodes?: Record<string, any>;
    startNode?: string;
    flowHistory?: FlowHistoryEntry[];
  };
}

export default function EngineStatusModal({ isOpen, onClose, status }: EngineStatusModalProps) {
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

  const nodes = status.nodes || {};
  const startNode = status.startNode;
  const currentNode = status.currentNode;
  const flowHistory: Array<any> = status.flowHistory || [];
  
  // Build data cache from flowHistory (V2 format)
  const dataCache: DataCache = flowHistory.length > 0 
    ? buildDataCacheFromHistory(flowHistory)
    : {};
  
  const dataIds = Object.keys(dataCache).sort();

  return (
    <div 
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
      onClick={handleBackdropClick}
      onKeyDown={handleKeyDown}
      tabIndex={-1}
    >
      <div className="bg-white dark:bg-gray-900 rounded-lg shadow-xl w-full max-w-6xl max-h-[88vh] overflow-hidden border border-gray-200/60 dark:border-gray-700/60">
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">Engine Status</h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 text-2xl font-bold"
          >
            ×
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 overflow-auto max-h-[calc(88vh-64px)]">
          <div className="space-y-4">
            <section className="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Execution</h3>
              <div className="text-sm text-gray-800 dark:text-gray-200 space-y-1">
                <div><span className="text-gray-500 dark:text-gray-400">Start node:</span> {startNode || '-'}</div>
                <div><span className="text-gray-500 dark:text-gray-400">Current node:</span> {currentNode || '-'}</div>
                <div><span className="text-gray-500 dark:text-gray-400">Current block index:</span> {status.currentNodeBlockIndex ?? '-'}</div>
                <div>
                  <span className="text-gray-500 dark:text-gray-400">Call stack:</span>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {(status.callStack || []).length === 0 && (
                      <span className="text-gray-400">(empty)</span>
                    )}
                    {(status.callStack || []).map((n, i) => (
                      <span key={i} className="px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200">{n}</span>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="text-gray-500 dark:text-gray-400">Loop states:</span>
                  <div className="mt-1 space-y-1">
                    {status.loopStates && Object.keys(status.loopStates).length > 0 ? (
                      Object.entries(status.loopStates).map(([nodeId, st]) => (
                        <div key={nodeId} className="text-xs md:text-sm">
                          <span className="font-medium">{nodeId}</span>
                          <span className="text-gray-500 dark:text-gray-400"> — iterations:</span> {st.iterations}
                          <span className="text-gray-500 dark:text-gray-400">, target:</span> {st.targetNode}
                        </div>
                      ))
                    ) : (
                      <span className="text-gray-400">(none)</span>
                    )}
                  </div>
                </div>
                <div>
                  <span className="text-gray-500 dark:text-gray-400">Waiting on variables:</span>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {(status.waitingOn || []).length === 0 && (
                      <span className="text-gray-400">(none)</span>
                    )}
                    {(status.waitingOn || []).map((v) => (
                      <span key={v} className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/30 text-amber-900 dark:text-amber-200">{v}</span>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Data Cache</h3>
              <div className="text-xs text-gray-600 dark:text-gray-300 mb-2">
                Runtime values from flow-history (arrays per data-id)
              </div>
              <div className="max-h-64 overflow-auto text-sm space-y-2">
                {dataIds.length > 0 ? (
                  dataIds.map((dataId) => {
                    const values = getAllData(dataCache, dataId);
                    const latest = getLatestData(dataCache, dataId);
                    const count = values.length;
                    
                    const formatValue = (val: unknown): string => {
                      if (val === undefined || val === null) return 'null';
                      if (typeof val === 'string') return val.length > 80 ? val.slice(0, 80) + '...' : val;
                      try {
                        const json = JSON.stringify(val);
                        return json.length > 80 ? json.slice(0, 80) + '...' : json;
                      } catch {
                        return String(val);
                      }
                    };
                    
                    return (
                      <div key={dataId} className="bg-gray-50 dark:bg-gray-800 rounded p-2 border border-gray-200 dark:border-gray-700">
                        <div className="flex items-center justify-between mb-1">
                          <div className="font-medium text-gray-800 dark:text-gray-200 font-mono text-xs">
                            {dataId}
                          </div>
                          <span className="px-2 py-0.5 text-xs font-medium rounded bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200">
                            {count} value{count !== 1 ? 's' : ''}
                          </span>
                        </div>
                        <div className="text-xs text-gray-600 dark:text-gray-400">
                          Latest [{count - 1}]: {formatValue(latest)}
                        </div>
                        {count > 1 && (
                          <div className="text-xs text-gray-500 dark:text-gray-500 mt-1">
                            First [0]: {formatValue(values[0])}
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div className="px-3 py-2 text-gray-400 text-sm">(no data cache entries)</div>
                )}
              </div>
            </section>
          </div>

          <div className="space-y-4">
            <section className="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Flow History</h3>
              <div className="text-xs text-gray-600 dark:text-gray-300 mb-3">Latest entries (V2)</div>
              <div className="max-h-[56vh] overflow-auto">
                <ol className="space-y-2">
                  {[...flowHistory].sort((a, b) => b.historySeq - a.historySeq).slice(0, 100).map((entry, idx) => (
                    <li key={(entry as any).instanceId || `${entry.historySeq}:${entry.blockKey}:${idx}`} className="rounded border border-gray-200 dark:border-gray-700 p-3">
                      <div className="flex items-center justify-between">
                        <div className="font-medium text-gray-900 dark:text-gray-100">#{entry.historySeq} — {entry.blockKey}</div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 uppercase">{entry.type}</span>
                          <span className={`text-[10px] px-2 py-0.5 rounded uppercase ${entry.status === 'active' ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200' : entry.status === 'pending' ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200' : entry.status === 'processing' ? 'bg-purple-100 text-purple-900 dark:bg-purple-900/30 dark:text-purple-200' : entry.status === 'complete' ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-200' : entry.status === 'error' ? 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-200' : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'}`}>{entry.status}</span>
                        </div>
                      </div>
                      <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                        <span className="mr-3">Started: {entry.startedAt || '-'}</span>
                        {entry.endedAt && <span>Ended: {entry.endedAt}</span>}
                      </div>
                      {entry.error && entry.error.message && (
                        <div className="mt-2 text-xs text-red-600 dark:text-red-400">Error: {String(entry.error.message)}</div>
                      )}
                      {entry.displaySnapshot && (
                        <details className="mt-2">
                          <summary className="text-xs text-gray-700 dark:text-gray-300 cursor-pointer select-none">Display Snapshot</summary>
                          <pre className="mt-1 text-[11px] bg-gray-50 dark:bg-gray-900 p-2 rounded border border-gray-200 dark:border-gray-800 overflow-auto max-h-40">{(() => { try { return JSON.stringify(entry.displaySnapshot, null, 2); } catch { return String(entry.displaySnapshot); } })()}</pre>
                        </details>
                      )}
                      {Array.isArray(entry.data) && entry.data.length > 0 && (
                        <details className="mt-2">
                          <summary className="text-xs text-gray-700 dark:text-gray-300 cursor-pointer select-none">Data</summary>
                          <div className="mt-1 space-y-1">
                            {entry.data.map((d: any, i: number) => (
                              <div key={i} className="text-xs text-gray-800 dark:text-gray-200">
                                <span className="text-gray-500 dark:text-gray-400">{(d as any)['data-id'] || (d as any).name}:</span>{' '}
                                <span>{(() => { try { return JSON.stringify(d.value); } catch { return String(d.value); } })()}</span>
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            </section>

            <section className="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Flow Map</h3>
              <div className="text-xs text-gray-600 dark:text-gray-300 mb-3">Full map with current position highlighted</div>
              <div className="max-h-[56vh] overflow-auto">
                <ol className="space-y-2">
                  {Object.entries(nodes).map(([nodeId, node]) => {
                    const isCurrent = nodeId === currentNode;
                    
                    // Convert V2 next format to transitions array format
                    let transitions: Array<{ to: string; condition?: string }> = [];
                    if (node?.next) {
                      const next = (node as any).next;
                      if (next.type === 'jump') {
                        transitions = [{ to: next.target }];
                      } else if (next.type === 'conditional') {
                        transitions = (next.conditions || []).map((c: any) => ({
                          to: c.target,
                          condition: c.check
                        }));
                        if (next.default) {
                          transitions.push({ to: next.default, condition: 'default' });
                        }
                      // Loop transitions removed in V2 (use conditional chaining instead)
                      // } else if (next.type === 'loop') {
                      //   transitions = [{ to: next.target, condition: 'loop' }];
                      //   if (next.onExit) {
                      //     transitions.push({ to: next.onExit, condition: 'exit' });
                      //   }
                      } else if (next.type === 'return') {
                        transitions = [{ to: 'return', condition: 'return' }];
                      } else if (next.type === 'end') {
                        transitions = [{ to: 'end', condition: 'end' }];
                      }
                    }
                    
                    const blockCount = (node?.blocks || []).length;
                    return (
                      <li key={nodeId} className={`rounded border ${isCurrent ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20' : 'border-gray-200 dark:border-gray-700'} p-3`}>
                        <div className="flex items-center justify-between">
                          <div className="font-medium text-gray-900 dark:text-gray-100">{nodeId}</div>
                          <div className="text-xs text-gray-500 dark:text-gray-400">{blockCount} block{blockCount === 1 ? '' : 's'}</div>
                        </div>
                        <div className="mt-1 text-xs text-gray-700 dark:text-gray-300">
                          Next:
                          <div className="mt-1 flex flex-wrap gap-1">
                            {transitions && transitions.length > 0 ? transitions.map((t, i) => (
                              <span key={i} className="px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200">
                                {t.to}{t.condition ? ` (if ${t.condition})` : ''}
                              </span>
                            )) : (
                              <span className="text-gray-400">(no transitions)</span>
                            )}
                          </div>
                        </div>
                        {/* Blocks within the node */}
                        <div className="mt-3">
                          <div className="text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">Blocks</div>
                          <ul className="text-xs divide-y divide-gray-100 dark:divide-gray-800 border border-gray-100 dark:border-gray-800 rounded">
                            {(node?.blocks || []).length > 0 ? (
                              (node.blocks as any[]).map((b, idx) => {
                                const isCurrentBlock = isCurrent && (status.currentNodeBlockIndex === idx);
                                const type: string = b?.type || 'unknown';
                                const label = (() => {
                                  if (type === 'text') return (b?.content) ? 'text' : 'text';
                                  if (type === 'heading') return 'heading';
                                  if (type === 'text-input') return `input → ${(b as any)?.['data-id'] || ''}`;
                                  if (type === 'card-stack') return `card-stack → ${(b as any)?.['data-id-read'] || ''}`;
                                  if (type === 'select-card-stack') return `select-card → ${(b as any)?.['data-id'] || ''}`;
                                  if (type === 'background') return `background`;
                                  if (type === 'page') return `page → ${b?.pageId || ''}`;
                                  return type;
                                })();
                                return (
                                  <li key={idx} className={`${isCurrentBlock ? 'bg-blue-50/70 dark:bg-blue-900/10 border-l-4 border-blue-500' : ''} px-3 py-2 flex items-start justify-between gap-3`}>
                                    <div className="min-w-0">
                                      <div className="text-gray-800 dark:text-gray-200">
                                        <span className="text-gray-500 dark:text-gray-400 mr-2">#{idx}</span>
                                        <span className="font-medium">{label}</span>
                                        {isCurrentBlock && (
                                          <span className="ml-2 align-middle text-[10px] px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200">Current</span>
                                        )}
                                      </div>
                                      {type === 'text' && b?.content && (
                                        <div className="mt-0.5 text-gray-500 dark:text-gray-400 truncate max-w-md">{String(b.content).slice(0, 120)}</div>
                                      )}
                                    </div>
                                    <div className="text-[10px] px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 uppercase">{type}</div>
                                  </li>
                                );
                              })
                            ) : (
                              <li className="px-3 py-2 text-gray-400">(no blocks)</li>
                            )}
                          </ul>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </section>
          </div>
        </div>

        <div className="p-3 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800">
          <p className="text-xs text-gray-600 dark:text-gray-400">Press ESC or click outside to close</p>
        </div>
      </div>
    </div>
  );
}


