import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await Promise.resolve(params);
    const sessionId = resolvedParams.id;
    const sessionPath = path.join(process.cwd(), 'sessions', `${sessionId}.json`);

    // Check if file exists
    if (!fs.existsSync(sessionPath)) {
      return NextResponse.json(
        { error: 'Session not found' },
        { status: 404 }
      );
    }

    // Read and parse the JSON file
    const fileContents = fs.readFileSync(sessionPath, 'utf8');
    const sessionData = JSON.parse(fileContents);

    return NextResponse.json(sessionData);
  } catch (error) {
    console.error('Error loading session:', error);
    return NextResponse.json(
      { error: 'Failed to load session' },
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

    // Ensure sessions directory exists
    const sessionsDir = path.join(process.cwd(), 'sessions');
    if (!fs.existsSync(sessionsDir)) {
      fs.mkdirSync(sessionsDir, { recursive: true });
    }

    // Update metadata
    sessionData.metadata = {
      ...sessionData.metadata,
      updated: Date.now(),
    };

    // Write to file
    const sessionPath = path.join(sessionsDir, `${sessionId}.json`);
    fs.writeFileSync(sessionPath, JSON.stringify(sessionData, null, 2), 'utf8');

    return NextResponse.json({ 
      success: true,
      message: 'Session saved successfully'
    });
  } catch (error) {
    console.error('Error saving session:', error);
    return NextResponse.json(
      { error: 'Failed to save session' },
      { status: 500 }
    );
  }
}
