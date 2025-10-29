import { NextRequest, NextResponse } from 'next/server';
import { openaiService } from '../../../../lib/openai';

export async function POST(request: NextRequest) {
  try {
    const { prompt, inputData, variables, outputType, options } = await request.json();

    if (!prompt || inputData === undefined) {
      return NextResponse.json(
        { success: false, error: 'Missing required parameters: prompt and inputData' },
        { status: 400 }
      );
    }

    let result;
    
    // Handle classification requests
    if (outputType === 'classification' && options && Array.isArray(options)) {
      result = await openaiService.classifyResponse(prompt, inputData, options, variables || {});
    } else {
      result = await openaiService.processText(prompt, inputData, variables || {});
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error('API route error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}
