import { NextRequest, NextResponse } from 'next/server';
import { ConvexHttpClient } from 'convex/browser';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';

// Initialize Convex client
const getConvexClient = () => {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) {
    throw new Error('NEXT_PUBLIC_CONVEX_URL environment variable is not set');
  }
  return new ConvexHttpClient(url);
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await Promise.resolve(params);
    const sessionId = resolvedParams.id;
    
    const convex = getConvexClient();
    const sessionData = await convex.query(api.sessions.get, { 
      id: sessionId as Id<"sessions">
    });

    if (!sessionData) {
      return NextResponse.json(
        { error: 'Session not found' },
        { status: 404 }
      );
    }

    return NextResponse.json(sessionData);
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

    const convex = getConvexClient();
    
    // Update session in Convex
    const updated = await convex.mutation(api.sessions.update, {
      id: sessionId as Id<"sessions">,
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
  } catch (error) {
    console.error('Error saving session:', error);
    return NextResponse.json(
      { error: 'Failed to save session', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
