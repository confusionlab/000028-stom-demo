"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import Player from "../../../components/Player";
import { SessionData } from "../../../types/blocks";
import { SessionDocument } from "../../../types/schemas";

export default function SessionPage() {
  const params = useParams();
  const sessionId = params.id as string;
  const [sessionData, setSessionData] = useState<SessionData | SessionDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Check if sessionId is a Convex ID (long string without dots)
  const isConvexId = sessionId && sessionId.length > 20 && !sessionId.includes('.');
  
  // Load from Convex if it's a Convex ID
  const convexSession = useQuery(
    api.sessions.get,
    isConvexId ? { id: sessionId as any } : "skip"
  );

  useEffect(() => {
    const loadSession = async () => {
      try {
        // If it's a Convex ID, use the query result
        if (isConvexId) {
          if (convexSession === undefined) {
            // Still loading
            return;
          }
          if (convexSession === null) {
            throw new Error("Session not found in Convex");
          }
          // Check if it's V2 format
          const isV2 = convexSession.version === 2;
          
          if (isV2) {
            // V2 format - use directly
            setSessionData({
              id: sessionId,
              version: 2,
              schemaVersion: (convexSession.flowMap as any)?.version || '2.0.0',
              createdAt: new Date(convexSession.metadata.created).toISOString(),
              updatedAt: new Date(convexSession.metadata.updated).toISOString(),
              flowMap: convexSession.flowMap,
              flowHistory: convexSession.flowHistory || [],
              metadata: convexSession.metadata,
            } as SessionDocument);
          } else {
            // V1 format - transform to SessionData
            const startNode = convexSession.flow?.startNode || (convexSession as any).startNode;
            const nodes = convexSession.flow?.nodes || (convexSession as any).nodes;
            
            setSessionData({
              startNode,
              nodes,
              variables: convexSession.variables || {},
              pages: convexSession.pages || {},
              metadata: {
                ...convexSession.metadata,
                callStack: convexSession.metadata.callStack || [],
                loopStates: convexSession.metadata.loopStates || {},
              },
            });
          }
          setLoading(false);
        } else {
          // Load template session from public folder
          const response = await fetch(`/sessions/${sessionId}.json`);
          if (!response.ok) {
            throw new Error(`Failed to load session: ${response.statusText}`);
          }
          const data = await response.json();
          setSessionData(data);
          setLoading(false);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load session");
        setLoading(false);
      }
    };

    if (sessionId) {
      // Wait for Convex query if it's a Convex ID
      if (isConvexId && convexSession === undefined) {
        return; // Still loading from Convex
      }
      if (!isConvexId || convexSession !== undefined) {
        loadSession();
      }
    }
  }, [sessionId, isConvexId, convexSession]);

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-black flex items-center justify-center">
        <div className="text-gray-600 dark:text-gray-400">Loading session...</div>
      </div>
    );
  }

  if (error || !sessionData) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-black flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-800 dark:text-gray-200 mb-4">Session Not Found</h1>
          <p className="text-gray-600 dark:text-gray-400 mb-4">{error || "Session data not available"}</p>
          <a 
            href="/" 
            className="text-blue-600 dark:text-blue-400 hover:underline"
          >
            ← Back to Sessions
          </a>
        </div>
      </div>
    );
  }

  return <Player data={sessionData} />;
}

