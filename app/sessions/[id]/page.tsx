"use client";

import { useParams } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useEffect, useState } from "react";
import Player from "../../../components/Player";
import { SessionData } from "../../../types/blocks";

export default function SessionPage() {
  const params = useParams();
  const sessionId = params.id as string;
  const [fallbackData, setFallbackData] = useState<SessionData | null>(null);
  const [loadingFallback, setLoadingFallback] = useState(false);
  
  // Check if sessionId looks like a Convex ID (starts with 'j' and is long)
  const isConvexId = sessionId && sessionId.length > 10 && sessionId.startsWith('j');
  
  // Use Convex query only for valid Convex IDs
  const session = useQuery(
    isConvexId ? api.sessions.get : "skip",
    isConvexId ? { id: sessionId as any } : "skip"
  );

  // Load fallback data for non-Convex IDs
  useEffect(() => {
    if (!isConvexId && sessionId && !fallbackData && !loadingFallback) {
      setLoadingFallback(true);
      fetch(`/sessions/${sessionId}.json`)
        .then(response => {
          if (response.ok) {
            return response.json();
          }
          throw new Error('Session not found');
        })
        .then(data => {
          // Transform JSON data to SessionData format
          const sessionData: SessionData = {
            id: sessionId,
            startNode: data.startNode,
            nodes: data.nodes,
            variables: data.variables || {},
            pages: data.pages || {},
            metadata: data.metadata || {
              created: Date.now(),
              updated: Date.now(),
              currentNode: data.startNode,
              callStack: [],
              loopStates: {},
            },
          };
          setFallbackData(sessionData);
        })
        .catch(error => {
          console.error('Failed to load fallback session:', error);
          setFallbackData(null);
        })
        .finally(() => {
          setLoadingFallback(false);
        });
    }
  }, [sessionId, isConvexId, fallbackData, loadingFallback]);

  // Loading state
  if (isConvexId && session === undefined) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-black flex items-center justify-center">
        <div className="text-gray-600 dark:text-gray-400">Loading session...</div>
      </div>
    );
  }

  if (!isConvexId && loadingFallback) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-black flex items-center justify-center">
        <div className="text-gray-600 dark:text-gray-400">Loading session...</div>
      </div>
    );
  }

  // Error state - session not found
  if ((isConvexId && session === null) || (!isConvexId && !fallbackData)) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-black flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-800 dark:text-gray-200 mb-4">Session Not Found</h1>
          <p className="text-gray-600 dark:text-gray-400 mb-4">The requested session could not be found</p>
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

  // Transform session data to match SessionData interface
  let sessionData: SessionData;
  
  if (isConvexId && session) {
    // Convex session
    sessionData = {
      id: session._id,
      startNode: session.startNode,
      nodes: session.nodes,
      variables: session.variables || {},
      pages: session.pages || {},
      metadata: session.metadata,
    };
  } else if (!isConvexId && fallbackData) {
    // Fallback JSON session
    sessionData = fallbackData;
  } else {
    // This shouldn't happen, but just in case
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-black flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-800 dark:text-gray-200 mb-4">Session Error</h1>
          <p className="text-gray-600 dark:text-gray-400 mb-4">Unable to load session data</p>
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

