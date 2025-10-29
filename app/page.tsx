"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import Link from "next/link";
import { useEffect, useState } from "react";

interface Session {
  id: string;
  name: string;
  updated?: number;
  isResumable?: boolean;
  isTemplate?: boolean;
}

export default function Home() {
  // Use Convex query to get saved sessions
  const savedSessions = useQuery(api.sessions.list, {});
  const [templates, setTemplates] = useState<Session[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  
  useEffect(() => {
    const loadTemplates = async () => {
      try {
        // Try to load template sessions from public/sessions/
        const knownTemplates = ['frustration', 'fear', 'demo-features', 'demo-features-editor']; // Add more as needed
        
        const loadedTemplates = [];
        for (const templateId of knownTemplates) {
          try {
            const response = await fetch(`/sessions/${templateId}.json`);
            if (response.ok) {
              const data = await response.json();
              loadedTemplates.push({
                id: templateId,
                name: data.metadata?.title || templateId,
                description: data.metadata?.description || '',
                isTemplate: true,
                isResumable: false,
                updated: data.metadata?.created || Date.now(),
              });
            }
          } catch (err) {
            // Template not found, skip
          }
        }
        
        setTemplates(loadedTemplates);
      } catch (error) {
        console.error("Error loading templates:", error);
      } finally {
        setLoadingTemplates(false);
      }
    };

    loadTemplates();
  }, []);
  
  // Transform Convex sessions to match expected format
  const saved = savedSessions?.map((session: any) => {
    // Handle both old format (startNode/nodes) and new format (flow)
    const nodes = session.flow?.nodes || session.nodes || {};
    const currentNode = session.metadata?.currentNode;
    
    return {
      id: session._id,
      name: session.metadata?.title || `Session ${session._id}`,
      updated: session.metadata?.updated || session.metadata?.created,
      isResumable: !!currentNode && 
                   nodes[currentNode] && 
                   nodes[currentNode].next?.type !== 'end',
      isTemplate: false,
    };
  }) || [];

  if (savedSessions === undefined || loadingTemplates) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-black flex items-center justify-center">
        <div className="text-gray-600 dark:text-gray-400">Loading sessions...</div>
      </div>
    );
  }

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric', 
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  };

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-black">
      <main className="max-w-4xl mx-auto px-8 py-16">
        <div className="mb-12">
          <h1 className="text-5xl font-serif text-gray-800 dark:text-gray-200 mb-4">
            Sessions
          </h1>
          <p className="text-xl text-gray-600 dark:text-gray-400">
            Start a new session or resume a previous one
          </p>
        </div>

        {/* Saved Sessions */}
        {saved.length > 0 && (
          <div className="mb-16">
            <h2 className="text-2xl font-serif text-gray-700 dark:text-gray-300 mb-4">
              Previous Sessions
            </h2>
            <div className="space-y-4">
              {saved.map((session) => (
                <Link
                  key={session.id}
                  href={`/sessions/${session.id}`}
                  className="block p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg hover:border-gray-400 dark:hover:border-gray-600 transition-colors group relative"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="text-2xl font-serif text-gray-800 dark:text-gray-200 group-hover:text-gray-900 dark:group-hover:text-gray-100 transition-colors">
                        {session.name}
                      </h3>
                      <p className="text-sm text-gray-500 dark:text-gray-500 mt-1">
                        {session.updated && formatDate(session.updated)}
                      </p>
                    </div>
                    {session.isResumable && (
                      <span className="px-3 py-1 text-xs font-medium bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200 rounded-full">
                        Resume
                      </span>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Template Sessions */}
        <div>
          <h2 className="text-2xl font-serif text-gray-700 dark:text-gray-300 mb-4">
            {saved.length > 0 ? 'New Sessions' : 'Sessions'}
          </h2>
          {templates.length === 0 ? (
            <div className="text-center py-16">
              <p className="text-gray-600 dark:text-gray-400 mb-4">
                No template sessions available
              </p>
              <p className="text-sm text-gray-500 dark:text-gray-500">
                Create a JSON file in the <code className="bg-gray-200 dark:bg-gray-800 px-2 py-1 rounded">public/sessions</code> folder to get started
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {templates.map((session) => (
                <Link
                  key={session.id}
                  href={`/sessions/${session.id}`}
                  className="block p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg hover:border-gray-400 dark:hover:border-gray-600 transition-colors group"
                >
                  <h3 className="text-2xl font-serif text-gray-800 dark:text-gray-200 group-hover:text-gray-900 dark:group-hover:text-gray-100 transition-colors">
                    {session.name}
                  </h3>
                  <p className="text-sm text-gray-500 dark:text-gray-500 mt-1">
                    Start new session
                  </p>
                </Link>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
