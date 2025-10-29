"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Player from "../../../components/Player";
import { SessionData } from "../../../types/blocks";

export default function SessionPage() {
  const params = useParams();
  const sessionId = params.id as string;
  const [sessionData, setSessionData] = useState<SessionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadSession = async () => {
      try {
        const response = await fetch(`/api/sessions/${sessionId}`);
        if (!response.ok) {
          // If 404, try to load from local file as fallback
          if (response.status === 404) {
            try {
              const fallbackResponse = await fetch(`/sessions/${sessionId}.json`);
              if (fallbackResponse.ok) {
                const data = await fallbackResponse.json();
                setSessionData(data);
                setLoading(false);
                return;
              }
            } catch (fallbackErr) {
              // Fallback failed, continue with error
            }
          }
          throw new Error(`Failed to load session: ${response.statusText}`);
        }
        const data = await response.json();
        setSessionData(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load session");
      } finally {
        setLoading(false);
      }
    };

    if (sessionId) {
      loadSession();
    }
  }, [sessionId]);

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

