"use client";

import { useState, useCallback, useMemo, useEffect } from "react";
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
} from "reactflow";
import "reactflow/dist/style.css";
import FlowEditorNode from "@/components/FlowEditorNode";
import FlowEditorSidebar from "@/components/FlowEditorSidebar";
import { SessionData, Transition } from "@/types/schemas";
import { validateSessionData } from "@/types/validation";

const nodeTypes: NodeTypes = {
  flowNode: FlowEditorNode,
};

export default function EditorPage() {
  const [sessionData, setSessionData] = useState<SessionData | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [showVariablesPanel, setShowVariablesPanel] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

    while (queue.length) {
      const { id, depth, lane } = queue.shift()!;

      const seen = visited.has(id);
      if (!seen) visited.add(id);

      // Depth: keep min
      if (nodeDepths[id] === undefined || depth < nodeDepths[id]) {
        nodeDepths[id] = depth;
      }

      // Lane: keep first assignment; if merging branches, keep smallest lane to reduce crossings
      if (nodeLanes[id] === undefined) {
        nodeLanes[id] = lane;
        if (lane > maxLane) maxLane = lane;
      } else {
        nodeLanes[id] = Math.min(nodeLanes[id], lane);
      }

      const targets = getTargetNodes(id);
      if (targets.length === 0) continue;

      // Assign lanes: first child inherits lane; subsequent children increment lanes
      targets.forEach((targetId, idx) => {
        const childLane = idx === 0 ? nodeLanes[id] : nodeLanes[id] + idx;
        if (childLane > maxLane) maxLane = childLane;
        // Push with increased depth
        queue.push({ id: targetId, depth: depth + 1, lane: childLane });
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

    // Compute positions: vertical by depth, horizontal by lane
    const verticalSpacing = 220; // chronology spacing
    const horizontalSpacing = 320; // branch spacing
    const originX = 100;
    const originY = 80;

    Object.keys(data.nodes).forEach((id) => {
      const depth = nodeDepths[id] ?? 0;
      const lane = nodeLanes[id] ?? 0;
      nodePositions[id] = {
        x: originX + lane * horizontalSpacing,
        y: originY + depth * verticalSpacing,
      };
    });

    return nodePositions;
  }, []);

  // Initialize nodes and edges from sessionData
  const initialNodes = useMemo(() => {
    if (!sessionData) return [];
    
    const positions = calculateLayout(sessionData);
    
    const nodes: Node[] = Object.entries(sessionData.nodes).map(([nodeId, node]) => {
      const pos = positions[nodeId] || { x: 100, y: 100 };
      
      return {
        id: nodeId,
        type: "flowNode",
        position: pos,
        data: {
          nodeId,
          node,
          isStart: nodeId === sessionData.startNode,
        },
      };
    });
    
    return nodes;
  }, [sessionData, calculateLayout]);

  const initialEdges = useMemo(() => {
    if (!sessionData) return [];
    
    const edges: Edge[] = [];
    
    Object.entries(sessionData.nodes).forEach(([nodeId, node]) => {
      const transition = node.next;
      
      if (transition.type === "jump") {
        edges.push({
          id: `edge-${nodeId}-${transition.target}`,
          source: nodeId,
          target: transition.target,
          type: "smoothstep",
          label: "jump",
          animated: true,
        });
      } else if (transition.type === "conditional") {
        transition.conditions.forEach((condition, idx) => {
          edges.push({
            id: `edge-${nodeId}-${condition.target}-${idx}`,
            source: nodeId,
            target: condition.target,
            type: "smoothstep",
            label: condition.check,
            style: { stroke: "#f59e0b" },
            animated: false,
          });
        });
        if (transition.default) {
          edges.push({
            id: `edge-${nodeId}-${transition.default}-default`,
            source: nodeId,
            target: transition.default,
            type: "smoothstep",
            label: "default",
            style: { stroke: "#6b7280", strokeDasharray: "5,5" },
            animated: false,
          });
        }
      } else if (transition.type === "loop") {
        edges.push({
          id: `edge-${nodeId}-${transition.target}-loop`,
          source: nodeId,
          target: transition.target,
          type: "smoothstep",
          label: "loop",
          style: { stroke: "#8b5cf6" },
          animated: true,
        });
        edges.push({
          id: `edge-${nodeId}-${transition.onExit}-exit`,
          source: nodeId,
          target: transition.onExit,
          type: "smoothstep",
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
          type: "smoothstep",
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

  const handleNodeUpdate = useCallback((nodeId: string, updates: Partial<SessionData["nodes"][string]>) => {
    if (!sessionData) return;
    
    setSessionData({
      ...sessionData,
      nodes: {
        ...sessionData.nodes,
        [nodeId]: {
          ...sessionData.nodes[nodeId],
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

  // Update nodes when sessionData changes
  useEffect(() => {
    setNodes(initialNodes);
    setEdges(initialEdges);
  }, [initialNodes, initialEdges, setNodes, setEdges]);

  const onConnect = useCallback(
    (params: Connection) => {
      if (!sessionData || !params.source || !params.target) return;
      
      const sourceNode = sessionData.nodes[params.source];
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
          type: "smoothstep",
          label: "jump",
          animated: true,
        },
        eds
      ));
    },
    [sessionData, handleNodeUpdate, setEdges]
  );

  const loadSessionFromFile = useCallback(async (filename: string) => {
    try {
      const response = await fetch(`/sessions/${filename}`);
      if (!response.ok) throw new Error(`Failed to load ${filename}`);
      const json = await response.json();
      const validated = validateSessionData(json);
      setSessionData(validated);
      setError(null);
    } catch (err: any) {
      setError(err.message || "Failed to load session");
      console.error(err);
    }
  }, []);

  const copyAsJSON = useCallback(() => {
    if (!sessionData) return;
    
    // Convert current ReactFlow state back to sessionData format
    const updatedSessionData: SessionData = {
      ...sessionData,
      startNode: sessionData.startNode,
      nodes: { ...sessionData.nodes },
      variables: { ...sessionData.variables },
      pages: { ...sessionData.pages },
      metadata: {
        ...sessionData.metadata,
        updated: Date.now(),
      },
    };
    
    const jsonString = JSON.stringify(updatedSessionData, null, 2);
    navigator.clipboard.writeText(jsonString);
    alert("JSON copied to clipboard!");
  }, [sessionData]);

  const addNewNode = useCallback(() => {
    if (!sessionData) return;
    
    const newNodeId = `node_${Date.now()}`;
    const newNodes = {
      ...sessionData.nodes,
      [newNodeId]: {
        blocks: [],
        next: { type: "end" as const },
      },
    };
    
    const updatedData = {
      ...sessionData,
      nodes: newNodes,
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
        },
      },
    ]);
  }, [sessionData, setNodes, calculateLayout]);

  const deleteNode = useCallback((nodeId: string) => {
    if (!sessionData) return;
    
    // Don't allow deleting if it's the start node or referenced by others
    if (sessionData.startNode === nodeId) {
      alert("Cannot delete the start node");
      return;
    }
    
    // Check if node is referenced by other nodes
    const isReferenced = Object.values(sessionData.nodes).some((node) => {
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
    
    const newNodes = { ...sessionData.nodes };
    delete newNodes[nodeId];
    
    setSessionData({
      ...sessionData,
      nodes: newNodes,
    });
    
    setNodes((nds) => nds.filter((n) => n.id !== nodeId));
    setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
  }, [sessionData, setNodes, setEdges]);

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

  return (
    <div className="w-full h-screen flex">
      <FlowEditorSidebar
        sessionData={sessionData}
        selectedNodeId={selectedNodeId}
        showVariablesPanel={showVariablesPanel}
        onUpdateSessionData={setSessionData}
        onLoadFile={loadSessionFromFile}
        onCopyJSON={copyAsJSON}
        onSetStartNode={setStartNode}
        onDeleteNode={deleteNode}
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
            onNodeClick={(_, node) => setSelectedNodeId(node.id)}
            nodeTypes={nodeTypes}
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
              <div className="space-y-2">
                <button
                  onClick={() => loadSessionFromFile("demo-features.json")}
                  className="block w-full px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
                >
                  Load demo-features.json
                </button>
                <button
                  onClick={() => loadSessionFromFile("fear.json")}
                  className="block w-full px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
                >
                  Load fear.json
                </button>
                <button
                  onClick={() => loadSessionFromFile("frustration.json")}
                  className="block w-full px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
                >
                  Load frustration.json
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

