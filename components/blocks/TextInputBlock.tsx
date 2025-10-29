"use client";

import React from 'react';
import { convertFromRaw } from 'draft-js';
import DraftEditor from '../DraftEditor';
import BlockWrapper from './BlockWrapper';
import { interpolateVariables } from '../../lib/variableInterpolation';
import { VariableStatus } from '../../lib/asyncAIService';

interface TextInputBlockProps {
  prompt: string;
  inputType: "bullet-points" | "paragraph" | "single-line";
  data: string;
  value: string;
  onChange: (value: string) => void;
  isActive: boolean;
  suppressUntilTs?: number;
  variables?: Record<string, VariableStatus>;
  textColor?: 'white' | 'black';
}

export default function TextInputBlock({ 
  prompt, 
  inputType, 
  data, 
  value, 
  onChange, 
  isActive,
  suppressUntilTs,
  variables,
  textColor = 'black'
}: TextInputBlockProps) {
  // Replace variables in prompt (e.g., ${variableName})
  const processedPrompt = React.useMemo(() => {
    // Convert VariableStatus map to legacy values for interpolation
    const legacyVars = variables
      ? Object.fromEntries(Object.entries(variables).map(([k, v]) => [k, v?.value]))
      : undefined;
    return interpolateVariables(prompt, legacyVars);
  }, [prompt, variables]);

  const renderValue = () => {
    // Prefer rendering saved structured value from variables when available
    const status: VariableStatus | undefined = variables ? (variables as Record<string, VariableStatus>)[data] : undefined;
    const saved = status?.status === 'ready' ? status.value : undefined;

    if (status && status.status === 'pending') {
      return (
        <div className="opacity-70">Processing...</div>
      );
    }

    if (saved !== undefined && saved !== null) {
      if (Array.isArray(saved)) {
        // Array can be strings or KV objects
        if (saved.length > 0 && typeof saved[0] === 'object' && (saved[0] as any).key !== undefined) {
          return (
            <ul className="bullet-list-item">
              {(saved as Array<{ key: string; value?: string }>).map((item, index) => (
                <li key={index}>{item.value ? `${item.key}: ${item.value}` : item.key}</li>
              ))}
            </ul>
          );
        }
        return (
          <ul className="bullet-list-item">
            {(saved as string[]).map((line: string, index: number) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        );
      } else if (typeof saved === 'object') {
        // Single object fallback: pretty print
        return (
          <pre className="whitespace-pre-wrap">{JSON.stringify(saved, null, 2)}</pre>
        );
      } else if (typeof saved === 'string') {
        return (
          <div className="whitespace-pre-wrap">{saved}</div>
        );
      }
    }

    if (!value) return null;

    try {
      const rawContent = JSON.parse(value);
      const contentState = convertFromRaw(rawContent);
      const plainText = contentState.getPlainText();
      
      if (inputType === "bullet-points") {
        const lines = plainText.split('\n').filter((line: string) => line.trim() !== '');
        return (
          <ul className="bullet-list-item">
            {lines.map((line: string, index: number) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        );
      } else {
        return (
          <div className="whitespace-pre-wrap">
            {plainText}
          </div>
        );
      }
    } catch {
      return (
        <div className="whitespace-pre-wrap">
          {value}
        </div>
      );
    }
  };

  const textColorValue = textColor === 'white' ? '#ffffff' : '#1f2937';
  const promptColorValue = textColor === 'white' ? 'rgba(255, 255, 255, 0.75)' : 'rgba(75, 85, 99, 0.8)';

  return (
    <BlockWrapper>
      <div className="space-y-4">
        <div className="prompt-text italic" style={{ color: promptColorValue, transition: 'color 0.3s ease' }}>
          {processedPrompt}
        </div>
        {isActive ? (
          <div className="space-y-2">
            {inputType === "bullet-points" ? (
              <DraftEditor
                value={value}
                onChange={onChange}
                placeholder="        Enter each point on a new line..."
                inputType="bullet-points"
                suppressUntilTs={suppressUntilTs}
                textColor={textColor}
              />
            ) : inputType === "paragraph" ? (
              <DraftEditor
                value={value}
                onChange={onChange}
                placeholder="Write your response here..."
                inputType="paragraph"
                suppressUntilTs={suppressUntilTs}
                textColor={textColor}
              />
            ) : (
              <input
                type="text"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className="w-full p-0 border-0 bg-transparent font-serif text-3xl focus:outline-none"
                style={{ color: textColorValue, transition: 'color 0.3s ease' }}
                placeholder="Enter your response..."
              />
            )}
          </div>
        ) : (
          (value || (variables && variables[data])) && (
            <div className="font-serif text-3xl leading-relaxed" style={{ color: textColorValue, transition: 'color 0.3s ease' }}>
              {renderValue()}
            </div>
          )
        )}
      </div>
    </BlockWrapper>
  );
}
