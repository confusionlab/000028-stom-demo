"use client";

import React, { useState, useCallback, useMemo, useEffect, useRef } from "react";
import ReactFlow, {
  Node,
  Edge,
  Background,
  Controls,
  MiniMap,
  Connection,
  addEdge,
  useNodesState,
  useEdgesState,
  Panel,
  NodeTypes,
  EdgeTypes,
  useReactFlow,
} from "reactflow";
import "reactflow/dist/style.css";
import FlowEditorNode from "../../components/FlowEditorNode";
import FlowEditorSidebar from "../../components/FlowEditorSidebar";
import CustomEdge from "../../components/CustomEdge";
import { SessionData, SessionDocument, Transition } from "@/types/schemas";
import { validateSessionData } from "@/types/validation";

/**
 * Convert V2 SessionDocument to V1 SessionData format for editor compatibility
 * BUT: Keep node keys in transitions (don't convert to displayNames)
 * We'll map them when creating edges
 */
function convertV2ToV1ForEditor(sessionDoc: SessionDocument): SessionData {
  // Map node keys to IDs (use displayName if available, otherwise use key)
  const nodes: Record<string, any> = {};
  const nodeKeyToIdMap = new Map<string, string>();
  const nodeIdToKeyMap = new Map<string, string>(); // Reverse mapping for edge creation
  
  // First pass: create mapping from keys to IDs
  for (const [nodeKey, nodeDef] of Object.entries(sessionDoc.flowMap.nodes)) {
    const nodeId = nodeDef.displayName || nodeKey;
    nodeKeyToIdMap.set(nodeKey, nodeId);
    nodeIdToKeyMap.set(nodeId, nodeKey);
  }
  
  // Second pass: convert nodes but KEEP node keys in transitions
  for (const [nodeKey, nodeDef] of Object.entries(sessionDoc.flowMap.nodes)) {
    const nodeId = nodeKeyToIdMap.get(nodeKey)!;
    
    // Convert blocks back to V1 format (remove key, displayName)
    const blocks = nodeDef.blocks.map(block => {
      const { key, displayName, dataDefs, exports, schemaVersion, ...blockRest } = block as any;
      return blockRest;
    });
    
    // Keep transitions as-is (use node keys, not displayNames)
    // This allows the editor to work with node keys directly
    let next: any = { ...nodeDef.next };
    
    nodes[nodeId] = {
      blocks,
      next,
      // Store the original node key for reference
      _nodeKey: nodeKey,
    };
  }
  
  // Map start node key to ID
  const startNodeId = nodeKeyToIdMap.get(sessionDoc.flowMap.start) || sessionDoc.flowMap.start;
  
  // Map editor positions from node keys to node IDs
  const editorNodePositions: Record<string, { x: number; y: number }> = {};
  if (sessionDoc.editor?.nodePositions) {
    for (const [keyOrId, position] of Object.entries(sessionDoc.editor.nodePositions)) {
      // If it's a node key, map it to node ID
      const nodeId = nodeKeyToIdMap.get(keyOrId) || keyOrId;
      editorNodePositions[nodeId] = position as { x: number; y: number };
    }
    // Debug: log the mapping
    console.log('Position mapping:', {
      original: Object.keys(sessionDoc.editor.nodePositions),
      mapped: Object.keys(editorNodePositions),
    });
  }
  
  return {
    startNode: startNodeId,
    nodes,
    variables: {}, // V2 doesn't have variables at root level
    pages: {}, // V2 doesn't have pages at root level
    metadata: {
      ...sessionDoc.metadata,
      created: new Date(sessionDoc.createdAt).getTime(),
      updated: sessionDoc.updatedAt ? new Date(sessionDoc.updatedAt).getTime() : Date.now(),
      callStack: Array.isArray(sessionDoc.metadata?.callStack) ? sessionDoc.metadata.callStack : [],
      loopStates: (sessionDoc.metadata?.loopStates && typeof sessionDoc.metadata.loopStates === 'object' && !Array.isArray(sessionDoc.metadata.loopStates)) 
        ? sessionDoc.metadata.loopStates as Record<string, { iterations: number; targetNode: string }>
        : {},
      renderedPositions: Array.isArray(sessionDoc.metadata?.renderedPositions) ? sessionDoc.metadata.renderedPositions : [],
    },
    editor: {
      ...(sessionDoc.editor || {}),
      nodePositions: editorNodePositions,
    },
    // Store V2 reference for conversion back
    _v2FlowMap: sessionDoc.flowMap,
    _v2NodeKeyMap: Object.fromEntries(nodeKeyToIdMap),
    _v2NodeIdToKeyMap: Object.fromEntries(nodeIdToKeyMap), // Reverse mapping for edges
  };
}

const nodeTypes: NodeTypes = {
  flowNode: FlowEditorNode,
};

const edgeTypes: EdgeTypes = {
  custom: CustomEdge,
};

export default function EditorPage() {
  const [sessionData, setSessionData] = useState<SessionData | SessionDocument | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [templates, setTemplates] = useState<Array<{ id: string; filename: string; name: string }>>([]);
  const [loadingTemplates, setLoadingTemplates] = useState<boolean>(true);
  const reactFlowInstanceRef = useRef<any>(null);

  // Normalize session data to V1 format for editing (convert V2 if needed)
  const normalizedSessionData = useMemo(() => {
    if (!sessionData) return null;
    
    // Check if it's V2 format
    if ('version' in sessionData && sessionData.version === 2) {
      return convertV2ToV1ForEditor(sessionData as SessionDocument);
    }
    
    return sessionData as SessionData;
  }, [sessionData]);

  // Calculate chronological layout based on flow graph
  const calculateLayout = useCallback((data: SessionData) => {
    const nodePositions: Record<string, { x: number; y: number }> = {};
    const nodeDepths: Record<string, number> = {};
    const nodeLanes: Record<string, number> = {};
    const visited = new Set<string>();
    let maxLane = 0;

    // Collect edges/targets per node
    const getTargetNodes = (nodeId: string): string[] => {
      const node = data.nodes[nodeId];
      if (!node) return [];
      const targets: string[] = [];
      const t = node.next;
      if (t.type === "jump") targets.push(t.target);
      else if (t.type === "conditional") {
        t.conditions.forEach(c => targets.push(c.target));
        if (t.default) targets.push(t.default);
      } else if (t.type === "loop") {
        targets.push(t.target);
        targets.push(t.onExit);
      }
      return targets.filter(id => data.nodes[id]);
    };

    // BFS with lane assignment: y = depth (chronology), x = lane (branch)
    type Item = { id: string; depth: number; lane: number };
    const queue: Item[] = [{ id: data.startNode, depth: 0, lane: 0 }];
    const processed = new Set<string>(); // Track nodes we've processed to avoid infinite loops
    
    // Initialize start node
    if (data.nodes[data.startNode]) {
      nodeDepths[data.startNode] = 0;
      nodeLanes[data.startNode] = 0;
      visited.add(data.startNode);
    }

    while (queue.length > 0) {
      const { id, depth, lane } = queue.shift()!;
      
      // Skip if already processed at this or better depth
      if (processed.has(id)) {
        // Update depths/lanes if we found a better path
        if (nodeDepths[id] === undefined || depth < nodeDepths[id]) {
          nodeDepths[id] = depth;
        }
        if (nodeLanes[id] === undefined || (depth === nodeDepths[id] && lane < nodeLanes[id])) {
          nodeLanes[id] = lane;
        }
        continue;
      }
      
      processed.add(id);
      nodeDepths[id] = depth;
      nodeLanes[id] = lane;
      if (lane > maxLane) maxLane = lane;
      visited.add(id);

      const targets = getTargetNodes(id);
      if (targets.length === 0) continue;

      // Assign lanes: first child inherits lane; subsequent children increment lanes
      targets.forEach((targetId, idx) => {
        // Only add to queue if not already processed or if it's a better path
        if (!processed.has(targetId)) {
          const childLane = idx === 0 ? lane : lane + idx;
          if (childLane > maxLane) maxLane = childLane;
          queue.push({ id: targetId, depth: depth + 1, lane: childLane });
        }
      });
    }

    // Any unvisited nodes (disconnected) -> place after deepest depth on new lanes
    const maxDepth = Object.values(nodeDepths).length ? Math.max(...Object.values(nodeDepths)) : 0;
    Object.keys(data.nodes).forEach((id) => {
      if (!visited.has(id)) {
        nodeDepths[id] = maxDepth + 1;
        nodeLanes[id] = ++maxLane;
      }
    });

    // Estimate node height based on content
    // Base: header (~40px) + padding (~24px) + blocks label (~20px) + transition section (~60px) = ~144px
    // Each block adds ~28px, but max scrollable area is ~128px
    const estimateNodeHeight = (nodeId: string): number => {
      const node = data.nodes[nodeId];
      if (!node) return 150;
      
      const baseHeight = 144; // Header + padding + labels
      const blockHeight = Math.min(node.blocks.length * 28, 128); // Capped at scrollable area
      return baseHeight + blockHeight;
    };

    // Group nodes by depth and calculate max height per depth
    const depthGroups: Record<number, string[]> = {};
    Object.keys(data.nodes).forEach((id) => {
      const depth = nodeDepths[id] ?? 0;
      if (!depthGroups[depth]) depthGroups[depth] = [];
      depthGroups[depth].push(id);
    });

    // Calculate cumulative Y positions based on max heights per depth
    const horizontalSpacing = 320; // branch spacing
    const paddingBetweenDepths = 40; // Additional padding between depth levels
    const originX = 100;
    const originY = 80;

    const depthPositions: Record<number, number> = {};
    let cumulativeY = originY;
    const depths = Object.keys(depthGroups).map(Number).sort((a, b) => a - b);

    depths.forEach((depth) => {
      const nodesAtDepth = depthGroups[depth];
      
      // Find the tallest node at this depth (chronological level)
      const nodeHeights = nodesAtDepth.map(id => estimateNodeHeight(id));
      const maxHeight = Math.max(...nodeHeights);
      
      // Calculate spacing: tallest node height + padding
      // This ensures nodes at this depth don't overlap with nodes at next depth
      const verticalSpacing = Math.max(maxHeight + paddingBetweenDepths, 250);
      
      // Position all nodes at this depth at the same Y (they're at same chronological step)
      // Different lanes (branches) share the same Y position
      const yPosition = cumulativeY;
      
      nodesAtDepth.forEach((nodeId) => {
        const lane = nodeLanes[nodeId] ?? 0;
        nodePositions[nodeId] = {
          x: originX + lane * horizontalSpacing,
          y: yPosition,
        };
      });
      
      // Move to next depth level based on tallest node at current depth
      cumulativeY += verticalSpacing;
    });

    return nodePositions;
  }, []);

  // Initialize nodes and edges from sessionData
  const initialNodes = useMemo(() => {
    if (!normalizedSessionData) return [];
    
    // Use saved editor positions if available, otherwise use calculated layout
    const savedPositions = normalizedSessionData.editor?.nodePositions;
    const calculatedPositions = calculateLayout(normalizedSessionData);
    
    // Debug: log what we're reading
    console.log('Reading positions:', {
      hasSavedPositions: !!savedPositions,
      savedKeys: savedPositions ? Object.keys(savedPositions) : [],
      nodeIds: Object.keys(normalizedSessionData.nodes),
      firstNodePosition: savedPositions?.[Object.keys(normalizedSessionData.nodes)[0]],
    });
    
    const nodes: Node[] = Object.entries(normalizedSessionData.nodes).map(([nodeId, node]) => {
      // Prioritize saved positions, fallback to calculated layout
      const pos = savedPositions?.[nodeId] || calculatedPositions[nodeId] || { x: 100, y: 100 };
      
      return {
        id: nodeId,
        type: "flowNode",
        position: pos,
        data: {
          nodeId,
          node,
          isStart: nodeId === normalizedSessionData.startNode,
          onRename: (oldId: string, newId: string) => renameNodeRef.current?.(oldId, newId),
        },
      };
    });
    
    return nodes;
  }, [normalizedSessionData, calculateLayout]);

  const initialEdges = useMemo(() => {
    if (!normalizedSessionData) return [];
    
    // Get reverse mapping (node key -> node ID) for V2 format
    // _v2NodeIdToKeyMap maps: nodeId -> nodeKey
    // We need: nodeKey -> nodeId
    const nodeKeyToIdMap = (normalizedSessionData as any)._v2NodeIdToKeyMap
      ? Object.fromEntries(
          Object.entries((normalizedSessionData as any)._v2NodeIdToKeyMap).map(([id, key]) => [key, id])
        )
      : null;
    
    const edges: Edge[] = [];
    
    Object.entries(normalizedSessionData.nodes).forEach(([nodeId, node]) => {
      const transition = node.next;
      
      // Helper to convert node key to node ID (for V2 format)
      const targetToNodeId = (target: string): string => {
        if (nodeKeyToIdMap && nodeKeyToIdMap[target]) {
          // Target is a node key, convert to node ID
          return nodeKeyToIdMap[target];
        }
        // If not found in mapping, check if it's already a node ID (for V1 format)
        return normalizedSessionData.nodes[target] ? target : target;
      };
      
      if (transition.type === "jump") {
        const targetId = targetToNodeId(transition.target);
        edges.push({
          id: `edge-${nodeId}-${targetId}`,
          source: nodeId,
          target: targetId,
          type: "custom",
          animated: true,
        });
      } else if (transition.type === "conditional") {
        transition.conditions.forEach((condition, idx) => {
          const targetId = targetToNodeId(condition.target);
          edges.push({
            id: `edge-${nodeId}-${targetId}-${idx}`,
            source: nodeId,
            target: targetId,
            type: "custom",
            label: condition.check,
            style: { stroke: "#f59e0b" },
            animated: false,
          });
        });
        if (transition.default) {
          const targetId = targetToNodeId(transition.default);
          edges.push({
            id: `edge-${nodeId}-${targetId}-default`,
            source: nodeId,
            target: targetId,
            type: "custom",
            label: "default",
            style: { stroke: "#6b7280", strokeDasharray: "5,5" },
            animated: false,
          });
        }
      } else if (transition.type === "loop") {
        const targetId = targetToNodeId(transition.target);
        const exitId = targetToNodeId(transition.onExit);
        edges.push({
          id: `edge-${nodeId}-${targetId}-loop`,
          source: nodeId,
          target: targetId,
          type: "custom",
          label: "loop",
          style: { stroke: "#8b5cf6" },
          animated: true,
        });
        edges.push({
          id: `edge-${nodeId}-${exitId}-exit`,
          source: nodeId,
          target: exitId,
          type: "custom",
          label: "exit",
          style: { stroke: "#10b981", strokeDasharray: "5,5" },
          animated: false,
        });
      } else if (transition.type === "return") {
        // Return edges are visual only - handled by call stack
        edges.push({
          id: `edge-${nodeId}-return`,
          source: nodeId,
          target: nodeId, // Self-reference for visual
          type: "custom",
          label: "return",
          style: { stroke: "#ec4899", strokeDasharray: "5,5" },
          animated: false,
        });
      }
      // End transitions don't have edges
    });
    
    return edges;
  }, [normalizedSessionData]);

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);

  // Zoom to a specific node and select it
  const zoomToBlock = useCallback((nodeId: string, blockIndex: number) => {
    // Select the node
    setSelectedNodeId(nodeId);
    
    // Wait a tick for ReactFlow to update, then zoom
    setTimeout(() => {
      if (reactFlowInstanceRef.current) {
        const reactFlowInstance = reactFlowInstanceRef.current;
        const node = nodes.find(n => n.id === nodeId);
        if (node) {
          // Center on the specific node with zoom
          reactFlowInstance.setCenter(node.position.x, node.position.y, {
            zoom: 1.5,
            duration: 300,
          });
        }
      }
    }, 100);
  }, [nodes]);

  // Define renameNode early using ref pattern to avoid dependency issues
  const renameNodeRef = React.useRef<(oldId: string, newId: string) => void | undefined>(undefined);

  const handleNodeUpdate = useCallback((nodeId: string, updates: Partial<SessionData["nodes"][string]>) => {
    if (!sessionData || !normalizedSessionData) return;
    
    setSessionData({
      ...sessionData,
      nodes: {
        ...normalizedSessionData.nodes,
        [nodeId]: {
          ...normalizedSessionData.nodes[nodeId],
          ...updates,
        },
      },
    });
    
    // Update the ReactFlow node
    setNodes((nds) =>
      nds.map((node) =>
        node.id === nodeId
          ? {
              ...node,
              data: {
                ...node.data,
                node: {
                  ...node.data.node,
                  ...updates,
                },
              },
            }
          : node
      )
    );
  }, [sessionData, setNodes]);

  // Save node positions to editor state when nodes change
  const saveEditorPositions = useCallback((nodePositions: Record<string, { x: number; y: number }>) => {
    if (!sessionData || !normalizedSessionData) return;
    
    // For V2 format, convert node IDs back to node keys
    if ('version' in sessionData && sessionData.version === 2) {
      const nodeIdToKeyMap = (normalizedSessionData as any)._v2NodeIdToKeyMap || {};
      const positionsByKey: Record<string, { x: number; y: number }> = {};
      
      for (const [nodeId, position] of Object.entries(nodePositions)) {
        const nodeKey = nodeIdToKeyMap[nodeId] || nodeId;
        positionsByKey[nodeKey] = position as { x: number; y: number };
      }
      
      setSessionData({
        ...sessionData,
        editor: {
          ...(sessionData as SessionDocument).editor,
          nodePositions: positionsByKey,
        },
      });
    } else {
      // V1 format - use as-is
      setSessionData({
        ...sessionData,
        editor: {
          ...normalizedSessionData.editor,
          nodePositions,
        },
      });
    }
  }, [sessionData, normalizedSessionData]);

  // Update nodes when sessionData changes - use a ref to prevent loops
  const lastSessionDataRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (!sessionData || !normalizedSessionData || initialNodes.length === 0) return;
    
    // Use a simple identifier to prevent unnecessary updates
    const sessionKey = `${normalizedSessionData.startNode}-${Object.keys(normalizedSessionData.nodes).length}-${JSON.stringify(normalizedSessionData.metadata?.updated || 0)}`;
    if (lastSessionDataRef.current === sessionKey) return;
    
    lastSessionDataRef.current = sessionKey;
    // Preserve selection on node updates by marking the selected node
    const nodesWithSelection = initialNodes.map((n) => ({
      ...n,
      selected: selectedNodeId ? n.id === selectedNodeId : false,
    }));
    setNodes(nodesWithSelection);
    setEdges(initialEdges);
    // Removed automatic clearing of selected node so sidebar stays open during edits
  }, [initialNodes, initialEdges, setNodes, setEdges, sessionData, selectedNodeId]);

  // Save positions when nodes are moved
  useEffect(() => {
    if (!sessionData || nodes.length === 0) return;
    
    // Debounce position saving to avoid too many updates
    const timeoutId = setTimeout(() => {
      const nodePositions: Record<string, { x: number; y: number }> = {};
      nodes.forEach((node) => {
        nodePositions[node.id] = { x: node.position.x, y: node.position.y };
      });
      saveEditorPositions(nodePositions);
    }, 500); // Save after 500ms of no movement
    
    return () => clearTimeout(timeoutId);
  }, [nodes, sessionData, saveEditorPositions]);

  const onConnect = useCallback(
    (params: Connection) => {
      if (!sessionData || !normalizedSessionData || !params.source || !params.target) return;
      
      const sourceNode = normalizedSessionData.nodes[params.source];
      if (!sourceNode) return;
      
      // Update the transition to a jump
      handleNodeUpdate(params.source, {
        next: {
          type: "jump",
          target: params.target,
        },
      });
      
      // Update edges
      setEdges((eds) => addEdge(
        {
          ...params,
          type: "custom",
          animated: true,
        },
        eds
      ));
    },
    [sessionData, handleNodeUpdate, setEdges]
  );

  const loadSessionFromFile = useCallback(async (filename: string) => {
    try {
      setError(null);
      // Clear current session first to prevent stale state
      setSessionData(null);
      setSelectedNodeId(null);
      lastSessionDataRef.current = null;
      
      const response = await fetch(`/sessions/${filename}`);
      if (!response.ok) throw new Error(`Failed to load ${filename}`);
      const json = await response.json();
      
      // Validate session data (editor state is optional and separate)
      const validated = validateSessionData(json);
      
      // Small delay to ensure state is cleared
      await new Promise(resolve => setTimeout(resolve, 10));
      
      setSessionData(validated);
    } catch (err: any) {
      setError(err.message || "Failed to load session");
      console.error(err);
    }
  }, []);

  const copyAsJSON = useCallback(() => {
    if (!sessionData || !normalizedSessionData) return;
    
    // Collect current node positions from ReactFlow
    const nodePositions: Record<string, { x: number; y: number }> = {};
    nodes.forEach((node) => {
      nodePositions[node.id] = { x: node.position.x, y: node.position.y };
    });
    
    // For V2 format, we need to convert back to V2 structure
    if ('version' in sessionData && sessionData.version === 2) {
      const nodeIdToKeyMap = (normalizedSessionData as any)._v2NodeIdToKeyMap || {};
      const v2FlowMap = (normalizedSessionData as any)._v2FlowMap;
      
      // Convert node positions from IDs to keys
      const positionsByKey: Record<string, { x: number; y: number }> = {};
      for (const [nodeId, position] of Object.entries(nodePositions)) {
        const nodeKey = nodeIdToKeyMap[nodeId] || nodeId;
        positionsByKey[nodeKey] = position as { x: number; y: number };
      }
      
      // Reconstruct V2 format
      const v2Session: SessionDocument = {
        ...(sessionData as SessionDocument),
        flowMap: v2FlowMap,
        editor: {
          ...((sessionData as SessionDocument).editor || {}),
          nodePositions: positionsByKey,
        },
        updatedAt: new Date().toISOString(),
      };
      
      const jsonString = JSON.stringify(v2Session, null, 2);
      navigator.clipboard.writeText(jsonString);
      alert("JSON copied to clipboard with editor positions!");
      return;
    }
    
    // V1 format - convert current ReactFlow state back to sessionData format
    const updatedSessionData: SessionData = {
      ...normalizedSessionData,
      startNode: normalizedSessionData.startNode,
      nodes: { ...normalizedSessionData.nodes },
      variables: { ...normalizedSessionData.variables },
      pages: { ...normalizedSessionData.pages },
      metadata: {
        ...normalizedSessionData.metadata,
        updated: Date.now(),
      },
      // Include current editor state (positions)
      editor: {
        nodePositions,
        ...normalizedSessionData.editor,
      },
    };
    
    const jsonString = JSON.stringify(updatedSessionData, null, 2);
    navigator.clipboard.writeText(jsonString);
    alert("JSON copied to clipboard with editor positions!");
  }, [normalizedSessionData, nodes, sessionData]);

  // Load available session templates from /public/sessions via API
  useEffect(() => {
    const loadTemplates = async () => {
      try {
        const response = await fetch('/api/sessions');
        if (!response.ok) throw new Error('Failed to fetch templates');
        const json = await response.json();
        const mapped = (json.templates || []).map((t: any) => ({
          id: t.id as string,
          filename: t.filename as string,
          name: (t.name as string) || (t.id as string),
        }));
        setTemplates(mapped);
      } catch (e) {
        console.error(e);
      } finally {
        setLoadingTemplates(false);
      }
    };
    loadTemplates();
  }, []);

  const addNewNode = useCallback(() => {
    if (!sessionData || !normalizedSessionData) return;
    
    const newNodeId = `node_${Date.now()}`;
    const newNodes = {
      ...normalizedSessionData.nodes,
      [newNodeId]: {
        blocks: [],
        next: { type: "end" as const },
      },
    };
    
    const updatedData: SessionData = {
      startNode: normalizedSessionData.startNode,
      nodes: newNodes,
      variables: normalizedSessionData.variables,
      pages: normalizedSessionData.pages,
      metadata: normalizedSessionData.metadata,
      editor: normalizedSessionData.editor,
    };
    
    setSessionData(updatedData);
    
    // Calculate new layout including the new node
    const positions = calculateLayout(updatedData);
    const newPos = positions[newNodeId] || { x: 100, y: 100 };
    
    setNodes((nds) => [
      ...nds,
      {
        id: newNodeId,
        type: "flowNode",
        position: newPos,
        data: {
          nodeId: newNodeId,
          node: newNodes[newNodeId],
          isStart: false,
          onRename: (oldId: string, newId: string) => renameNodeRef.current?.(oldId, newId),
        },
      },
    ]);
  }, [sessionData, setNodes, calculateLayout]);

  const deleteNode = useCallback((nodeId: string) => {
    if (!sessionData || !normalizedSessionData) return;
    
    // Don't allow deleting if it's the start node or referenced by others
    if (normalizedSessionData.startNode === nodeId) {
      alert("Cannot delete the start node");
      return;
    }
    
    // Check if node is referenced by other nodes
    const isReferenced = Object.values(normalizedSessionData.nodes).some((node) => {
      const transition = node.next;
      if (transition.type === "jump" && transition.target === nodeId) return true;
      if (transition.type === "conditional" && 
          (transition.conditions.some(c => c.target === nodeId) || transition.default === nodeId)) return true;
      if (transition.type === "loop" && 
          (transition.target === nodeId || transition.onExit === nodeId)) return true;
      return false;
    });
    
    if (isReferenced) {
      alert("Cannot delete node that is referenced by other nodes");
      return;
    }
    
    const newNodes = { ...normalizedSessionData.nodes };
    delete newNodes[nodeId];
    
    setSessionData({
      ...sessionData,
      nodes: newNodes,
    });
    
    setNodes((nds) => nds.filter((n) => n.id !== nodeId));
    setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
    setSelectedNodeId(null); // Clear selection after deletion
  }, [sessionData, setNodes, setEdges]);

  // Handle keyboard delete
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Only handle Delete/Backspace when a node is selected
      if (!selectedNodeId || !sessionData) return;
      
      // Don't trigger if user is typing in an input/textarea
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return;
      }
      
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteNode(selectedNodeId);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedNodeId, sessionData, deleteNode]);

  const setStartNode = useCallback((nodeId: string) => {
    if (!sessionData) return;
    setSessionData({
      ...sessionData,
      startNode: nodeId,
    });
    setNodes((nds) =>
      nds.map((n) => ({
        ...n,
        data: { ...n.data, isStart: n.id === nodeId },
      }))
    );
  }, [sessionData, setNodes]);

  const renameNode = useCallback((oldId: string, newId: string) => {
    if (!sessionData || !normalizedSessionData || oldId === newId) return;
    
    // Check if new ID already exists
    if (normalizedSessionData.nodes[newId]) {
      alert(`Node "${newId}" already exists. Please choose a different name.`);
      return;
    }

    // Check if new ID is valid (non-empty)
    if (!newId || newId.trim() === "") {
      alert("Node name cannot be empty.");
      return;
    }

    // Create new nodes object with renamed node
    const newNodes = { ...normalizedSessionData.nodes };
    const nodeData = newNodes[oldId];
    delete newNodes[oldId];
    newNodes[newId] = nodeData;

    // Update all references to the old node ID
    Object.keys(newNodes).forEach((nodeKey) => {
      const node = newNodes[nodeKey];
      const transition = node.next;

      if (transition.type === "jump" && transition.target === oldId) {
        transition.target = newId;
      } else if (transition.type === "conditional") {
        transition.conditions.forEach((c) => {
          if (c.target === oldId) c.target = newId;
        });
        if (transition.default === oldId) {
          transition.default = newId;
        }
      } else if (transition.type === "loop") {
        if (transition.target === oldId) transition.target = newId;
        if (transition.onExit === oldId) transition.onExit = newId;
      }
    });

    // Update startNode if it was renamed
    const updatedStartNode = normalizedSessionData.startNode === oldId ? newId : normalizedSessionData.startNode;

    // Update editor positions
    const editorPositions = { ...normalizedSessionData.editor?.nodePositions };
    if (editorPositions[oldId]) {
      editorPositions[newId] = editorPositions[oldId];
      delete editorPositions[oldId];
    }

    // Update session data
    const updatedData = {
      ...sessionData,
      startNode: updatedStartNode,
      nodes: newNodes,
      editor: {
        ...normalizedSessionData.editor,
        nodePositions: editorPositions,
      },
    };

    setSessionData(updatedData);

    // Update ReactFlow nodes
    setNodes((nds) =>
      nds.map((n) => {
        if (n.id === oldId) {
          return {
            ...n,
            id: newId,
            data: {
              ...n.data,
              nodeId: newId,
              isStart: newId === updatedStartNode,
            },
          };
        }
        // Update any node that references the old ID in its data
        return {
          ...n,
          data: {
            ...n.data,
            isStart: n.id === updatedStartNode,
          },
        };
      })
    );

    // Update edges
    setEdges((eds) =>
      eds.map((e) => ({
        ...e,
        id: e.id.replace(oldId, newId),
        source: e.source === oldId ? newId : e.source,
        target: e.target === oldId ? newId : e.target,
      }))
    );

    // Update selection if the renamed node was selected
    if (selectedNodeId === oldId) {
      setSelectedNodeId(newId);
    }
  }, [sessionData, setNodes, setEdges, selectedNodeId, setSelectedNodeId]);

  // Store renameNode in ref so it can be used in initialNodes
  React.useEffect(() => {
    renameNodeRef.current = renameNode;
  }, [renameNode]);

  return (
    <div className="w-full h-screen flex">
      {/* Resizable Sidebar */}
      <ResizableSidebar
        sessionData={sessionData}
        selectedNodeId={selectedNodeId}
        onUpdateSessionData={(updated) => {
          setSessionData(updated);
        }}
        onCopyJSON={copyAsJSON}
        onSetStartNode={setStartNode}
        onDeleteNode={deleteNode}
        onZoomToBlock={zoomToBlock}
      />

      <div className="flex-1 relative">
        {error && (
          <div className="absolute top-4 right-4 bg-red-500 text-white px-4 py-2 rounded z-50">
            {error}
          </div>
        )}
        
        {sessionData ? (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onInit={(instance) => {
              reactFlowInstanceRef.current = instance;
            }}
            onNodeClick={(_, node) => setSelectedNodeId(node.id)}
            onPaneClick={() => setSelectedNodeId(null)}
            onSelectionChange={({ nodes }) => {
              if (nodes.length === 1) {
                setSelectedNodeId(nodes[0].id);
              } else if (nodes.length === 0) {
                setSelectedNodeId(null);
              }
            }}
            onNodesDelete={(nodesToDelete) => {
              // Intercept ReactFlow's delete and route through our deleteNode function
              nodesToDelete.forEach((node) => {
                deleteNode(node.id);
              });
            }}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            fitView
          >
            <Background />
            <Controls />
            <MiniMap />
            <Panel position="top-right">
              <button
                onClick={addNewNode}
                className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600"
              >
                + Add Node
              </button>
            </Panel>
          </ReactFlow>
        ) : (
          <div className="flex items-center justify-center h-full">
            <div className="text-center">
              <h1 className="text-2xl font-bold mb-4">Flow Editor</h1>
              <p className="text-gray-600 mb-4">Load a session file to start editing</p>
              {loadingTemplates ? (
                <div className="text-gray-500">Loading templates...</div>
              ) : templates.length === 0 ? (
                <div className="text-gray-500">No templates found in public/sessions</div>
              ) : (
                <div className="space-y-2 max-w-md mx-auto">
                  {templates.map((t) => (
                    <button
                      key={t.filename}
                      onClick={() => loadSessionFromFile(t.filename)}
                      className="block w-full px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 text-left"
                    >
                      {t.name} <span className="opacity-70">({t.filename})</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ResizableSidebar({
  sessionData,
  selectedNodeId,
  onUpdateSessionData,
  onCopyJSON,
  onSetStartNode,
  onDeleteNode,
  onZoomToBlock,
}: {
  sessionData: SessionData | SessionDocument | null;
  selectedNodeId: string | null;
  onUpdateSessionData: (data: SessionData | SessionDocument | null) => void;
  onCopyJSON: () => void;
  onSetStartNode: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onZoomToBlock: (nodeId: string, blockIndex: number) => void;
}) {
  const [width, setWidth] = React.useState<number>(384); // default 24rem
  const [isResizing, setIsResizing] = React.useState(false);

  React.useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;
      const newWidth = Math.min(Math.max(e.clientX, 240), 1000); // clamp between 240px and 1000px
      setWidth(newWidth);
      // Notify listeners (e.g., sidebar textareas) to recalc layout-based heights
      window.dispatchEvent(new CustomEvent('flow-editor:sidebar-resized', { detail: { width: newWidth } }));
    };
    const onMouseUp = () => setIsResizing(false);
    if (isResizing) {
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [isResizing]);

  return (
    <div style={{ width, minWidth: 240, maxWidth: 1000 }} className="h-screen flex">
      <FlowEditorSidebar
        sessionData={sessionData}
        selectedNodeId={selectedNodeId}
        onUpdateSessionData={onUpdateSessionData}
        onCopyJSON={onCopyJSON}
        onSetStartNode={onSetStartNode}
        onDeleteNode={onDeleteNode}
        onZoomToBlock={onZoomToBlock}
      />
      {/* Resizer Handle */}
      <div
        onMouseDown={() => setIsResizing(true)}
        className={`w-1 cursor-col-resize bg-transparent hover:bg-blue-300 transition-colors ${isResizing ? 'bg-blue-400' : ''}`}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidebar"
      />
    </div>
  );
}

