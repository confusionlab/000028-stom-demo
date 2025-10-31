"use client";

import React, { useState, useRef, useEffect } from 'react';
import { Editor, EditorState, RichUtils, ContentState, convertToRaw, convertFromRaw, Modifier } from 'draft-js';
import { gsap } from 'gsap';
import 'draft-js/dist/Draft.css';

interface DraftEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  inputType: 'bullet-points' | 'paragraph' | 'single-line';
  suppressUntilTs?: number; // timestamp in ms; ignore Enter until after this
  className?: string;
  textColor?: 'white' | 'black';
}

export default function DraftEditor({ value, onChange, placeholder, inputType, suppressUntilTs, className, textColor = 'black' }: DraftEditorProps) {
  const [editorState, setEditorState] = useState(() => {
    if (value) {
      try {
        // Try to parse as Draft.js raw content first
        const rawContent = JSON.parse(value);
        const contentState = convertFromRaw(rawContent);
        return EditorState.createWithContent(contentState);
      } catch {
        // If parsing fails, create from plain text
        const contentState = ContentState.createFromText(value);
        return EditorState.createWithContent(contentState);
      }
    }
    
    // For bullet-points, start with a bullet point
    if (inputType === 'bullet-points') {
      const contentState = ContentState.createFromText('');
      const editorState = EditorState.createWithContent(contentState);
      return RichUtils.toggleBlockType(editorState, 'unordered-list-item');
    }
    
    return EditorState.createEmpty();
  });

  const editorRef = useRef<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Auto-focus when component mounts
  useEffect(() => {
    if (editorRef.current) {
      editorRef.current.focus();
    }
  }, []);

  // Add fade-in animation when component mounts
  useEffect(() => {
    if (containerRef.current) {
      // Set initial state
      gsap.set(containerRef.current, { opacity: 0 });
      
      // Animate to full opacity after prompt text finishes (0.8s duration)
      setTimeout(() => {
        gsap.to(containerRef.current, {
          opacity: 1,
          duration: 0.8,
          ease: "power2.out"
        });
      }, 500); // Wait for prompt text animation to complete
    }
  }, []);

  const handleChange = (newEditorState: any) => {
    setEditorState(newEditorState);
    const contentState = newEditorState.getCurrentContent();
    
    // Clean up empty blocks before storing
    const blockMap = contentState.getBlockMap();
    const cleanedBlocks = blockMap.filter((block: any) => {
      // Only keep blocks that have text content
      return block.getText().trim() !== '';
    });
    
    // Create new content state with cleaned blocks
    const cleanedContentState = contentState.merge({
      blockMap: cleanedBlocks
    });
    
    // Store as Draft.js raw content to preserve formatting
    const raw = convertToRaw(cleanedContentState);
    onChange(JSON.stringify(raw));
  };

  const handleKeyCommand = (command: string) => {
    if (inputType === 'bullet-points') {
      if (command === 'unordered-list-item') {
        // Always create bullet point, never toggle off
        const newState = RichUtils.toggleBlockType(editorState, 'unordered-list-item');
        handleChange(newState);
        return 'handled';
      }
    }
    return 'not-handled';
  };

  const handleBeforeInput = (chars: string) => {
    if (inputType === 'bullet-points' && chars === '*') {
      const newState = RichUtils.toggleBlockType(editorState, 'unordered-list-item');
      handleChange(newState);
      return 'handled';
    }
    return 'not-handled';
  };

  const blockStyleFn = (block: any) => {
    switch (block.getType()) {
      case 'unordered-list-item':
        return 'bullet-list-item';
      default:
        return '';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // If Command+Enter or Ctrl+Enter, let it bubble up for submission (don't handle it here)
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      return; // Don't preventDefault or stopPropagation - let window handler catch it
    }
    
    // If there's a suppression window active, ignore the first Enter
    if (suppressUntilTs && Date.now() < suppressUntilTs) {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    }
    
    // Handle bullet point behavior
    if (inputType === 'bullet-points') {
      if (e.key === '*' && !e.shiftKey) {
        // Let handleBeforeInput handle this
        return;
      }
      if (e.key === 'Enter') {
        if (e.shiftKey) {
          // Shift+Enter: Create regular line break (let default behavior handle it)
          return;
        } else {
          // Enter (without Command/Ctrl): Always create new bullet point
          e.preventDefault();
          const contentState = editorState.getCurrentContent();
          const selection = editorState.getSelection();
          
          // Insert a new line
          const newContentState = Modifier.splitBlock(contentState, selection);
          const newEditorState = EditorState.push(editorState, newContentState, 'split-block');
          
          // Get the new selection (should be on the new line)
          const newSelection = newEditorState.getSelection();
          const newBlockKey = newSelection.getStartKey();
          
          // Force the new block to be a bullet point
          const finalContentState = Modifier.setBlockType(
            newContentState,
            newSelection,
            'unordered-list-item'
          );
          
          const finalEditorState = EditorState.push(
            newEditorState,
            finalContentState,
            'change-block-type'
          );
          
          handleChange(finalEditorState);
          return;
        }
      }
    }
  };

  // Intercept Return inside Draft.js to prevent newline on Command/Ctrl+Enter
  const handleReturn = (e: any, _state: any) => {
    if (e && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      // Do not preventDefault or stopPropagation here so the window handler can submit
      return 'handled'; // Tell Draft.js not to insert a newline
    }
    return 'not-handled';
  };

  const textColorValue = textColor === 'white' ? '#ffffff' : '#1f2937';
  const placeholderColorValue = textColor === 'white' ? 'rgba(255, 255, 255, 0.5)' : 'rgba(156, 163, 175, 0.8)';

  // Update editor container style when textColor changes
  useEffect(() => {
    if (containerRef.current) {
      const editorRoot = containerRef.current.querySelector('.DraftEditor-root');
      const placeholder = containerRef.current.querySelector('.public-DraftEditorPlaceholder-root');
      
      if (editorRoot) {
        const rootElement = editorRoot as HTMLElement;
        rootElement.style.color = textColorValue;
        rootElement.style.transition = 'color 0.3s ease';
      }
      if (placeholder) {
        const placeholderElement = placeholder as HTMLElement;
        placeholderElement.style.color = placeholderColorValue;
        placeholderElement.style.transition = 'color 0.3s ease';
      }
    }
  }, [textColor, textColorValue, placeholderColorValue]);

  return (
    <div ref={containerRef} className={`w-full ${className}`} onKeyDown={handleKeyDown} style={{ color: textColorValue, transition: 'color 0.3s ease' }}>
      <Editor
        ref={editorRef}
        editorState={editorState}
        onChange={handleChange}
        handleReturn={handleReturn}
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
