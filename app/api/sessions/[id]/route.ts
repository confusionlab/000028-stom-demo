import { NextResponse } from 'next/server';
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

