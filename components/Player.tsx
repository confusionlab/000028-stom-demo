"use client";

import React, { useState, useEffect, useRef, useLayoutEffect, useMemo } from "react";
import { gsap } from "gsap";
import { SplitText } from "gsap/SplitText";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { convertFromRaw } from 'draft-js';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useAction } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { TextBlock, HeadingBlock, TextInputBlock, CardStackBlock, SelectCardStackBlock, BackgroundBlock } from './blocks';
import DebugModal from './DebugModal';
import EngineStatusModal from './EngineStatusModal';
import FlowHistoryModal from './FlowHistoryModal';
import PagesSidebar from './PagesSidebar';
import { getContrastColor } from '../lib/contrast';
import { Block } from '../types/blocks';
import { FlowEngineV2 } from '../lib/flowEngineV2';
import { isBlockVisible } from '../lib/blockMetadata';
import { asyncAIService, VariableStatus } from '../lib/asyncAIService';
import { SessionDocument } from '../types/schemas';
import { getVisibleBlocksFromHistory, historyEntryToDisplayBlock } from '../lib/playerRestoration';

// Register GSAP plugins
gsap.registerPlugin(SplitText, ScrollToPlugin);

interface PlayerProps {
  data: SessionDocument;
}

/**
 * Extract variables from flowHistory (V2 format)
 * Creates a VariableStatus map from all data items in history entries
 */
function extractVariablesFromHistory(sessionDoc: SessionDocument): Record<string, VariableStatus> {
  const variables: Record<string, VariableStatus> = {};
  
  // Iterate through flowHistory entries in chronological order
  // Later entries overwrite earlier ones to keep latest value
  for (const entry of sessionDoc.flowHistory) {
    // Process each data item in the entry
    for (const dataItem of entry.data) {
      // Get data-id (support both 'data-id' and 'name' for migration)
      const dataId = (dataItem as any)['data-id'] || (dataItem as any).name;
      if (!dataId) continue;
      
      // Determine status based on entry status (Ultimate-Structure.md)
      // Status mapping: pending/processing -> pending, active/complete -> ready, error -> error
      let status: 'pending' | 'ready' | 'error' = 'ready';
      if (entry.status === 'pending' || entry.status === 'processing') {
        status = 'pending';
      } else if (entry.status === 'error') {
        status = 'error';
      } else if (entry.status === 'active' || entry.status === 'complete') {
        status = 'ready';
      }
      
      // Overwrite to keep latest value (later entries overwrite earlier ones)
      variables[dataId] = {
        status,
        value: dataItem.value,
      };
    }
  }
  
  return variables;
}

export default function Player({ data }: PlayerProps) {
  // Get session ID from URL
  const params = useParams();
  const router = useRouter();
  const sessionId = params?.id as string;
  
  // Initialize flow engine (V2 only)
  const flowEngineRef = useRef<FlowEngineV2 | null>(null);
  const [sessionData, setSessionData] = useState<SessionDocument>(() => {
    // Ensure flowHistory is always a fresh array to prevent leaks
    return {
      ...data,
      flowHistory: [...(data.flowHistory || [])],
    };
  });
  
  // Track if we're currently loading to prevent loops
  const isLoadingRef = useRef(false);
  // Ensure we only auto-start once per mount/session to avoid duplicates
  const hasAutoStartedRef = useRef(false);
  
  // Convex hooks
  const createSession = useMutation(api.sessions.create);
  const updateSession = useMutation(api.sessions.update);
  const processWithAIAction = useAction(api.ai.processText);

  // Initialize asyncAIService
  useEffect(() => {
    asyncAIService.init(processWithAIAction);
  }, [processWithAIAction]);

  // AI Requests modal state
  const [isAIRequestsOpen, setIsAIRequestsOpen] = useState(false);
  const [aiRequestsData, setAIRequestsData] = useState<Record<string, any>>({});

  // Autosave throttling (max once every 30s)
  const lastAutoSaveAtRef = useRef<number>(0);
  const pendingAutoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestSessionToSaveRef = useRef<SessionDocument | null>(null);
  const AUTOSAVE_INTERVAL_MS = 30_000;

  const scheduleAutoSave = React.useCallback((session: SessionDocument) => {
    latestSessionToSaveRef.current = session;
    const now = Date.now();
    const elapsed = now - (lastAutoSaveAtRef.current || 0);

    // If it's been >= interval since last save, save immediately
    if (elapsed >= AUTOSAVE_INTERVAL_MS) {
      void (async () => {
        await saveSessionProgress(latestSessionToSaveRef.current || session);
        lastAutoSaveAtRef.current = Date.now();
      })();
      return;
    }

    // Otherwise, ensure a timer is set to fire at the interval boundary
    if (!pendingAutoSaveTimerRef.current) {
      const remaining = Math.max(0, AUTOSAVE_INTERVAL_MS - elapsed);
      pendingAutoSaveTimerRef.current = setTimeout(async () => {
        pendingAutoSaveTimerRef.current = null;
        if (latestSessionToSaveRef.current) {
          await saveSessionProgress(latestSessionToSaveRef.current);
          lastAutoSaveAtRef.current = Date.now();
        }
      }, remaining);
    }
  }, []);

  const flushAutoSave = React.useCallback(async () => {
    if (pendingAutoSaveTimerRef.current) {
      clearTimeout(pendingAutoSaveTimerRef.current as any);
      pendingAutoSaveTimerRef.current = null;
    }
    const toSave = latestSessionToSaveRef.current || (flowEngineRef.current?.getSessionDocument() as SessionDocument | null);
    if (toSave) {
      await saveSessionProgress(toSave);
      lastAutoSaveAtRef.current = Date.now();
    }
  }, []);

  // Initialize V2 engine - reinitialize when session changes (sessionId or data.id)
  useEffect(() => {
    // Reinitialize engine when session changes to prevent history leaks
    // Use data prop directly to ensure we get fresh session data
    const freshSessionData = {
      ...data,
      flowHistory: [...(data.flowHistory || [])],
    };
    
    // Create a fresh engine instance for each session
    const engine = new FlowEngineV2(
      freshSessionData,
      (entry) => {
        // History entry added callback
        const updatedSession = engine.getSessionDocument();
        setSessionData(updatedSession);
        scheduleAutoSave(updatedSession);
      },
      (entry) => {
        // History entry updated callback
        const updatedSession = engine.getSessionDocument();
        setSessionData(updatedSession);
        // Update variables state when entry is updated (e.g., when input is completed)
        const extractedVars = extractVariablesFromHistory(updatedSession);
        console.log('[Player] onHistoryEntryUpdated callback - extracted variables:', extractedVars);
        setVariables(extractedVars);

        // Freeze the just-updated block in the displayed list to use its historical snapshot
        try {
          // Find the blockDef by key from the updated flowMap
          let blockDef: any = null;
          for (const node of Object.values(updatedSession.flowMap.nodes as any)) {
            const found = (node as any).blocks.find((b: any) => b.key === entry.blockKey);
            if (found) { blockDef = found; break; }
          }
          if (blockDef) {
            const snapshotBlock = historyEntryToDisplayBlock(entry as any, blockDef, true);
            setDisplayedItems(prev => {
              const before = prev.find((it: any) => it.key === entry.blockKey);
              console.log('[Player] Freezing block with snapshot', {
                blockKey: entry.blockKey,
                beforeIsHistorical: before ? (before as any)._isHistorical : undefined,
                beforePreview: before && (before as any).renderedContent ? String((before as any).renderedContent).slice(0, 120) : undefined,
                snapshotPreview: (snapshotBlock as any).renderedContent ? String((snapshotBlock as any).renderedContent).slice(0, 120) : (snapshotBlock as any).response,
              });
              if (!before) {
                // If this block isn't currently in displayedItems (race/advance), append it so it doesn't disappear
                return [...prev, snapshotBlock as any];
              }
              return prev.map((it: any) => it.key === entry.blockKey ? snapshotBlock : it);
            });
          }
        } catch (e) {
          console.warn('[Player] Failed to freeze historical block', e);
        }

        scheduleAutoSave(updatedSession);
      },
      processWithAIAction
    );
    
    flowEngineRef.current = engine;
    setSessionData(freshSessionData);
  
  // Auto-start execution for new sessions (no active/pending history)
  try {
    const hasInProgress = (freshSessionData.flowHistory || []).some(e => e.status === 'active' || e.status === 'pending');
    if (!hasInProgress && !hasAutoStartedRef.current) {
      hasAutoStartedRef.current = true;
      // Defer to next tick to ensure hooks/state are settled
      setTimeout(() => {
        if (flowEngineRef.current) {
          // Begin advancing until first visible block is reached
          // Use the same loader the rest of the app uses
          // eslint-disable-next-line @typescript-eslint/no-floating-promises
          (async () => {
            await loadNextBlocks();
          })();
        }
      }, 0);
    }
  } catch {}
    
    // Cleanup: reset engine when session changes
    return () => {
      // Engine will be replaced on next session change
    };
  }, [sessionId, data.id, processWithAIAction]); // Reinitialize when session identity changes
  
  // Convex session ID tracking (no manual save button needed - auto-save handles it)
  const [convexSessionId, setConvexSessionId] = useState<string | null>(null);
  const [isCreatingSession, setIsCreatingSession] = useState(false);
  const convexSessionIdRef = useRef<string | null>(null);
  const isCreatingSessionRef = useRef(false); // Use ref for atomic check
  const lastSavedHistorySeqRef = useRef<number | null>(null); // Track last saved historySeq to prevent duplicates
  
  // Reset Convex session ID when switching sessions to prevent saving to wrong session
  useEffect(() => {
    const isConvexId = sessionId && sessionId.length > 20 && !sessionId.includes('.');
    if (isConvexId) {
      // If it's a Convex ID, use it directly
      setConvexSessionId(sessionId);
      convexSessionIdRef.current = sessionId;
      // Initialize lastSavedHistorySeq from the loaded session data
      if (data.flowHistory && data.flowHistory.length > 0) {
        const sorted = [...data.flowHistory].sort((a, b) => a.historySeq - b.historySeq);
        lastSavedHistorySeqRef.current = sorted[sorted.length - 1]?.historySeq || null;
      }
    } else {
      // For template sessions, reset to null to create a new session
      setConvexSessionId(null);
      convexSessionIdRef.current = null;
      lastSavedHistorySeqRef.current = null;
    }
  }, [sessionId, data.flowHistory]);
  
  // Sync ref with state
  useEffect(() => {
    convexSessionIdRef.current = convexSessionId;
    if (convexSessionId) {
      // Only store in localStorage if the sessionId is a Convex ID (not a template)
      const isConvexId = sessionId && sessionId.length > 20 && !sessionId.includes('.');
      if (isConvexId) {
        localStorage.setItem(`convex_session_${sessionId}`, convexSessionId);
      }
    }
  }, [convexSessionId, sessionId]);

  // Auto-save function using Convex mutations (always silent)
  const saveSessionProgress = async (session: SessionDocument) => {
    try {
      // Extract only V2-allowed metadata fields (filter out V1 fields like callStack, currentNode, etc.)
      const cleanMetadata = {
        title: typeof session.metadata?.title === 'string' ? session.metadata.title : undefined,
        description: typeof session.metadata?.description === 'string' ? session.metadata.description : undefined,
        created: typeof session.metadata?.created === 'number' ? session.metadata.created : Date.now(),
        updated: Date.now(),
      };
      
      // Use ref to get current value (handles async updates)
      const currentConvexId = convexSessionIdRef.current || convexSessionId;
      
      // Filter to only new entries that haven't been saved yet
      let newHistoryEntries: any[] = [];
      if (session.flowHistory && session.flowHistory.length > 0) {
        if (lastSavedHistorySeqRef.current === null) {
          // First save - send all entries
          newHistoryEntries = session.flowHistory;
        } else {
          // Only send entries with historySeq greater than last saved
          newHistoryEntries = session.flowHistory.filter(
            entry => entry.historySeq > lastSavedHistorySeqRef.current!
          );
        }
      }
      
      if (currentConvexId) {
        // Try to update existing session
        try {
          // Only update if there are new entries to save
          if (newHistoryEntries.length > 0) {
            await updateSession({
              id: currentConvexId as any,
              flowMap: session.flowMap,
              flowHistory: newHistoryEntries, // Only send new entries
              version: 2,
              metadata: cleanMetadata,
            });
            
            // Update last saved historySeq
            if (newHistoryEntries.length > 0) {
              const sorted = [...newHistoryEntries].sort((a, b) => a.historySeq - b.historySeq);
              lastSavedHistorySeqRef.current = sorted[sorted.length - 1]?.historySeq || null;
            }
          }
          return; // Successfully updated, exit early
        } catch (updateError: any) {
          // If update fails because session doesn't exist, create a new one
          if (updateError?.message?.includes('nonexistent')) {
            console.warn('Session not found, creating new one:', updateError);
            // Clear the invalid ID and create new session
            setConvexSessionId(null);
            convexSessionIdRef.current = null;
            localStorage.removeItem(`convex_session_${sessionId}`);
            // Fall through to create new session
          } else {
            throw updateError;
          }
        }
      }
      
      // Create new session if we don't have a valid ID
      // Use atomic check with ref to prevent race conditions
      if (!convexSessionIdRef.current && !isCreatingSessionRef.current) {
        // Set flag immediately to prevent concurrent calls
        isCreatingSessionRef.current = true;
        setIsCreatingSession(true);
        try {
          const created = await createSession({
            userId: undefined,
            version: 2,
            flowMap: session.flowMap,
            flowHistory: session.flowHistory || [],
            metadata: cleanMetadata,
          });
          
          const newId = created as any;
          setConvexSessionId(newId);
          convexSessionIdRef.current = newId;
          
          // Track last saved historySeq after creating session
          if (session.flowHistory && session.flowHistory.length > 0) {
            const sorted = [...session.flowHistory].sort((a, b) => a.historySeq - b.historySeq);
            lastSavedHistorySeqRef.current = sorted[sorted.length - 1]?.historySeq || null;
          }
          
          localStorage.setItem(`convex_session_${sessionId}`, newId);
          // Update URL to use the Convex ID
          window.history.replaceState({}, '', `/sessions/${newId}`);
        } finally {
          isCreatingSessionRef.current = false;
          setIsCreatingSession(false);
        }
      }
    } catch (error) {
      console.error('Error auto-saving session:', error);
      // Reset flag on error
      isCreatingSessionRef.current = false;
      setIsCreatingSession(false);
    }
  };

  // Handle navigation to home with save
  const handleGoHome = async () => {
    // Ensure everything is saved before navigating
    await flushAutoSave();
    router.push('/');
  };

  const [displayedItems, setDisplayedItems] = useState<Block[]>([]);
  const [variables, setVariables] = useState<Record<string, VariableStatus>>(() => {
    // Extract variables from flowHistory (V2)
    return extractVariablesFromHistory(sessionData);
  });
  const [pages, setPages] = useState<Record<string, any>>({});
  const [isWaitingForInput, setIsWaitingForInput] = useState(false);
  const [currentInput, setCurrentInput] = useState("");
  const [isAnimating, setIsAnimating] = useState(false);
  const [isDebugModalOpen, setIsDebugModalOpen] = useState(false);
  const [isEngineStatusOpen, setIsEngineStatusOpen] = useState(false);
  const [isFlowHistoryOpen, setIsFlowHistoryOpen] = useState(false);
  const [currentBackground, setCurrentBackground] = useState<{ color?: string; image?: string }>({});
  const [isResumingLoading, setIsResumingLoading] = useState(false);
  const textBlocksRef = useRef<(HTMLDivElement | null)[]>([]);
  const backgroundRefs = useRef<(HTMLDivElement | null)[]>([]);
  const singleLineInputRef = useRef<HTMLInputElement | null>(null);
  const suppressEnterUntilRef = useRef<number>(0);
  const dimmingLockUntilRef = useRef<number>(0);
  const animatingCountRef = useRef(0);
  const imageLayerARef = useRef<HTMLDivElement | null>(null);
  const imageLayerBRef = useRef<HTMLDivElement | null>(null);
  const activeImageLayerRef = useRef<'A' | 'B'>('A');
  const hasInitializedImageRef = useRef(false);
  const hasDisplayedFirstBlockRef = useRef(false);
  const animatedIndicesRef = useRef<Set<number>>(new Set());
  const pendingAdvanceRef = useRef(false);
  const autoAdvanceOnEnterRef = useRef(false);
  const waitingForVarsRef = useRef<Set<string>>(new Set());
  const contentWaitingVarsRef = useRef<Set<string>>(new Set());

  // Helper to convert FlowEngineV2Result to Player format
  const convertV2Result = (result: any, flowMap: any): { blocks: Block[]; nextNode: string | null; needsInput: boolean; waiting?: boolean; waitingOn?: string[] } => {
    // Guard against undefined/partial results
    if (!result) {
      return { blocks: [], nextNode: null, needsInput: false };
    }

    const blocks: Block[] = [];
    const historyEntry = result.historyEntry;

    if (historyEntry) {
      // Filter per Ultimate-Structure.md: processing blocks are not displayed
      if (historyEntry.status === 'processing') {
        return {
          blocks: [],
          nextNode: result.nextNodeKey ?? null,
          needsInput: !!result.needsInput,
          waiting: result.waiting,
          waitingOn: result.waitingOn,
        };
      }
      
      // Find block definition
      let blockDef = null as any;
      const nodes: any[] = flowMap?.nodes ? (Object.values(flowMap.nodes) as any[]) : [];
      for (const node of nodes) {
        const block = node?.blocks?.find?.((b: any) => b.key === historyEntry.blockKey);
        if (block) {
          blockDef = block;
          break;
        }
      }
      if (blockDef) {
        const displayBlock = historyEntryToDisplayBlock(historyEntry, blockDef, false);
        blocks.push(displayBlock);
      }
    }

    return {
      blocks,
      nextNode: result.nextNodeKey ?? null,
      needsInput: !!result.needsInput,
      waiting: result.waiting,
      waitingOn: result.waitingOn,
    };
  };

  const lockDimming = React.useCallback((duration = 1200) => {
    dimmingLockUntilRef.current = Date.now() + duration;
  }, []);

  // Load next block from flow engine (one at a time)
  const loadNextBlocks = React.useCallback(async () => {
    console.log('[loadNextBlocks] Called', {
      hasEngine: !!flowEngineRef.current,
      isLoading: isLoadingRef.current,
      stack: new Error().stack?.split('\n').slice(1, 4).map(l => l.trim()).join(' -> ')
    });
    
    if (!flowEngineRef.current || isLoadingRef.current) {
      console.log('[loadNextBlocks] Early return - no engine or already loading');
      return;
    }
    
    isLoadingRef.current = true;
    
    try {
      const finalize = () => {
        isLoadingRef.current = false;
        if (pendingAdvanceRef.current) {
          pendingAdvanceRef.current = false;
          // Use advanceOneVisible for batched advance through invisibles to first visible
          setTimeout(() => {
            if (!isLoadingRef.current && flowEngineRef.current) {
              advanceOneVisible();
            }
          }, 0);
        }
      };

      const result = await flowEngineRef.current.executeCurrentBlock();
      const convertedResult = convertV2Result(result, sessionData.flowMap);
      
      console.log('[loadNextBlocks] Got result', {
        blocksCount: convertedResult.blocks.length,
        blockType: convertedResult.blocks[0]?.type,
        needsInput: convertedResult.needsInput,
        nextNode: convertedResult.nextNode
      });
      
      if (convertedResult.waiting) {
        // Record variables we're waiting on and stop until they resolve
        waitingForVarsRef.current = new Set(convertedResult.waitingOn || []);
        finalize();
        return;
      }

      if (convertedResult.blocks.length > 0) {
        const block = convertedResult.blocks[0]; // Always single block now
        
        console.log('[loadNextBlocks] Adding block to displayedItems', {
          type: block.type,
          content: block.type === 'text' ? (block.content)?.substring(0, 50) : 'N/A'
        });
        
        // Add blocks that affect the rendered experience (visible content or background markers)
        const shouldDisplayBlock = isBlockVisible(block) || block.type === 'background';
        if (shouldDisplayBlock) {
          if (isBlockVisible(block)) {
            lockDimming();
          }
          // Update displayed items with single block
          setDisplayedItems(prev => {
            console.log('[loadNextBlocks] setDisplayedItems - current length:', prev.length, 'adding:', block.type);
            const newItems = [...prev, block];
            console.log('[loadNextBlocks] setDisplayedItems - new length:', newItems.length);
            return newItems;
          });
        } else {
          console.log('[loadNextBlocks] Skipping invisible non-display block:', block.type);
        }
        
        // Update variables from engine
        const sessionDoc = flowEngineRef.current.getSessionDocument();
        setVariables(extractVariablesFromHistory(sessionDoc));
        setSessionData(sessionDoc);
        
        // Auto-save session progress
        if (flowEngineRef.current) {
          const sessionToSave = flowEngineRef.current.getSessionDocument();
          scheduleAutoSave(sessionToSave);
        }
        
        // Handle input blocks - stop here and wait for input
        if (convertedResult.needsInput) {
          setIsWaitingForInput(true);
          finalize();
          // Suppress Enter key to prevent it from creating a newline in the new input
          suppressEnterUntilRef.current = Date.now() + 500;
          return; // Wait for user input
        }
        
        // For non-input blocks, ensure we're not waiting for input
        setIsWaitingForInput(false);
        
        // Check if this is the first visible block we've encountered
        const isVisible = isBlockVisible(block);
        const isFirstVisibleBlock = !hasDisplayedFirstBlockRef.current && isVisible;
        
        if (!isVisible) {
          // Invisible blocks (like background markers) still update state but should auto-advance
          // For first block auto-advance, queue the next advance
          if (!hasDisplayedFirstBlockRef.current) {
            pendingAdvanceRef.current = true;
          }
          finalize();
          return;
        } else if (isFirstVisibleBlock) {
          // This is the first visible block - display it and continue auto-advancing through invisibles
          hasDisplayedFirstBlockRef.current = true;
          // Queue auto-advance to continue through invisible blocks until next visible block or input
          pendingAdvanceRef.current = true;
          finalize();
          return;
        }
        
        // If user pressed Enter to advance, only auto-advance through invisible blocks (never skip visible ones)
        if (autoAdvanceOnEnterRef.current) {
          if (!isVisible) {
            finalize();
            pendingAdvanceRef.current = true;
            return;
          }
          // Stop auto-advance once we reach any visible block
          autoAdvanceOnEnterRef.current = false;
        }
        
        // For subsequent non-input blocks, stop here to wait for Enter key
        finalize();
        return;
      } 
      
      // Handle node transitions (no blocks returned means we finished current node)
      if (convertedResult.blocks.length === 0) {
        if (convertedResult.nextNode && convertedResult.nextNode !== null) {
          // Transition to next node - the engine already moved to the next node
          // Now load the first block of the new node immediately
          const nextResult = await flowEngineRef.current.executeCurrentBlock();
          const nextConvertedResult = convertV2Result(nextResult, sessionData.flowMap);
          if (nextConvertedResult.blocks.length > 0) {
            const block = nextConvertedResult.blocks[0];
            const shouldDisplayBlock = isBlockVisible(block) || block.type === 'background';
            if (shouldDisplayBlock) {
              if (isBlockVisible(block)) {
                lockDimming();
              }
              setDisplayedItems(prev => [...prev, block]);
            } else {
              console.log('[loadNextBlocks] Skipping invisible non-display block during node transition:', block.type);
            }
            
            const sessionDoc = flowEngineRef.current.getSessionDocument();
            setVariables(extractVariablesFromHistory(sessionDoc));
            setSessionData(sessionDoc);
            
            // Auto-save on transition
            const sessionToSave = flowEngineRef.current.getSessionDocument();
            scheduleAutoSave(sessionToSave);
            
            if (nextConvertedResult.needsInput) {
              setIsWaitingForInput(true);
              // Suppress Enter key when transitioning to input block
              suppressEnterUntilRef.current = Date.now() + 500;
            } else {
              // Ensure we're not waiting for input when transitioning to non-input block
              setIsWaitingForInput(false);
            }
          
          // If Enter-advance is active, only continue automatically if the next block is invisible
          if (autoAdvanceOnEnterRef.current && nextConvertedResult.blocks.length > 0) {
            const nextBlockVisible = isBlockVisible(nextConvertedResult.blocks[0]);
            if (!nextBlockVisible) {
              finalize();
              pendingAdvanceRef.current = true;
              return;
            }
            // Stop auto-advance at first visible block
            autoAdvanceOnEnterRef.current = false;
          }
          }
          finalize();
          return;
        } else if (convertedResult.nextNode === null) {
          // Flow ended
          console.log('Flow completed');
          finalize();
          return;
        }
      }
      
      finalize();
    } catch (error) {
      console.error('Flow execution error:', error);
      isLoadingRef.current = false;
    }
  }, [lockDimming]);

  // Advance until the next visible block (skips only invisible markers in one atomic run)
  const advanceOneVisible = React.useCallback(async () => {
    if (!flowEngineRef.current || isLoadingRef.current) return;
    isLoadingRef.current = true;
    try {
      let advanced = false;
      // Safety cap to avoid infinite loops
      for (let i = 0; i < 20 && !advanced; i++) {
        const result = await flowEngineRef.current.executeCurrentBlock();
        const convertedResult = convertV2Result(result, sessionData.flowMap);

        // Handle engine waiting state to avoid tight loops on pending deps
        if (convertedResult.waiting) {
          waitingForVarsRef.current = new Set(convertedResult.waitingOn || []);
          break;
        }
        
        if (convertedResult.blocks.length > 0) {
          const block = convertedResult.blocks[0];
          const visible = isBlockVisible(block);
          const shouldDisplayBlock = visible || block.type === 'background';

          // Only add blocks that influence the presentation (visible content or background markers)
          if (shouldDisplayBlock) {
            if (visible) {
              lockDimming();
            }
            setDisplayedItems(prev => [...prev, block]);
          }
          
          // Sync engine state
          const sessionDoc = flowEngineRef.current.getSessionDocument();
          setVariables(extractVariablesFromHistory(sessionDoc));
          setSessionData(sessionDoc);
          // Silent save
          const sessionToSave = flowEngineRef.current.getSessionDocument();
          scheduleAutoSave(sessionToSave);
          
          if (convertedResult.needsInput) {
            setIsWaitingForInput(true);
            break;
          }
          
          setIsWaitingForInput(false);
          const isFirstVisible = !hasDisplayedFirstBlockRef.current && visible;
          if (isFirstVisible) {
            hasDisplayedFirstBlockRef.current = true;
            advanced = true;
            break;
          }
          if (visible) {
            // We reached the next visible block for this keypress
            advanced = true;
            break;
          }
          // If invisible, continue loop to fetch next block
          continue;
        }
        // No blocks in this step; if there's a next node, loop will fetch its first block next
        if (convertedResult.nextNode === null) {
          break;
        }
      }
    } catch (e) {
      console.error('advanceOneVisible error:', e);
    } finally {
      isLoadingRef.current = false;
    }
  }, [lockDimming, sessionData.flowMap]);

  // Track if we've scrolled for resume to prevent scroll-to-top
  const hasScrolledForResumeRef = useRef(false);
  
  // Track if engine has been initialized to prevent re-initialization
  const hasInitializedRef = useRef(false);
  
  // Initialize engine on mount and restore displayed blocks if resuming
  useEffect(() => {
    console.log('[Init useEffect] Running', {
      hasEngine: !!flowEngineRef.current,
      hasInitialized: hasInitializedRef.current
    });
    
    if (!flowEngineRef.current && !hasInitializedRef.current) {
      console.log('[Init useEffect] Initializing engine');
      hasInitializedRef.current = true;
      
      // Initialize V2 engine
      const engine = new FlowEngineV2(
        sessionData,
        (entry) => {
          // History entry added callback
          const updatedSession = engine.getSessionDocument();
          setSessionData(updatedSession);
          scheduleAutoSave(updatedSession);
        },
        (entry) => {
          // History entry updated callback
          const updatedSession = engine.getSessionDocument();
          setSessionData(updatedSession);
          scheduleAutoSave(updatedSession);
        },
        processWithAIAction
      );
      
      flowEngineRef.current = engine;
      
      // If resuming (has in_progress history), restore displayed blocks
      const isResuming = sessionData.flowHistory.some(e => e.status === 'active' || e.status === 'pending');
      
      if (isResuming) {
        // Hide content while loading and scrolling
        setIsResumingLoading(true);
        
        // Replay blocks to restore the display (but keep hidden)
        const restored = getVisibleBlocksFromHistory(sessionData.flowHistory, sessionData.flowMap);
        const replayedBlocks = restored.map(({ historyEntry, block }) => 
          historyEntryToDisplayBlock(historyEntry, block)
        );
        setDisplayedItems(replayedBlocks);
        hasScrolledForResumeRef.current = true;
        
        // Wait for DOM to be ready, then scroll, then show content
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            setTimeout(() => {
              // Find the latest visible block in displayedItems
              let latestNonBgIndex = replayedBlocks.length - 1;
              while (latestNonBgIndex >= 0 && !isBlockVisible(replayedBlocks[latestNonBgIndex])) {
                latestNonBgIndex--;
              }
              
              if (latestNonBgIndex >= 0) {
                // Count how many visible blocks before this one
                let textBlockRefIndex = 0;
                for (let i = 0; i < latestNonBgIndex; i++) {
                  if (isBlockVisible(replayedBlocks[i])) {
                    textBlockRefIndex++;
                  }
                }
                
                // Scroll to the latest block immediately (no animation on resume)
                const latestElement = textBlocksRef.current[textBlockRefIndex];
                if (latestElement) {
                  // Use exact same scroll calculation as normal flow
                  const windowHeight = window.innerHeight;
                  const elementTop = latestElement.offsetTop;
                  const elementHeight = latestElement.offsetHeight;
                  
                  const currentItem = replayedBlocks[latestNonBgIndex];
                  let scrollTo;
                  
                  if (currentItem?.type === "heading") {
                    // For headings, scroll to show the heading at the top of viewport
                    scrollTo = elementTop;
                  } else {
                    // For other blocks, center in viewport - exact same formula
                    scrollTo = elementTop - (windowHeight / 2) + (elementHeight / 2);
                  }
                  
                  // Use GSAP ScrollToPlugin with instant scroll (same as normal flow uses for auto-scroll)
                  // Note: Normal flow uses duration 1, but we want instant for resume
                  gsap.to(window, {
                    scrollTo: scrollTo,
                    duration: 0,
                    ease: "none",
                    onComplete: () => {
                      // Verify scroll happened
                      const scrolledTo = window.scrollY;
                      const tolerance = 10;
                      if (Math.abs(scrolledTo - scrollTo) > tolerance) {
                        // Fallback: try direct scroll
                        window.scrollTo(0, scrollTo);
                      }
                    }
                  });
                  
                  // Small delay after scroll, then show content
                  setTimeout(() => {
                    setIsResumingLoading(false);
                  }, 100);
                } else {
                  // If element not found, show content anyway
                  setIsResumingLoading(false);
                }
              } else {
                setIsResumingLoading(false);
              }
            }, 100);
          });
        });
      } else {
        // New session, start from beginning (guard to avoid duplicate startups)
        if (!hasAutoStartedRef.current) {
          hasAutoStartedRef.current = true;
          console.log('[Init useEffect] New session - calling loadNextBlocks');
          // Defer to next tick to ensure engine ref is set
          setTimeout(() => {
            // eslint-disable-next-line @typescript-eslint/no-floating-promises
            loadNextBlocks();
          }, 0);
        }
      }
    }
    // Only run once on mount - remove sessionData and loadNextBlocks from deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Helper function to convert engine state variables to VariableStatus format
  // (No longer needed in V2, but kept for compatibility)
  const convertEngineVariables = (engineVariables: Record<string, VariableStatus>): Record<string, VariableStatus> => {
    return { ...engineVariables };
  };

  // Subscribe to AsyncAIService for variable updates (avoid resubscribing on every render)
  const variableSubscriptionsRef = useRef<Map<string, () => void>>(new Map());
  useEffect(() => {
    const currentKeys = Object.keys(variables || {});

    // Subscribe to newly seen keys
    currentKeys.forEach((variableName) => {
      if (!variableSubscriptionsRef.current.has(variableName)) {
        console.log('[Player] Setting up subscription for', variableName);
        const unsubscribe = asyncAIService.subscribeToVariable(variableName, (status) => {
          console.log('[Player] Received variable update for', variableName, ':', status);
          setVariables((prev) => {
            const prevStatus = prev[variableName];
            // Avoid unnecessary state updates
            if (
              prevStatus &&
              prevStatus.status === status.status &&
              prevStatus.value === status.value
            ) {
              console.log('[Player] Skipping update for', variableName, '- no change');
              return prev;
            }
            console.log('[Player] Updating variable', variableName, 'from', prevStatus, 'to', status);
            return {
              ...prev,
              [variableName]: status,
            };
          });

          // If we were waiting on this variable, check and resume
          if (waitingForVarsRef.current.has(variableName) && (status.status === 'ready' || status.status === 'error')) {
            waitingForVarsRef.current.delete(variableName);
            if (waitingForVarsRef.current.size === 0 && !isLoadingRef.current && flowEngineRef.current) {
              // Resume execution automatically - use advanceOneVisible to batch through any invisibles
              setTimeout(() => {
                if (!isLoadingRef.current && flowEngineRef.current) {
                  advanceOneVisible();
                }
              }, 0);
            }
          }

          // Clear UI content-wait tracking (no auto-advance)
          if (contentWaitingVarsRef.current.has(variableName) && (status.status === 'ready' || status.status === 'error')) {
            contentWaitingVarsRef.current.delete(variableName);
          }
        });
        variableSubscriptionsRef.current.set(variableName, unsubscribe);
      }
    });

    // Unsubscribe removed keys
    for (const [name, unsubscribe] of Array.from(variableSubscriptionsRef.current.entries())) {
      if (!currentKeys.includes(name)) {
        unsubscribe();
        variableSubscriptionsRef.current.delete(name);
      }
    }

    return () => {
      // Do not clear all subscriptions on every render; only on unmount
      // Cleanup handled above when keys are removed
    };
  }, [Object.keys(variables || {}).join('|')]);

  const setAnimatingTrue = () => {
    animatingCountRef.current += 1;
    if (animatingCountRef.current === 1) {
      setIsAnimating(true);
    }
  };

  const setAnimatingComplete = () => {
    animatingCountRef.current = Math.max(0, animatingCountRef.current - 1);
    if (animatingCountRef.current === 0) {
      setIsAnimating(false);
    }
  };


  // Sync pages with engine periodically; variable updates come via subscriptions and flow actions
  useEffect(() => {
    if (!flowEngineRef.current) return;
    const updatePages = () => {
      const sessionDoc = flowEngineRef.current?.getSessionDocument();
      // Pages are stored in metadata in V2 if needed
      // For now, pages are empty in V2
    };
    updatePages();
    const interval = setInterval(updatePages, 1000);
    return () => clearInterval(interval);
  }, [displayedItems]);


  const processBulletPointsData = (rawInput: string, dataFormat: "text" | "array" | "kv" = "text") => {
    try {
      // Parse the Draft.js content to get plain text
      const rawContent = JSON.parse(rawInput);
      const contentState = convertFromRaw(rawContent);
      const plainText = contentState.getPlainText();
      
      if (dataFormat === "text") {
        return plainText;
      }
      
      // Split into lines and filter empty ones
      const lines = plainText.split('\n').filter((line: string) => line.trim() !== '');
      
      if (dataFormat === "array") {
        return lines;
      } else if (dataFormat === "kv") {
        // Convert to key-value objects with empty values for now
        return lines.map((line: string) => ({ key: line, value: "" }));
      }
      
      return plainText;
    } catch {
      // If parsing fails, fall back to text format
      return rawInput;
    }
  };

  useEffect(() => {
    const handleKeyPress = async (event: KeyboardEvent) => {
      if (event.key === "1") {
        setIsDebugModalOpen(true);
        return;
      }
      if (event.key === "2") {
        setIsEngineStatusOpen(true);
        return;
      }
      if (event.key === "3") {
        setIsFlowHistoryOpen(true);
        return;
      }
      if (event.key === "4") {
        // Gather AI requests (actual prompts and responses) from flowHistory
        const sessionDoc = flowEngineRef.current?.getSessionDocument();
        if (sessionDoc) {
          const aiEntries = (sessionDoc.flowHistory || []).filter(e => e.type === 'ai-process' || e.type === 'ai-branch');
          const formatted = aiEntries.map((e, idx) => {
            const prompt = (e.displaySnapshot as any)?.prompt || '';
            const response = (e.displaySnapshot as any)?.response;
            let responseFormatted: any = response;
            // Pretty-format JSON responses when possible
            if (typeof response === 'string') {
              try {
                const parsed = JSON.parse(response);
                responseFormatted = parsed;
              } catch {}
            }
            return {
              index: idx + 1,
              blockKey: e.blockKey,
              status: e.status,
              model: e.aiMetadata?.model,
              temperature: e.aiMetadata?.temperature,
              prompt,
              response: responseFormatted,
            };
          });
          setAIRequestsData({ count: formatted.length, requests: formatted });
          setIsAIRequestsOpen(true);
        }
        return;
      }
      
      if (event.key === "Enter") {
        if (isWaitingForInput) {
          // Only submit on Command+Enter (Mac) or Ctrl+Enter (Windows/Linux)
          if (event.metaKey || event.ctrlKey) {
            event.preventDefault();
            event.stopPropagation();
            
            // Get current input block from displayed items
            const lastItem = displayedItems[displayedItems.length - 1];
            
            if (lastItem?.type === "text-input") {
              console.log('[Player] Text-input completed, processing data:', currentInput);
              // Process the input data based on format
              const processedData = processBulletPointsData(currentInput, lastItem.dataFormat);
              console.log('[Player] Processed data:', processedData);
              
                // Save to flow engine
                if (flowEngineRef.current) {
                  console.log('[Player] FlowEngine instance:', flowEngineRef.current);
                  console.log('[Player] Completing input block with data:', processedData);
                  
                  try {
                    // Complete input block using V2 API
                    const sessionDoc = flowEngineRef.current.getSessionDocument();
                    const lastEntry = sessionDoc.flowHistory
                      .filter(e => e.status === 'active' || e.status === 'pending')
                      .sort((a, b) => b.historySeq - a.historySeq)[0];
                    
                    console.log('[Player] Finding in_progress entry for input completion:', {
                      lastEntry: lastEntry ? {
                        blockKey: lastEntry.blockKey,
                        type: lastEntry.type,
                        historySeq: lastEntry.historySeq,
                      } : null,
                      allInProgressEntries: sessionDoc.flowHistory
                        .filter(e => e.status === 'active' || e.status === 'pending')
                        .map(e => ({ blockKey: e.blockKey, type: e.type, historySeq: e.historySeq })),
                    });
                    
                    if (lastEntry) {
                      await flowEngineRef.current.completeInputBlock(lastEntry.blockKey, processedData);
                    } else {
                      console.warn('[Player] No in_progress entry found for input completion');
                    }
                    console.log('[Player] Input completed successfully');
                  } catch (error) {
                    console.error('[Player] Error completing input:', error);
                  }
                  
                  // Update variables state immediately after setting
                  const sessionDoc = flowEngineRef.current.getSessionDocument();
                  const extractedVars = extractVariablesFromHistory(sessionDoc);
                  console.log('[Player] After completeInputBlock - extracted variables:', extractedVars);
                  console.log('[Player] FlowHistory entries:', sessionDoc.flowHistory.map(e => ({
                    blockKey: e.blockKey,
                    status: e.status,
                    dataItems: e.data?.map(d => ({ 'data-id': (d as any)['data-id'] || (d as any).name, value: d.value }))
                  })));
                  
                  // IMPORTANT: Update variables BEFORE clearing input state
                  // This ensures the component has the variable data when it re-renders
                  setVariables(extractedVars);
                  setSessionData(sessionDoc);
                  
                  // Use setTimeout to ensure variables state update is processed before clearing input
                  setTimeout(() => {
                    // Continue flow after input - make this instant
                    setIsWaitingForInput(false);
                    setCurrentInput("");
                    
                    console.log('[Player] About to advance to next visible block');
                    // Advance in one atomic run to the next visible block after input submit
                    isLoadingRef.current = false; // ensure clean state for the next call
                    advanceOneVisible();
                  }, 0);
                }
            }
          }
        } else {
          // Handle non-input Enter key - mark display block complete and advance
          if (flowEngineRef.current && !isWaitingForInput) {
            // Prevent default to avoid Enter affecting newly focused input
            event.preventDefault();
            event.stopPropagation();
            
            // Mark current active display block as complete
            const sessionDoc = flowEngineRef.current.getSessionDocument();
            const lastActiveDisplay = sessionDoc.flowHistory
              .filter(e => e.status === 'active' && (e.type === 'heading' || e.type === 'text' || e.type === 'card-stack' || e.type === 'page'))
              .sort((a, b) => b.historySeq - a.historySeq)[0];
            
            if (lastActiveDisplay) {
              // Mark display block as complete
              await flowEngineRef.current.markDisplayBlockComplete(lastActiveDisplay.blockKey);
              // Update state
              const updatedSession = flowEngineRef.current.getSessionDocument();
              setVariables(extractVariablesFromHistory(updatedSession));
              setSessionData(updatedSession);
            }
            
            if (!isLoadingRef.current) {
              advanceOneVisible();
            }
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyPress as any);
    return () => window.removeEventListener("keydown", handleKeyPress as any);
  }, [isWaitingForInput, currentInput, displayedItems, loadNextBlocks]);


  // Auto-focus input when waiting for input
  useEffect(() => {
    if (isWaitingForInput) {
      // Draft.js will handle focus automatically when component mounts
    }
  }, [isWaitingForInput]);

  // Initial load handled by useEffect with flowEngineRef initialization

  // Scroll to top on page load/reload (only for new sessions, not resumes)
  useEffect(() => {
    // Check if we're resuming - if so, don't reset scroll
    const isResuming = sessionData.flowHistory.some(e => e.status === 'active' || e.status === 'pending');
    
    if (!isResuming && !hasScrolledForResumeRef.current) {
    // Use GSAP for more reliable scrolling
    gsap.to(window, {
      scrollTo: 0,
      duration: 0,
      ease: "none"
    });
    
    // Also use setTimeout as backup
    setTimeout(() => {
        if (!hasScrolledForResumeRef.current) {
      gsap.to(window, {
        scrollTo: 0,
        duration: 0,
        ease: "none"
      });
        }
    }, 100);
    }
  }, [sessionData]);

  // Render AI Requests Modal
  // Lazy import at top of file, component already exists
  // @ts-ignore
  

  useEffect(() => {
    console.log('[Animation useEffect] displayedItems changed', {
      count: displayedItems.length,
      types: displayedItems.map(b => b.type)
    });
    
    if (displayedItems.length > 0) {
      // Find the latest visible block
      let latestIndex = displayedItems.length - 1;
      while (latestIndex >= 0 && !isBlockVisible(displayedItems[latestIndex])) {
        latestIndex -= 1;
      }
      
      if (latestIndex < 0) return;
      
      // Map displayedItems index to textBlocksRef index
      let textBlockIndex = 0;
      for (let i = 0; i < latestIndex; i++) {
        if (isBlockVisible(displayedItems[i])) {
          textBlockIndex += 1;
        }
      }
      
      const latestElement = textBlocksRef.current[textBlockIndex];
      
      if (latestElement) {
        // Determine if latest block depends on pending variables; if so, show placeholder (opacity 0) and wait
        const latestItem = displayedItems[latestIndex];
        const pendingDeps: string[] = [];
        const addIfPending = (name?: string) => {
          if (!name) return;
          const st = variables[name];
          if (st && st.status === 'pending' && !pendingDeps.includes(name)) pendingDeps.push(name);
        };
        if (latestItem?.type === 'text') {
          addIfPending((latestItem as any).data);
          const content = (latestItem as any).content;
          if (typeof content === 'string') {
            const matches = content.match(/\$\{([^}]+)\}/g) || [];
            for (const m of matches) {
              const root = m.slice(2, -1).trim().split('.')[0];
              addIfPending(root);
            }
          }
        } else if (latestItem?.type === 'heading') {
          ['topText','mainText'].forEach((k) => {
            const val = (latestItem as any)[k];
            if (typeof val === 'string') {
              const matches = val.match(/\$\{([^}]+)\}/g) || [];
              for (const m of matches) {
                const root = m.slice(2, -1).trim().split('.')[0];
                addIfPending(root);
              }
            }
          });
        } else if (latestItem?.type === 'card-stack' || latestItem?.type === 'select-card-stack') {
          addIfPending((latestItem as any).data);
        } else if (latestItem?.type === 'page') {
          ['title','content'].forEach((k) => {
            const val = (latestItem as any)[k];
            if (typeof val === 'string') {
              const matches = val.match(/\$\{([^}]+)\}/g) || [];
              for (const m of matches) {
                const root = m.slice(2, -1).trim().split('.')[0];
                addIfPending(root);
              }
            }
          });
        }

        if (pendingDeps.length > 0) {
          // Debug: log why we're waiting
          try {
            const depStates = pendingDeps.map(name => ({ name, status: variables[name]?.status, valuePreview: typeof variables[name]?.value === 'string' ? variables[name]?.value?.slice(0, 60) : typeof variables[name]?.value }));
            console.log('[Player] Pending deps for latest block:', depStates);
          } catch {}
          // Hide content until variables are ready and remember to resume (UI-only, do not auto-advance)
          contentWaitingVarsRef.current = new Set(pendingDeps);
          if (!animatedIndicesRef.current.has(latestIndex) && latestElement.getAttribute('data-animated') !== '1') {
            gsap.set(latestElement, { opacity: 0 });
          }
          return;
        }

        // Animate the new block only once (avoid StrictMode double-run)
        if (animatedIndicesRef.current.has(latestIndex) || latestElement.getAttribute('data-animated') === '1') {
          // Ensure visible state in case a previous setup hid it
          gsap.set(latestElement, { opacity: 1 });
          return;
        }
        animatedIndicesRef.current.add(latestIndex);

        const currentItem = displayedItems[latestIndex];
        
        if (currentItem?.type === "text" || currentItem?.type === "heading") {
          setIsAnimating(true);
          // Ensure container is visible before animating words (avoids flicker)
          gsap.set(latestElement, { opacity: 1 });
          const split = new SplitText(latestElement, { type: "words" });
          const words = split.words;
          gsap.set(words, { opacity: 0, y: 50 });
          setTimeout(() => {
            gsap.to(words, {
              opacity: 1,
              y: 0,
              duration: 1.2,
              stagger: 0.015,
              ease: "power2.out",
              onComplete: () => {
                latestElement.setAttribute('data-animated', '1');
                setAnimatingComplete();
              }
            });
          }, 200);
        } else if (currentItem?.type === "text-input" || currentItem?.type === "select-card-stack") {
          setAnimatingTrue();
          const promptElement = latestElement.querySelector('.prompt-text');
          if (promptElement) {
            const split = new SplitText(promptElement, { type: "words" });
            const words = split.words;
            gsap.set(words, { opacity: 0, y: 50 });
            gsap.to(words, {
              opacity: 1,
              y: 0,
              duration: 1.2,
              stagger: 0.01,
              ease: "power2.out",
              onComplete: () => {
                latestElement.setAttribute('data-animated', '1');
                setAnimatingComplete();
              }
            });
          } else {
            setAnimatingComplete();
          }
          gsap.set(latestElement, { opacity: 1 });
        }

        // Auto-scroll to center the latest text (only after content is ready)
        let nonBgBlockCount = 0;
        for (let i = 0; i < latestIndex; i++) {
          if (isBlockVisible(displayedItems[i])) {
            nonBgBlockCount += 1;
          }
        }
        
        if (nonBgBlockCount > 0) {
          const windowHeight = window.innerHeight;
          const elementTop = latestElement.offsetTop;
          const elementHeight = latestElement.offsetHeight;
          let scrollTo;
          if (currentItem?.type === "heading") {
            scrollTo = elementTop;
          } else {
            scrollTo = elementTop - (windowHeight / 2) + (elementHeight / 2);
          }
          gsap.to(window, {
            scrollTo: scrollTo,
            duration: 1,
            ease: "power2.inOut"
          });
        }
      }
    }
  }, [displayedItems, Object.keys(variables || {}).join('|')]);

  // Handle opacity animations for blocks (dim true/false)
  useLayoutEffect(() => {
    const updateOpacity = () => {
      if (displayedItems.length === 0) return;

      // Find the latest visible block and its textBlocksRef index
      let latestNonBgIndex = displayedItems.length - 1;
      while (latestNonBgIndex >= 0 && !isBlockVisible(displayedItems[latestNonBgIndex])) {
        latestNonBgIndex -= 1;
      }
      
      if (latestNonBgIndex < 0) return;
      
      // Map displayedItems index to textBlocksRef index (skip invisible blocks)
      let textBlockRefIndex = 0;
      for (let i = 0; i < latestNonBgIndex; i++) {
        if (isBlockVisible(displayedItems[i])) {
          textBlockRefIndex += 1;
        }
      }
      
      const latestElement = textBlocksRef.current[textBlockRefIndex];
      if (!latestElement) return;

      const windowHeight = window.innerHeight;
      const latestRect = latestElement.getBoundingClientRect();
      const latestTop = latestRect.top;

      // Check if reference block is above 50vh (relative to viewport)
      const isReferenceAbove50vh = latestTop < windowHeight * 0.5;
      const isDimmingLocked = Date.now() < dimmingLockUntilRef.current;
      const shouldDim = isDimmingLocked || isReferenceAbove50vh;

      textBlocksRef.current.forEach((element, index) => {
        if (!element) return;
        
        if (shouldDim) {
          // If reference block is above 50vh, latest block is full opacity, others are 40%
          const targetOpacity = index === textBlockRefIndex ? 1 : 0.4;
          gsap.to(element, {
            opacity: targetOpacity,
            duration: 0.2,
            ease: "power1.inOut",
            overwrite: "auto"
          });
        } else {
          // Otherwise, make everything full opacity
          gsap.to(element, {
            opacity: 1,
            duration: 0.5,
            ease: "power2.out",
            overwrite: "auto"
          });
        }
      });
    };

    const handleScroll = () => updateOpacity();
    updateOpacity();
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, [displayedItems, isAnimating]);

  // Handle background changes based on scroll position
  useLayoutEffect(() => {
    const updateBackground = () => {
      const viewportCenterY = window.innerHeight * 0.5;
      
      // Find the last background marker that we've scrolled past
      let activeBackground: { color?: string; image?: string } = {};
      
      // Iterate through displayedItems to find background blocks
      displayedItems.forEach((item, index) => {
        if (item.type !== "background") return;
        
        const element = backgroundRefs.current[index];
        if (!element) return;
        
        const rect = element.getBoundingClientRect();
        const elementCenterY = rect.top + rect.height / 2;
        
        // If the marker's center is above the viewport center (halfway screen), use this background
        if (elementCenterY <= viewportCenterY) {
          // Use item properties directly instead of data attributes
          if (item.color || item.image) {
            activeBackground = { 
              color: item.color || undefined, 
              image: item.image || undefined 
            };
          }
        }
      });
      
      // Update background only if it actually changes
      // Use functional setState to avoid stale closures and prevent update loops
      if (activeBackground.color || activeBackground.image) {
        setCurrentBackground(prev => {
          const nextColor = activeBackground.color || undefined;
          const nextImage = activeBackground.image || undefined;
          const isSame = (prev.color || "") === (nextColor || "") && (prev.image || "") === (nextImage || "");
          return isSame ? prev : { color: nextColor, image: nextImage };
        });
      } else if (displayedItems.length > 0) {
        // If no background found, check if first item is a background (for initial state)
        const firstItem = displayedItems[0];
        if (firstItem?.type === "background" && (firstItem.color || firstItem.image)) {
          setCurrentBackground(prev => {
            const nextColor = firstItem.color || undefined;
            const nextImage = firstItem.image || undefined;
            const isSame = (prev.color || "") === (nextColor || "") && (prev.image || "") === (nextImage || "");
            return isSame ? prev : { color: nextColor, image: nextImage };
          });
        }
      }
    };

    const handleScroll = () => updateBackground();
    // Small delay to ensure refs are set
    setTimeout(updateBackground, 100);
    updateBackground();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [displayedItems]);

  const renderBlock = (item: Block, index: number) => {
    const isActive = isWaitingForInput && index === displayedItems.length - 1;
    
    // Check if this is a historical block (restored from history, not current execution)
    // Historical blocks are marked with _isHistorical flag when restored from history
    // Current blocks added during execution don't have this flag
    const isHistorical = !!(item as any)._isHistorical;
    if (process.env.NODE_ENV !== 'production') {
      console.log('[Player:renderBlock]', {
        index,
        type: (item as any).type,
        key: (item as any).key,
        isActive,
        isHistorical,
        hasRenderedContent: !!(item as any).renderedContent,
        hasResponse: !!(item as any).response,
        'data-id': (item as any)['data-id'],
        'data-id-read': (item as any)['data-id-read'],
      });
    }
    
    switch (item.type) {
      case "text": {
        // For historical blocks, use renderedContent from displaySnapshot
        // For current blocks, use content or read from variables
        const textContent = isHistorical && (item as any).renderedContent !== undefined
          ? (item as any).renderedContent
          : item.content;
        const textDataIdRead = (item as any)['data-id-read'];
        return <TextBlock content={textContent} data={isHistorical ? undefined : textDataIdRead} variables={isHistorical ? undefined : variables} textColor={textColor} />;
      }
      case "heading":
        return <HeadingBlock topText={item.topText!} mainText={item.mainText!} variables={variables} textColor={textColor} />;
      case "text-input": {
        // For historical blocks, prioritize response from displaySnapshot
        // For current blocks, use value from variables or response prop
        const dataId = (item as any)['data-id'];
        const textInputValue = isActive
          ? currentInput
          : (
              isHistorical && (item as any).response !== undefined
                ? (item as any).response
                : (
                    (variables[dataId!]?.value as any)
                    ?? ((item as any).response as any)
                    ?? ""
                  )
            );
        return (
          <TextInputBlock
            prompt={item.prompt!}
            inputType={item.inputType!}
            data={dataId!}
            value={textInputValue}
            onChange={setCurrentInput}
            isActive={isActive}
            suppressUntilTs={suppressEnterUntilRef.current}
            variables={isHistorical ? undefined : variables}
            textColor={textColor}
          />
        );
      }
      case "card-stack": {
        // For historical blocks, use data from displaySnapshot
        // For current blocks, read from variables
        const cardData = isHistorical && (item as any).data !== undefined
          ? (item as any).data
          : undefined;
        const cardDataIdRead = (item as any)['data-id-read'];
        const cardDataVariable = isHistorical ? undefined : cardDataIdRead;
        return <CardStackBlock data={cardDataVariable} cards={cardData} variables={isHistorical ? undefined : variables} topText={item.topText} bottomText={item.bottomText} />;
      }
      case "select-card-stack": {
        const selectDataIdRead = (item as any)['data-id-read'];
        return (
          <SelectCardStackBlock 
            prompt={item.prompt}
            data={selectDataIdRead} 
            cards={(item as any).cards}
            variables={variables} 
            topText={item.topText} 
            bottomText={item.bottomText}
            selectType={item.selectType}
            limit={item.limit}
            onSubmit={async (selected) => {
              // Get data-id for storing selected cards
              const dataId = (item as any)['data-id'];
              if (dataId && flowEngineRef.current) {
                // Complete the select-card-stack input block
                const sessionDoc = flowEngineRef.current.getSessionDocument();
                const lastEntry = sessionDoc.flowHistory
                  .filter(e => e.status === 'active' && e.type === 'select-card-stack')
                  .sort((a, b) => b.historySeq - a.historySeq)[0];
                
                if (lastEntry) {
                  // Pass selected cards as JSON string - flowEngineV2 will format according to dataFormat
                  const selectedJson = JSON.stringify(selected);
                  await flowEngineRef.current.completeInputBlock(lastEntry.blockKey, selectedJson);
                }
                
                const updatedSessionDoc = flowEngineRef.current.getSessionDocument();
                setVariables(extractVariablesFromHistory(updatedSessionDoc));
                setSessionData(updatedSessionDoc);
                
                // Clear waiting state and advance to next block
                setIsWaitingForInput(false);
                isLoadingRef.current = false; // Ensure clean state
                
                // Continue flow to the next visible block immediately after submit
                await advanceOneVisible();
              }
            }}
          />
        );
      }
      case "background":
        // Background blocks are handled separately in the map, so this shouldn't be called
        return null;
      default:
        return null;
    }
  };

  // Calculate best text color based on background
  const textColor = useMemo(() => {
    if (currentBackground.color) {
      return getContrastColor(currentBackground.color);
    } else if (currentBackground.image) {
      // For images, default to white (can be improved with image analysis later)
      return 'white';
    }
    return 'black'; // Default fallback
  }, [currentBackground.color, currentBackground.image]);

  // Build background style with smooth transitions
  const backgroundStyle: React.CSSProperties = {
    transition: 'background-color 0.8s ease',
    minHeight: '100vh',
  };
  
  if (currentBackground.color) {
    backgroundStyle.backgroundColor = currentBackground.color;
  } else if (!currentBackground.image) {
    // Default fallback if no color or image is set
    backgroundStyle.backgroundColor = 'rgb(250 250 250)'; // zinc-50
  }

  // Cross-fade background images using two fixed layers
  useEffect(() => {
    const imageUrl = currentBackground.image;
    const layerA = imageLayerARef.current;
    const layerB = imageLayerBRef.current;
    if (!layerA || !layerB) return;

    const duration = 0.8;

    // If no image, fade out both layers (reveals color background)
    if (!imageUrl) {
      gsap.to([layerA, layerB], { opacity: 0, duration, ease: 'power2.out', overwrite: 'auto' });
      return;
    }

    // Ensure image path starts with / for Next.js public folder
    const normalizedImageUrl = imageUrl.startsWith('/') ? imageUrl : `/${imageUrl}`;

    const currentActive = activeImageLayerRef.current;
    const incoming = currentActive === 'A' ? layerB : layerA;
    const outgoing = currentActive === 'A' ? layerA : layerB;

    // Prepare incoming layer
    incoming.style.backgroundImage = `url(${normalizedImageUrl})`;
    incoming.style.backgroundSize = 'cover';
    incoming.style.backgroundPosition = 'center';
    incoming.style.backgroundRepeat = 'no-repeat';
    gsap.set(incoming, { opacity: 0 });

    // First-time init: just fade in without cross-fading
    if (!hasInitializedImageRef.current) {
      gsap.set(outgoing, { opacity: 0 });
      gsap.to(incoming, { opacity: 1, duration, ease: 'power2.out', overwrite: 'auto' });
      activeImageLayerRef.current = currentActive === 'A' ? 'B' : 'A';
      hasInitializedImageRef.current = true;
      return;
    }

    // Cross-fade between layers
    gsap.to(outgoing, { opacity: 0, duration, ease: 'power2.out', overwrite: 'auto' });
    gsap.to(incoming, { opacity: 1, duration, ease: 'power2.out', overwrite: 'auto' });
    activeImageLayerRef.current = currentActive === 'A' ? 'B' : 'A';
  }, [currentBackground.image]);

  return (
    <div 
      className="font-sans relative"
      style={backgroundStyle}
    >
      {/* Loading overlay for resume */}
      {isResumingLoading && (
        <div className="fixed inset-0 z-50 bg-zinc-50 dark:bg-black" />
      )}
      {/* Image layers for cross-fade (fixed to emulate background-attachment: fixed) */}
      <div
        ref={imageLayerARef}
        className="pointer-events-none fixed inset-0 z-0"
        style={{ backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat', opacity: 0 }}
        aria-hidden="true"
      />
      <div
        ref={imageLayerBRef}
        className="pointer-events-none fixed inset-0 z-0"
        style={{ backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat', opacity: 0 }}
        aria-hidden="true"
      />

      <main className="relative z-10 w-full px-8">
        <div className={`flex flex-col ${displayedItems.length > 1 ? 'pb-[50vh]' : ''}`}>
          {displayedItems.map((item, index) => {
            if (item.type === "background") {
              // Background blocks are rendered as invisible markers without spacing
              return (
                <BackgroundBlock
                  key={((item as any).key ? `${(item as any).key}-${index}` : `bg-${index}`)}
                  ref={el => { backgroundRefs.current[index] = el; }}
                  color={item.color}
                  image={item.image}
                />
              );
            }
            // Add gap before non-background blocks (except the first one)
            const isFirstNonBgBlock = index === 0 || displayedItems.slice(0, index).every(item => !isBlockVisible(item));
            return (
              <div
                key={((item as any).key ? `${(item as any).key}-${index}` : `blk-${index}`)}
                ref={el => { 
                  // Map displayedItems index to textBlocksRef index (skip invisible blocks)
                  let textBlockIndex = 0;
                  for (let i = 0; i < index; i++) {
                    if (isBlockVisible(displayedItems[i])) {
                      textBlockIndex += 1;
                    }
                  }
                  textBlocksRef.current[textBlockIndex] = el;
                }}
                className={`text-3xl whitespace-normal break-normal font-serif ${!isFirstNonBgBlock ? 'mt-16' : ''}`}
                style={{ color: textColor === 'white' ? '#ffffff' : '#1f2937', transition: 'color 0.3s ease' }}
              >
                {renderBlock(item, index)}
              </div>
            );
          })}
        </div>
      </main>
      
      {/* Fixed Enter indicator */}
      {flowEngineRef.current && (
        <div className="fixed bottom-6 right-6 text-xs text-gray-400 dark:text-gray-500 font-inter">
          {isWaitingForInput ? "⌘+Enter" : "Enter"}
        </div>
      )}

      {/* Home button */}
      <button
        onClick={handleGoHome}
        className="fixed top-6 left-6 z-50 px-4 py-2 bg-white/10 dark:bg-white/5 hover:bg-white/20 dark:hover:bg-white/10 backdrop-blur-sm border border-white/20 dark:border-white/10 rounded-lg text-sm font-inter text-gray-700 dark:text-gray-300 transition-colors cursor-pointer"
        style={{ zIndex: 9999 }}
      >
        Stom
      </button>

      {/* Pages Sidebar */}
      <PagesSidebar 
        pages={pages}
        onPageUpdate={(pageId, content) => {
          if (flowEngineRef.current) {
            const updatedPages = { ...pages };
            if (updatedPages[pageId]) {
              updatedPages[pageId] = {
                ...updatedPages[pageId],
                content,
                metadata: {
                  ...updatedPages[pageId].metadata,
                  updated: Date.now(),
                },
              };
              setPages(updatedPages);
              // Pages are stored in metadata in V2 if needed
            }
          }
        }}
        textColor={textColor}
      />
      
      {/* Debug Modal */}
      <DebugModal 
        isOpen={isDebugModalOpen}
        onClose={() => setIsDebugModalOpen(false)}
        data={variables}
      />

      {/* AI Requests Modal (key '4') */}
      <DebugModal
        isOpen={isAIRequestsOpen}
        onClose={() => setIsAIRequestsOpen(false)}
        data={aiRequestsData}
      />

      {/* Engine Status Modal */}
      <EngineStatusModal
        isOpen={isEngineStatusOpen}
        onClose={() => setIsEngineStatusOpen(false)}
        status={(() => {
          const sessionDoc = flowEngineRef.current?.getSessionDocument();
          const engineInternalState = flowEngineRef.current?.getState();
          const waitingOn = Array.from(waitingForVarsRef.current || new Set());
          
          return {
            currentNode: engineInternalState?.currentNodeKey || sessionDoc?.flowMap.start,
            currentNodeBlockIndex: engineInternalState?.currentBlockIndex,
            callStack: engineInternalState?.callStack || [],
            loopStates: Object.fromEntries(
              Object.entries(engineInternalState?.loopStates || {}).map(([key, value]) => [
                key,
                { iterations: value.iterations, targetNode: value.targetNodeKey }
              ])
            ) || {},
            variables: engineInternalState?.variables || {},
            waitingOn,
            nodes: sessionDoc?.flowMap.nodes || {},
            startNode: sessionDoc?.flowMap.start,
            flowHistory: sessionDoc?.flowHistory || [],
          };
        })()}
      />

      {/* Flow History Modal */}
      <FlowHistoryModal
        isOpen={isFlowHistoryOpen}
        onClose={() => setIsFlowHistoryOpen(false)}
        flowHistory={flowEngineRef.current?.getSessionDocument()?.flowHistory || []}
      />
    </div>
  );
}
