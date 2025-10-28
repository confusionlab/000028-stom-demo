import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export async function GET() {
  try {
    const sessionsDir = path.join(process.cwd(), 'sessions');
    
    // Check if sessions directory exists
    if (!fs.existsSync(sessionsDir)) {
      return NextResponse.json({ sessions: [] });
    }

    // Read all JSON files from the sessions directory
    const files = fs.readdirSync(sessionsDir);
    const jsonFiles = files
      .filter(file => file.endsWith('.json'))
      .map(file => ({
        id: file.replace('.json', ''),
        name: file.replace('.json', '').replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())
      }));

    return NextResponse.json({ sessions: jsonFiles });
  } catch (error) {
    console.error('Error reading sessions:', error);
    return NextResponse.json(
      { error: 'Failed to read sessions' },
      { status: 500 }
    );
  }
}

