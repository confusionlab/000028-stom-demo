import { NextRequest, NextResponse } from 'next/server';
import { ConvexHttpClient } from 'convex/browser';
import { readFile } from 'fs/promises';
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

// Fallback: Load from local JSON file
const loadFromFile = async (sessionId: string) => {
  try {
    const filePath = join(process.cwd(), 'sessions', `${sessionId}.json`);
    const fileContent = await readFile(filePath, 'utf-8');
    return JSON.parse(fileContent);
  } catch (error) {
    return null;
  }
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await Promise.resolve(params);
    const sessionId = resolvedParams.id;
    
    // Try Convex first if available and configured
    if (isConvexAvailable() && process.env.NEXT_PUBLIC_CONVEX_URL) {
      try {
        const modules = initConvexModules();
        const convex = getConvexClient();
        const sessionData = await convex.query(modules.api.sessions.get, { 
          id: sessionId as any
        });

        if (sessionData) {
          return NextResponse.json(sessionData);
        }
      } catch (convexError) {
        console.warn('Convex query failed, trying file fallback:', convexError);
      }
    }

    // Fallback to local file
    const sessionData = await loadFromFile(sessionId);
    if (sessionData) {
      return NextResponse.json(sessionData);
    }

    return NextResponse.json(
      { error: 'Session not found' },
      { status: 404 }
    );
  } catch (error) {
    console.error('Error loading session:', error);
    return NextResponse.json(
      { error: 'Failed to load session', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await Promise.resolve(params);
    const sessionId = resolvedParams.id;
    const sessionData = await request.json();

    // Validate session data structure (basic validation)
    if (!sessionData.startNode || !sessionData.nodes) {
      return NextResponse.json(
        { error: 'Invalid session data structure' },
        { status: 400 }
      );
    }

    // Try Convex first if available and configured
    if (isConvexAvailable() && process.env.NEXT_PUBLIC_CONVEX_URL) {
      try {
        const modules = initConvexModules();
        const convex = getConvexClient();
        const updated = await convex.mutation(modules.api.sessions.update, {
          id: sessionId as any,
          startNode: sessionData.startNode,
          nodes: sessionData.nodes,
          variables: sessionData.variables,
          pages: sessionData.pages,
          metadata: sessionData.metadata,
        });

        return NextResponse.json({ 
          success: true,
          message: 'Session saved successfully',
          data: updated
        });
      } catch (convexError) {
        console.warn('Convex save failed:', convexError);
        // Continue to fallback or return error
      }
    }

    // For now, if Convex isn't available, just return success
    // In production, you might want to save to files or return an error
    return NextResponse.json({ 
      success: true,
      message: 'Session save attempted (Convex not configured)',
      data: sessionData
    });
  } catch (error) {
    console.error('Error saving session:', error);
    return NextResponse.json(
      { error: 'Failed to save session', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
