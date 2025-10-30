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
import { SessionDocument, Transition } from "@/types/schemas";
import { validateSessionData } from "@/types/validation";
import { generateNodeKey } from '@/lib/idGenerator';
import {
  createNodeKeyToDisplayNameMap,
  createDisplayNameToNodeKeyMap,
  convertPositionsToDisplayNames,
  convertPositionsToNodeKeys,
  convertTransitionTargetToDisplayName,
  convertTransitionTargetToNodeKey,
} from '@/lib/editorHelpers';

const nodeTypes: NodeTypes = {
  flowNode: FlowEditorNode,
};

const edgeTypes: EdgeTypes = {
  custom: CustomEdge,
};

export default function EditorPage() {
  const [sessionData, setSessionData] = useState<SessionDocument | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [templates, setTemplates] = useState<Array<{ id: string; filename: string; name: string }>>([]);
  const [loadingTemplates, setLoadingTemplates] = useState<boolean>(true);
  const reactFlowInstanceRef = useRef<any>(null);

  // Create mappings for node keys <-> displayNames
  const nodeKeyToDisplayName = useMemo(() => {
    return sessionData ? createNodeKeyToDisplayNameMap(sessionData.flowMap) : new Map();
  }, [sessionData]);

  const displayNameToNodeKey = useMemo(() => {
    return sessionData ? createDisplayNameToNodeKeyMap(sessionData.flowMap) : new Map();
  }, [sessionData]);

  // Calculate chronological layout based on flow graph (working with V2 structure)
  const calculateLayout = useCallback((flowMap: SessionDocument['flowMap']) => {
    const nodePositions: Record<string, { x: number; y: number }> = {};
    const nodeDepths: Record<string, number> = {};
    const nodeLanes: Record<string, number> = {};
    const visited = new Set<string>();
    let maxLane = 0;

    // Collect edges/targets per node (using node keys)
    const getTargetNodeKeys = (nodeKey: string): string[] => {
      const node = flowMap.nodes[nodeKey];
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
      return targets.filter(key => flowMap.nodes[key]);
    };

    // BFS with lane assignment: y = depth (chronology), x = lane (branch)
    // Working with node keys internally
    type Item = { key: string; depth: number; lane: number };
    const queue: Item[] = [{ key: flowMap.start, depth: 0, lane: 0 }];
    const processed = new Set<string>(); // Track nodes we've processed to avoid infinite loops
    
    // Initialize start node
    if (flowMap.nodes[flowMap.start]) {
      nodeDepths[flowMap.start] = 0;
      nodeLanes[flowMap.start] = 0;
      visited.add(flowMap.start);
    }

    while (queue.length > 0) {
      const { key, depth, lane } = queue.shift()!;
      
      // Skip if already processed at this or better depth
      if (processed.has(key)) {
        // Update depths/lanes if we found a better path
        if (nodeDepths[key] === undefined || depth < nodeDepths[key]) {
          nodeDepths[key] = depth;
        }
        if (nodeLanes[key] === undefined || (depth === nodeDepths[key] && lane < nodeLanes[key])) {
          nodeLanes[key] = lane;
        }
        continue;
      }
      
      processed.add(key);
      nodeDepths[key] = depth;
      nodeLanes[key] = lane;
      if (lane > maxLane) maxLane = lane;
      visited.add(key);

      const targets = getTargetNodeKeys(key);
      if (targets.length === 0) continue;

      // Assign lanes: first child inherits lane; subsequent children increment lanes
      targets.forEach((targetKey, idx) => {
        // Only add to queue if not already processed or if it's a better path
        if (!processed.has(targetKey)) {
          const childLane = idx === 0 ? lane : lane + idx;
          if (childLane > maxLane) maxLane = childLane;
          queue.push({ key: targetKey, depth: depth + 1, lane: childLane });
        }
      });
    }

    // Any unvisited nodes (disconnected) -> place after deepest depth on new lanes
    const maxDepth = Object.values(nodeDepths).length ? Math.max(...Object.values(nodeDepths)) : 0;
    Object.keys(flowMap.nodes).forEach((key) => {
      if (!visited.has(key)) {
        nodeDepths[key] = maxDepth + 1;
        nodeLanes[key] = ++maxLane;
      }
    });

    // Estimate node height based on content
    // Base: header (~40px) + padding (~24px) + blocks label (~20px) + transition section (~60px) = ~144px
    // Each block adds ~28px, but max scrollable area is ~128px
    const estimateNodeHeight = (nodeKey: string): number => {
      const node = flowMap.nodes[nodeKey];
      if (!node) return 150;
      
      const baseHeight = 144; // Header + padding + labels
      const blockHeight = Math.min(node.blocks.length * 28, 128); // Capped at scrollable area
      return baseHeight + blockHeight;
    };

    // Group nodes by depth and calculate max height per depth
    const depthGroups: Record<number, string[]> = {};
    Object.keys(flowMap.nodes).forEach((key) => {
      const depth = nodeDepths[key] ?? 0;
      if (!depthGroups[depth]) depthGroups[depth] = [];
      depthGroups[depth].push(key);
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
      
      nodesAtDepth.forEach((nodeKey) => {
        const lane = nodeLanes[nodeKey] ?? 0;
        // Convert node key to displayName for ReactFlow
        const displayName = flowMap.nodes[nodeKey].displayName || nodeKey;
        nodePositions[displayName] = {
          x: originX + lane * horizontalSpacing,
          y: yPosition,
        };
      });
      
      // Move to next depth level based on tallest node at current depth
      cumulativeY += verticalSpacing;
    });

    return nodePositions;
  }, []);

  // Initialize nodes and edges from sessionData (V2 format)
  const initialNodes = useMemo(() => {
    if (!sessionData) return [];
    
    // Use saved editor positions if available, otherwise use calculated layout
    const savedPositionsByKey = sessionData.editor?.nodePositions || {};
    const savedPositions = convertPositionsToDisplayNames(savedPositionsByKey, sessionData.flowMap);
    const calculatedPositions = calculateLayout(sessionData.flowMap);
    
    const nodes: Node[] = Object.entries(sessionData.flowMap.nodes).map(([nodeKey, nodeDef]) => {
      const displayName = nodeDef.displayName || nodeKey;
      // Prioritize saved positions, fallback to calculated layout
      const pos = savedPositions[displayName] || calculatedPositions[displayName] || { x: 100, y: 100 };
      
      // Check if this is the start node
      const isStart = nodeKey === sessionData.flowMap.start;
      
      return {
        id: displayName,
        type: "flowNode",
        position: pos,
        data: {
          nodeId: displayName,
          node: {
            blocks: nodeDef.blocks,
            next: nodeDef.next,
          },
          isStart,
          onRename: (oldId: string, newId: string) => renameNodeRef.current?.(oldId, newId),
        },
      };
    });
    
    return nodes;
  }, [sessionData, calculateLayout]);

  const initialEdges = useMemo(() => {
    if (!sessionData) return [];
    
    const edges: Edge[] = [];
    
    Object.entries(sessionData.flowMap.nodes).forEach(([nodeKey, nodeDef]) => {
      const transition = nodeDef.next;
      const sourceDisplayName = nodeDef.displayName || nodeKey;
      
      // Helper to convert node key to displayName (for ReactFlow edges)
      const targetToDisplayName = (targetKey: string): string => {
        const targetNode = sessionData.flowMap.nodes[targetKey];
        if (targetNode) {
          return targetNode.displayName || targetKey;
        }
        return targetKey;
      };
      
      if (transition.type === "jump") {
        const targetDisplayName = targetToDisplayName(transition.target);
        edges.push({
          id: `edge-${sourceDisplayName}-${targetDisplayName}`,
          source: sourceDisplayName,
          target: targetDisplayName,
          type: "custom",
          animated: true,
        });
      } else if (transition.type === "conditional") {
        transition.conditions.forEach((condition, idx) => {
          const targetDisplayName = targetToDisplayName(condition.target);
          edges.push({
            id: `edge-${sourceDisplayName}-${targetDisplayName}-${idx}`,
            source: sourceDisplayName,
            target: targetDisplayName,
            type: "custom",
            label: condition.check,
            style: { stroke: "#f59e0b" },
            animated: false,
          });
        });
        if (transition.default) {
          const targetDisplayName = targetToDisplayName(transition.default);
          edges.push({
            id: `edge-${sourceDisplayName}-${targetDisplayName}-default`,
            source: sourceDisplayName,
            target: targetDisplayName,
            type: "custom",
            label: "default",
            style: { stroke: "#6b7280", strokeDasharray: "5,5" },
            animated: false,
          });
        }
      } else if (transition.type === "loop") {
        const targetDisplayName = targetToDisplayName(transition.target);
        const exitDisplayName = targetToDisplayName(transition.onExit);
        edges.push({
          id: `edge-${sourceDisplayName}-${targetDisplayName}-loop`,
          source: sourceDisplayName,
          target: targetDisplayName,
          type: "custom",
          label: "loop",
          style: { stroke: "#8b5cf6" },
          animated: true,
        });
        edges.push({
          id: `edge-${sourceDisplayName}-${exitDisplayName}-exit`,
          source: sourceDisplayName,
          target: exitDisplayName,
          type: "custom",
          label: "exit",
          style: { stroke: "#10b981", strokeDasharray: "5,5" },
          animated: false,
        });
      } else if (transition.type === "return") {
        // Return edges are visual only - handled by call stack
        edges.push({
          id: `edge-${sourceDisplayName}-return`,
          source: sourceDisplayName,
          target: sourceDisplayName, // Self-reference for visual
          type: "custom",
          label: "return",
          style: { stroke: "#ec4899", strokeDasharray: "5,5" },
          animated: false,
        });
      }
      // End transitions don't have edges
    });
    
    return edges;
  }, [sessionData]);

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

  const handleNodeUpdate = useCallback((nodeId: string, updates: Partial<any>) => {
    if (!sessionData) return;
    
    // Convert nodeId (displayName) to nodeKey
    const nodeKey = displayNameToNodeKey.get(nodeId) || nodeId;
    
    // Update flowMap directly
    const updatedFlowMap = {
      ...sessionData.flowMap,
      nodes: {
        ...sessionData.flowMap.nodes,
        [nodeKey]: {
          ...sessionData.flowMap.nodes[nodeKey],
          ...updates,
        },
      },
    };
    
    setSessionData({
      ...sessionData,
      flowMap: updatedFlowMap,
      updatedAt: new Date().toISOString(),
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
  }, [sessionData, displayNameToNodeKey, setNodes]);

  // Save node positions to editor state when nodes change
  const saveEditorPositions = useCallback((nodePositions: Record<string, { x: number; y: number }>) => {
    if (!sessionData) return;
    
    // Convert displayNames (ReactFlow node IDs) to node keys (V2 format)
    const positionsByKey = convertPositionsToNodeKeys(nodePositions, sessionData.flowMap);
    
    setSessionData({
      ...sessionData,
      editor: {
        ...sessionData.editor,
        nodePositions: positionsByKey,
      },
    });
  }, [sessionData]);

  // Update nodes when sessionData changes - use a ref to prevent loops
  const lastSessionDataRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (!sessionData || initialNodes.length === 0) return;
    
    // Use a simple identifier to prevent unnecessary updates
    const sessionKey = `${sessionData.flowMap.start}-${Object.keys(sessionData.flowMap.nodes).length}-${sessionData.updatedAt || ''}`;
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
      if (!sessionData || !params.source || !params.target) return;
      
      // Convert displayNames to node keys
      const sourceNodeKey = displayNameToNodeKey.get(params.source) || params.source;
      const targetNodeKey = displayNameToNodeKey.get(params.target) || params.target;
      
      if (!sessionData.flowMap.nodes[sourceNodeKey]) return;
      
      // Update the transition to a jump (using node keys)
      handleNodeUpdate(params.source, {
        next: {
          type: "jump",
          target: targetNodeKey,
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
    [sessionData, displayNameToNodeKey, handleNodeUpdate, setEdges]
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
    if (!sessionData) return;
    
    // Collect current node positions from ReactFlow (using displayNames)
    const nodePositionsByDisplayName: Record<string, { x: number; y: number }> = {};
    nodes.forEach((node) => {
      nodePositionsByDisplayName[node.id] = { x: node.position.x, y: node.position.y };
    });
    
    // Convert displayNames to node keys
    const positionsByKey = convertPositionsToNodeKeys(nodePositionsByDisplayName, sessionData.flowMap);
    
    // Reconstruct V2 format
    const v2Session: SessionDocument = {
      ...sessionData,
      editor: {
        ...sessionData.editor,
        nodePositions: positionsByKey,
      },
      updatedAt: new Date().toISOString(),
    };
    
    const jsonString = JSON.stringify(v2Session, null, 2);
    navigator.clipboard.writeText(jsonString);
    alert("JSON copied to clipboard with editor positions!");
  }, [nodes, sessionData]);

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
    if (!sessionData) return;
    
    // Generate new node key for V2
    const newNodeKey = generateNodeKey();
    const newNodeDisplayName = `node_${Date.now()}`;
    
    // Create new node in V2 format
    const updatedFlowMap = {
      ...sessionData.flowMap,
      nodes: {
        ...sessionData.flowMap.nodes,
        [newNodeKey]: {
          key: newNodeKey,
          displayName: newNodeDisplayName,
          blocks: [],
          next: { type: "end" as const },
        },
      },
    };
    
    const updatedSession: SessionDocument = {
      ...sessionData,
      flowMap: updatedFlowMap,
      updatedAt: new Date().toISOString(),
    };
    
    setSessionData(updatedSession);
    
    // Calculate new layout including the new node
    const positions = calculateLayout(updatedFlowMap);
    const newPos = positions[newNodeDisplayName] || { x: 100, y: 100 };
    
    setNodes((nds) => [
      ...nds,
      {
        id: newNodeDisplayName,
        type: "flowNode",
        position: newPos,
        data: {
          nodeId: newNodeDisplayName,
          node: {
            blocks: [],
            next: { type: "end" as const },
          },
          isStart: false,
          onRename: (oldId: string, newId: string) => renameNodeRef.current?.(oldId, newId),
        },
      },
    ]);
  }, [sessionData, calculateLayout, setNodes]);

  const deleteNode = useCallback((nodeId: string) => {
    if (!sessionData) return;
    
    // Convert nodeId (displayName) to nodeKey
    const nodeKey = displayNameToNodeKey.get(nodeId) || nodeId;
    
    // Don't allow deleting if it's the start node
    if (sessionData.flowMap.start === nodeKey) {
      alert("Cannot delete the start node");
      return;
    }
    
    // Check if node is referenced by other nodes (using node keys in transitions)
    const isReferenced = Object.values(sessionData.flowMap.nodes).some((node) => {
      const transition = node.next;
      if (transition.type === "jump" && transition.target === nodeKey) return true;
      if (transition.type === "conditional" && 
          (transition.conditions.some((c: any) => c.target === nodeKey) || transition.default === nodeKey)) return true;
      if (transition.type === "loop" && 
          (transition.target === nodeKey || transition.onExit === nodeKey)) return true;
      return false;
    });
    
    if (isReferenced) {
      alert("Cannot delete node that is referenced by other nodes");
      return;
    }
    
    // Delete from flowMap
    const updatedFlowMap = {
      ...sessionData.flowMap,
      nodes: Object.fromEntries(
        Object.entries(sessionData.flowMap.nodes).filter(([key]) => key !== nodeKey)
      ),
    };
    
    // If it was the start node, we need to handle that (but we already checked above)
    // Update editor positions
    const editorPositions = { ...sessionData.editor?.nodePositions };
    if (editorPositions[nodeKey]) {
      delete editorPositions[nodeKey];
    }
    
    const updatedSession: SessionDocument = {
      ...sessionData,
      flowMap: updatedFlowMap,
      editor: {
        ...sessionData.editor,
        nodePositions: editorPositions,
      },
      updatedAt: new Date().toISOString(),
    };
    
    setSessionData(updatedSession);
    
    setNodes((nds) => nds.filter((n) => n.id !== nodeId));
    setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
    setSelectedNodeId(null); // Clear selection after deletion
  }, [sessionData, displayNameToNodeKey, setNodes, setEdges]);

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
    
    // Convert nodeId (displayName) to nodeKey
    const nodeKey = displayNameToNodeKey.get(nodeId) || nodeId;
    
    // Update flowMap.start
    const updatedSession: SessionDocument = {
      ...sessionData,
      flowMap: {
        ...sessionData.flowMap,
        start: nodeKey,
      },
      updatedAt: new Date().toISOString(),
    };
    
    setSessionData(updatedSession);
    setNodes((nds) =>
      nds.map((n) => ({
        ...n,
        data: { ...n.data, isStart: n.id === nodeId },
      }))
    );
  }, [sessionData, displayNameToNodeKey, setNodes]);

  const renameNode = useCallback((oldId: string, newId: string) => {
    if (!sessionData || oldId === newId) return;
    
    // Convert oldId (displayName) to nodeKey
    const nodeKey = displayNameToNodeKey.get(oldId) || oldId;
    
    // Check if new displayName already exists
    const existingDisplayName = Object.values(sessionData.flowMap.nodes).find(
      (node) => node.displayName === newId && node.key !== nodeKey
    );
    if (existingDisplayName) {
      alert(`Node "${newId}" already exists. Please choose a different name.`);
      return;
    }

    // Check if new ID is valid (non-empty)
    if (!newId || newId.trim() === "") {
      alert("Node name cannot be empty.");
      return;
    }

    // Update the node's displayName in flowMap
    const updatedFlowMap = {
      ...sessionData.flowMap,
      nodes: {
        ...sessionData.flowMap.nodes,
        [nodeKey]: {
          ...sessionData.flowMap.nodes[nodeKey],
          displayName: newId,
        },
      },
    };

    // Update startNode if it was renamed (but we keep nodeKey for start)
    // No change needed since start uses nodeKey, not displayName
    
    // Update editor positions (convert from node keys to displayNames, then update)
    const editorPositions = { ...sessionData.editor?.nodePositions };
    const oldKeyPos = editorPositions[nodeKey];
    if (oldKeyPos) {
      // Keep position by node key (V2 format)
      editorPositions[nodeKey] = oldKeyPos;
    }

    // Update session data
    const updatedSession: SessionDocument = {
      ...sessionData,
      flowMap: updatedFlowMap,
      editor: {
        ...sessionData.editor,
        nodePositions: editorPositions,
      },
      updatedAt: new Date().toISOString(),
    };

    setSessionData(updatedSession);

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
              isStart: nodeKey === sessionData.flowMap.start,
            },
          };
        }
        // Update any node that references the old ID in its data
        return {
          ...n,
          data: {
            ...n.data,
            isStart: n.data.nodeId === sessionData.flowMap.start,
          },
        };
      })
    );

    // Update edges (source/target IDs use displayNames)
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
  }, [sessionData, displayNameToNodeKey, setNodes, setEdges, selectedNodeId, setSelectedNodeId]);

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
  sessionData: SessionDocument | null;
  selectedNodeId: string | null;
  onUpdateSessionData: (data: SessionDocument | null) => void;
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

