"use client";

import React, { useState, useRef, useEffect } from 'react';
import { Editor, EditorState, RichUtils, convertFromRaw, convertToRaw, ContentState } from 'draft-js';
import 'draft-js/dist/Draft.css';

interface DraftEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  inputType: 'bullet-points' | 'paragraph' | 'single-line';
  onFocus?: () => void;
}

export default function DraftEditor({ value, onChange, placeholder, inputType, onFocus }: DraftEditorProps) {
  const [editorState, setEditorState] = useState(() => {
    if (value) {
      // Create editor state from plain text
      const contentState = ContentState.createFromText(value);
      return EditorState.createWithContent(contentState);
    }
    return EditorState.createEmpty();
  });

  const editorRef = useRef<Editor>(null);

  useEffect(() => {
    if (onFocus) {
      onFocus();
    }
  }, []);

  const handleChange = (newEditorState: EditorState) => {
    setEditorState(newEditorState);
    const contentState = newEditorState.getCurrentContent();
    const raw = convertToRaw(contentState);
    
    // Convert to plain text for storage
    const plainText = contentState.getPlainText();
    onChange(plainText);
  };

  const handleKeyCommand = (command: string) => {
    if (inputType === 'bullet-points') {
      if (command === 'unordered-list-item') {
        const newState = RichUtils.toggleBlockType(editorState, 'unordered-list-item');
        setEditorState(newState);
        return 'handled';
      }
    }
    return 'not-handled';
  };

  const handleBeforeInput = (chars: string) => {
    if (inputType === 'bullet-points' && chars === '*') {
      const newState = RichUtils.toggleBlockType(editorState, 'unordered-list-item');
      setEditorState(newState);
      return 'handled';
    }
    return 'not-handled';
  };

  const blockStyleFn = (block: any) => {
    if (inputType === 'bullet-points') {
      return 'bullet-list-item';
    }
    return '';
  };

  return (
    <div className="w-full">
      <Editor
        ref={editorRef}
        editorState={editorState}
        onChange={handleChange}
        handleKeyCommand={handleKeyCommand}
        handleBeforeInput={handleBeforeInput}
        blockStyleFn={blockStyleFn}
        placeholder={placeholder}
        customStyleMap={{
          'BOLD': { fontWeight: 'bold' },
          'ITALIC': { fontStyle: 'italic' },
        }}
      />
    </div>
  );
}
