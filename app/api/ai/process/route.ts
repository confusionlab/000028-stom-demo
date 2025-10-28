import { NextRequest, NextResponse } from 'next/server';
import { openaiService } from '../../../../lib/openai';

export async function POST(request: NextRequest) {
  try {
    const { prompt, inputData, variables } = await request.json();

    if (!prompt || !inputData) {
      return NextResponse.json(
        { success: false, error: 'Missing required parameters: prompt and inputData' },
        { status: 400 }
      );
    }

    const result = await openaiService.processText(prompt, inputData, variables || {});

    return NextResponse.json(result);
  } catch (error) {
    console.error('API route error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}
