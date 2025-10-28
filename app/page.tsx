"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface Session {
  id: string;
  name: string;
}

export default function Home() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadSessions = async () => {
      try {
        const response = await fetch("/api/sessions");
        if (response.ok) {
          const data = await response.json();
          setSessions(data.sessions || []);
        }
      } catch (error) {
        console.error("Error loading sessions:", error);
      } finally {
        setLoading(false);
      }
    };

    loadSessions();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-black flex items-center justify-center">
        <div className="text-gray-600 dark:text-gray-400">Loading sessions...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-black">
      <main className="max-w-4xl mx-auto px-8 py-16">
        <div className="mb-12">
          <h1 className="text-5xl font-serif text-gray-800 dark:text-gray-200 mb-4">
            Sessions
          </h1>
          <p className="text-xl text-gray-600 dark:text-gray-400">
            Select a session to begin
          </p>
        </div>

        {sessions.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-gray-600 dark:text-gray-400 mb-4">
              No sessions available
            </p>
            <p className="text-sm text-gray-500 dark:text-gray-500">
              Create a JSON file in the <code className="bg-gray-200 dark:bg-gray-800 px-2 py-1 rounded">sessions</code> folder to get started
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {sessions.map((session) => (
              <Link
                key={session.id}
                href={`/sessions/${session.id}`}
                className="block p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg hover:border-gray-400 dark:hover:border-gray-600 transition-colors group"
              >
                <h2 className="text-2xl font-serif text-gray-800 dark:text-gray-200 group-hover:text-gray-900 dark:group-hover:text-gray-100 transition-colors">
                  {session.name}
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-500 mt-1">
                  Session ID: {session.id}
                </p>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
