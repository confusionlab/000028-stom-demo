import { NextResponse } from 'next/server';
import { ConvexHttpClient } from 'convex/browser';
import { readdir, readFile } from 'fs/promises';
import { join } from 'path';
import { initConvexModules, isConvexAvailable } from '../../../lib/convex-client';

// Initialize Convex client
const getConvexClient = () => {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) {
    throw new Error('NEXT_PUBLIC_CONVEX_URL environment variable is not set');
  }
  return new ConvexHttpClient(url);
};

// Fallback: Load sessions from local JSON files
const loadFromFiles = async () => {
  try {
    const sessionsDir = join(process.cwd(), 'sessions');
    const files = await readdir(sessionsDir);
    const jsonFiles = files.filter(f => f.endsWith('.json'));
    
    const sessions = await Promise.all(
      jsonFiles.map(async (file) => {
        const filePath = join(sessionsDir, file);
        const content = await readFile(filePath, 'utf-8');
        const sessionData = JSON.parse(content);
        const sessionId = file.replace('.json', '');
        
        return {
          id: sessionId,
          name: sessionId.split('-').map(word => 
            word.charAt(0).toUpperCase() + word.slice(1)
          ).join(' '),
          updated: sessionData.metadata?.updated || Date.now(),
        };
      })
    );
    
    return sessions;
  } catch (error) {
    console.error('Error loading sessions from files:', error);
    return [];
  }
};

export async function GET() {
  try {
    // Try Convex first if available and configured
    if (isConvexAvailable() && process.env.NEXT_PUBLIC_CONVEX_URL) {
      try {
        const modules = initConvexModules();
        const convex = getConvexClient();
        const sessions = await convex.query(modules.api.sessions.list, {});
        
        // Transform to match expected format
        const formattedSessions = sessions.map((session: any) => ({
          id: session._id,
          name: session._id.split('_').map((word: string) => 
            word.charAt(0).toUpperCase() + word.slice(1)
          ).join(' '),
          updated: session.metadata.updated,
        }));

        return NextResponse.json({ sessions: formattedSessions });
      } catch (convexError) {
        console.warn('Convex query failed, trying file fallback:', convexError);
      }
    }

    // Fallback to local files
    const sessions = await loadFromFiles();
    return NextResponse.json({ sessions });
  } catch (error) {
    console.error('Error reading sessions:', error);
    return NextResponse.json(
      { error: 'Failed to read sessions', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

