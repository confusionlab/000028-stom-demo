"use client";

import React from 'react';
import DraftEditor from './DraftEditor';
import { Page as PageType } from '../types/schemas';

interface PageProps {
  page: PageType;
  onUpdate?: (content: string) => void;
  readonly?: boolean;
  textColor?: 'white' | 'black';
}

export default function Page({ page, onUpdate, readonly = false, textColor = 'black' }: PageProps) {
  const [content, setContent] = React.useState(page.content);

  React.useEffect(() => {
    setContent(page.content);
  }, [page.content]);

  const handleChange = (newContent: string) => {
    setContent(newContent);
    if (onUpdate && !readonly) {
      onUpdate(newContent);
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-8">
      <h2 className="text-3xl font-serif mb-6" style={{ color: textColor === 'white' ? '#ffffff' : '#1f2937' }}>
        {page.title}
      </h2>
      <div className="bg-white/10 dark:bg-black/10 rounded-lg p-6">
        {readonly ? (
          <div 
            className="prose prose-lg dark:prose-invert max-w-none"
            style={{ color: textColor === 'white' ? '#ffffff' : '#1f2937' }}
          >
            <pre className="whitespace-pre-wrap font-sans">{content}</pre>
          </div>
        ) : (
          <DraftEditor
            value={content}
            onChange={handleChange}
            placeholder="Start writing..."
            inputType="paragraph"
            textColor={textColor}
          />
        )}
      </div>
      <div className="mt-4 text-sm opacity-60" style={{ color: textColor === 'white' ? '#ffffff' : '#1f2937' }}>
        Last updated: {new Date(page.metadata.updated).toLocaleString()}
      </div>
    </div>
  );
}

