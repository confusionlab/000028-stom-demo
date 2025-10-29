"use client";

import { BaseEdge, EdgeProps, getBezierPath, Position, useStore } from "reactflow";

// Custom edge that automatically selects closest handles based on current node positions
export default function CustomEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  style,
  label,
}: EdgeProps) {
  const nodes = useStore((store) => store.nodeInternals);
  const sourceNode = nodes.get(source);
  const targetNode = nodes.get(target);

  // Calculate which sides are closest based on current node positions
  const calculateClosestPositions = (): { sourcePos: Position; targetPos: Position } => {
    if (!sourceNode || !targetNode) {
      return { sourcePos: Position.Bottom, targetPos: Position.Top };
    }

    // Get node center positions
    const sx = sourceNode.position.x + (sourceNode.width || 250) / 2;
    const sy = sourceNode.position.y + (sourceNode.height || 200) / 2;
    const tx = targetNode.position.x + (targetNode.width || 250) / 2;
    const ty = targetNode.position.y + (targetNode.height || 200) / 2;

    const dx = tx - sx;
    const dy = ty - sy;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);

    let sourcePos: Position;
    let targetPos: Position;

    // Determine closest sides based on relative position
    if (absDx > absDy) {
      // Horizontal relationship - nodes are more side-by-side
      sourcePos = dx > 0 ? Position.Right : Position.Left;
      targetPos = dx > 0 ? Position.Left : Position.Right;
    } else {
      // Vertical relationship - nodes are more stacked
      sourcePos = dy > 0 ? Position.Bottom : Position.Top;
      targetPos = dy > 0 ? Position.Top : Position.Bottom;
    }

    return { sourcePos, targetPos };
  };

  const { sourcePos, targetPos } = calculateClosestPositions();

  // Calculate handle positions on the node boundaries
  const getHandleXY = (node: any, position: Position): { x: number; y: number } => {
    const width = node.width || 250;
    const height = node.height || 200;
    const x = node.position.x;
    const y = node.position.y;

    switch (position) {
      case Position.Top:
        return { x: x + width / 2, y: y };
      case Position.Right:
        return { x: x + width, y: y + height / 2 };
      case Position.Bottom:
        return { x: x + width / 2, y: y + height };
      case Position.Left:
        return { x: x, y: y + height / 2 };
      default:
        return { x: x + width / 2, y: y + height / 2 };
    }
  };

  // Get actual handle coordinates
  const sourceHandlePos = sourceNode ? getHandleXY(sourceNode, sourcePos) : { x: sourceX, y: sourceY };
  const targetHandlePos = targetNode ? getHandleXY(targetNode, targetPos) : { x: targetX, y: targetY };

  // Calculate bezier path using the closest handles
  const [edgePath] = getBezierPath({
    sourceX: sourceHandlePos.x,
    sourceY: sourceHandlePos.y,
    sourcePosition: sourcePos,
    targetX: targetHandlePos.x,
    targetY: targetHandlePos.y,
    targetPosition: targetPos,
  });

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={style}
        markerEnd="url(#react-flow__arrowclosed)"
      />
      {label && (
        <text
          x={(sourceHandlePos.x + targetHandlePos.x) / 2}
          y={(sourceHandlePos.y + targetHandlePos.y) / 2}
          className="react-flow__edge-text"
          dy={-5}
          style={{ fontSize: 12, fill: "#666" }}
        >
          <tspan textAnchor="middle">{label}</tspan>
        </text>
      )}
    </>
  );
}

