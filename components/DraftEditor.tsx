"use client";

import React, { useState, useRef, useEffect } from 'react';
import { Editor, EditorState, RichUtils, convertFromRaw, convertToRaw } from 'draft-js';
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
      try {
        const contentState = convertFromRaw(JSON.parse(value));
        return EditorState.createWithContent(contentState);
      } catch {
        // If parsing fails, create empty editor
        return EditorState.createEmpty();
      }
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
    onChange(JSON.stringify(raw));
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
