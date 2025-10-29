"use client";

import { useParams } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import Player from "../../../components/Player";
import { SessionData } from "../../../types/blocks";

export default function SessionPage() {
  const params = useParams();
  const sessionId = params.id as string;
  
  // Use Convex query to get the session
  const session = useQuery(api.sessions.get, { id: sessionId as any });

  // Loading state
  if (session === undefined) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-black flex items-center justify-center">
        <div className="text-gray-600 dark:text-gray-400">Loading session...</div>
      </div>
    );
  }

  // Error state - session not found
  if (session === null) {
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

  // Transform Convex session data to match SessionData interface
  const sessionData: SessionData = {
    id: session._id,
    startNode: session.startNode,
    nodes: session.nodes,
    variables: session.variables || {},
    pages: session.pages || {},
    metadata: session.metadata,
  };

  return <Player data={sessionData} />;
}

