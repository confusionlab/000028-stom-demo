"use client";

import React from 'react';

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
    renderedPositions?: Array<{ nodeId: string; blockIndex: number }>;
    nodes?: Record<string, any>;
    startNode?: string;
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
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Variables</h3>
              <div className="max-h-64 overflow-auto text-sm divide-y divide-gray-100 dark:divide-gray-800 border border-gray-100 dark:border-gray-800 rounded">
                {status.variables && Object.keys(status.variables).length > 0 ? (
                  Object.entries(status.variables).map(([name, vs]) => (
                    <div key={name} className="flex items-start justify-between gap-3 px-3 py-2">
                      <div className="min-w-0">
                        <div className="font-medium text-gray-800 dark:text-gray-200 truncate">{name}</div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">{String((vs as any).status || 'unknown')}</div>
                      </div>
                      <div className="text-xs text-gray-700 dark:text-gray-300 max-w-[50%] break-words">
                        {(() => {
                          try { return JSON.stringify((vs as any).value); } catch { return String((vs as any).value); }
                        })()}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="px-3 py-2 text-gray-400">(no variables)</div>
                )}
              </div>
            </section>
          </div>

          <div className="space-y-4">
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
                      } else if (next.type === 'loop') {
                        transitions = [{ to: next.target, condition: 'loop' }];
                        if (next.onExit) {
                          transitions.push({ to: next.onExit, condition: 'exit' });
                        }
                      } else if (next.type === 'return') {
                        transitions = [{ to: 'return', condition: 'return' }];
                      } else if (next.type === 'end') {
                        transitions = [{ to: 'end', condition: 'end' }];
                      }
                    } else if ((node as any).transitions) {
                      // V1 format fallback
                      transitions = (node as any).transitions || [];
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
                                  if (type === 'text') return (b?.content || b?.data) ? 'text' : 'text';
                                  if (type === 'heading') return 'heading';
                                  if (type === 'text-input') return `input → ${b?.data || ''}`;
                                  if (type === 'card-stack') return `card-stack → ${b?.data || ''}`;
                                  if (type === 'select-card-stack') return `select-card → ${b?.data || ''}`;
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

            <section className="rounded-lg border border-gray-200 dark:border-gray-700 p-4">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Rendered Positions</h3>
              <div className="text-xs text-gray-600 dark:text-gray-300">Total: {(status.renderedPositions || []).length}</div>
              <div className="mt-2 max-h-40 overflow-auto text-sm">
                {(status.renderedPositions || []).length > 0 ? (
                  <ul className="list-disc pl-5 space-y-1 text-gray-800 dark:text-gray-200">
                    {(status.renderedPositions || []).map((p, i) => (
                      <li key={`${p.nodeId}-${p.blockIndex}-${i}`}>{p.nodeId} — block {p.blockIndex}</li>
                    ))}
                  </ul>
                ) : (
                  <div className="text-gray-400">(none)</div>
                )}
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


