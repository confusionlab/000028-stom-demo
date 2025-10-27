"use client";

import React from 'react';
import { convertFromRaw } from 'draft-js';
import DraftEditor from '../DraftEditor';

interface TextInputBlockProps {
  prompt: string;
  inputType: "bullet-points" | "paragraph" | "single-line";
  variable: string;
  value: string;
  onChange: (value: string) => void;
  isActive: boolean;
  suppressUntilTs?: number;
}

export default function TextInputBlock({ 
  prompt, 
  inputType, 
  variable, 
  value, 
  onChange, 
  isActive,
  suppressUntilTs 
}: TextInputBlockProps) {
  const renderValue = () => {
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

  return (
    <div className="space-y-4">
      <div className="prompt-text text-gray-600 dark:text-gray-400 italic">
        {prompt}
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
            />
          ) : inputType === "paragraph" ? (
            <DraftEditor
              value={value}
              onChange={onChange}
              placeholder="Write your response here..."
              inputType="paragraph"
              suppressUntilTs={suppressUntilTs}
            />
          ) : (
            <input
              type="text"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              className="w-full p-0 border-0 bg-transparent text-gray-800 dark:text-gray-200 font-serif text-3xl focus:outline-none"
              placeholder="Enter your response..."
            />
          )}
        </div>
      ) : (
        value && (
          <div className="text-gray-800 dark:text-gray-200 font-serif text-3xl leading-relaxed">
            {renderValue()}
          </div>
        )
      )}
    </div>
  );
}
