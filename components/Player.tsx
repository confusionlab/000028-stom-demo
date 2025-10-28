"use client";

import React, { useState, useEffect, useRef, useLayoutEffect } from "react";
import { gsap } from "gsap";
import { SplitText } from "gsap/SplitText";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { convertFromRaw } from 'draft-js';
import { TextBlock, HeadingBlock, TextInputBlock, CardStackBlock, SelectCardStackBlock } from './blocks';
import DebugModal from './DebugModal';

// Register GSAP plugins
gsap.registerPlugin(SplitText, ScrollToPlugin);

interface AIProcessingConfig {
  prompt: string;
  data: string;
}

interface FlowItem {
  type: "text" | "text-input" | "heading" | "card-stack" | "select-card-stack";
  content?: string;
  prompt?: string;
  inputType?: "bullet-points" | "paragraph" | "single-line";
  data?: string;
  dataWrite?: string; // For writing selection results
  dataFormat?: "text" | "array" | "kv"; // New option for bullet points data format
  ai?: AIProcessingConfig;
  topText?: string;
  mainText?: string;
  bottomText?: string;
  selectType?: "single-select" | "multi-select";
  limit?: number;
}

interface FearData {
  flow: FlowItem[];
  data: Record<string, string | string[] | Record<string, any>>;
}

interface PlayerProps {
  data: any; // Accept any JSON data structure
}

export default function Player({ data }: PlayerProps) {
  const typedData = data as FearData;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [displayedItems, setDisplayedItems] = useState<FlowItem[]>([]);
  const [variables, setVariables] = useState<Record<string, string | string[] | Record<string, any>>>(typedData.data);
  const [isWaitingForInput, setIsWaitingForInput] = useState(false);
  const [currentInput, setCurrentInput] = useState("");
  const [isAnimating, setIsAnimating] = useState(false);
  const [isDebugModalOpen, setIsDebugModalOpen] = useState(false);
  const textBlocksRef = useRef<(HTMLDivElement | null)[]>([]);
  const singleLineInputRef = useRef<HTMLInputElement | null>(null);
  const suppressEnterUntilRef = useRef<number>(0);
  const dimmingLockUntilRef = useRef<number>(0);
  const animatingCountRef = useRef(0);

  const setAnimatingTrue = () => {
    animatingCountRef.current += 1;
    if (animatingCountRef.current === 1) {
      setIsAnimating(true);
    }
  };

  const setAnimatingComplete = () => {
    animatingCountRef.current = Math.max(0, animatingCountRef.current - 1);
    if (animatingCountRef.current === 0) {
      setIsAnimating(false);
    }
  };

  const processWithAI = async (inputData: string, aiConfig: AIProcessingConfig) => {
    try {
      const response = await fetch('/api/ai/process', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prompt: aiConfig.prompt,
          inputData: inputData,
          variables: variables as Record<string, string>
        }),
      });

      if (!response.ok) {
        throw new Error(`API request failed: ${response.status} ${response.statusText}`);
      }

      const result = await response.json();
      
      if (result.success && result.data !== undefined) {
        setVariables(prev => ({
          ...prev,
          [aiConfig.data]: result.data!
        }));
      } else {
        console.error('AI processing failed:', result.error);
        // Still save the original input data even if AI processing fails
        setVariables(prev => ({
          ...prev,
          [aiConfig.data]: inputData
        }));
      }
    } catch (error) {
      console.error('AI processing error:', error);
      // Fallback to saving original input data
      setVariables(prev => ({
        ...prev,
        [aiConfig.data]: inputData
      }));
    }
  };

  const processBulletPointsData = (rawInput: string, dataFormat: "text" | "array" | "kv" = "text") => {
    try {
      // Parse the Draft.js content to get plain text
      const rawContent = JSON.parse(rawInput);
      const contentState = convertFromRaw(rawContent);
      const plainText = contentState.getPlainText();
      
      if (dataFormat === "text") {
        return plainText;
      }
      
      // Split into lines and filter empty ones
      const lines = plainText.split('\n').filter((line: string) => line.trim() !== '');
      
      if (dataFormat === "array") {
        return lines;
      } else if (dataFormat === "kv") {
        // Convert to key-value objects with empty values for now
        return lines.map((line: string) => ({ key: line, value: "" }));
      }
      
      return plainText;
    } catch {
      // If parsing fails, fall back to text format
      return rawInput;
    }
  };

  useEffect(() => {
    const handleKeyPress = (event: KeyboardEvent) => {
      if (event.key === "1") {
        setIsDebugModalOpen(true);
        return;
      }
      
      if (event.key === "Enter") {
        if (isWaitingForInput) {
          // Only submit on Command+Enter (Mac) or Ctrl+Enter (Windows/Linux)
          if (event.metaKey || event.ctrlKey) {
            // prevent the Enter from bleeding into the newly focused editor
            event.preventDefault();
            event.stopPropagation();
            // Save the input and continue
            const currentItem = typedData.flow[currentIndex - 1] as FlowItem;
            if (currentItem?.type === "text-input" && currentItem.data) {
              // Process the input data based on format
              const processedData = processBulletPointsData(currentInput, currentItem.dataFormat);
              
              // Save the processed data
              setVariables(prev => ({
                ...prev,
                [currentItem.data!]: processedData
              }));
              
              // Process with AI if configured
              if (currentItem.ai) {
                processWithAI(currentInput, currentItem.ai);
              }
            }
            setIsWaitingForInput(false);
            setCurrentInput("");
            
            // Automatically move to next item if available
            if (currentIndex < typedData.flow.length) {
              const nextItem = typedData.flow[currentIndex] as FlowItem;
              // Force dim state immediately to avoid flash before animation hook runs
              setAnimatingTrue();
              setDisplayedItems((prev: FlowItem[]) => [...prev, nextItem]);
              setCurrentIndex(prev => prev + 1);
              // brief suppression window to avoid ghost Enter creating newline in new editor
              suppressEnterUntilRef.current = Date.now() + 300;
              // lock dimming state briefly to avoid flicker during rapid transitions
              dimmingLockUntilRef.current = Date.now() + 800;
              
              // If next item is also text-input, wait for input
              if (nextItem.type === "text-input") {
                setIsWaitingForInput(true);
              }
            }
          }
        } else if (currentIndex < typedData.flow.length) {
          // Check if current displayed item is select-card-stack (let it handle submission)
          if (displayedItems.length > 0) {
            const lastItem = displayedItems[displayedItems.length - 1] as FlowItem;
            if (lastItem?.type === "select-card-stack") {
              // Don't proceed - let select-card-stack handle its own submission
              return;
            }
          }
          
          // prevent default to avoid the Enter key affecting the next focused editor
          event.preventDefault();
          event.stopPropagation();
          const currentItem = typedData.flow[currentIndex] as FlowItem;
          // Force dim state immediately to avoid flash before animation hook runs
          setAnimatingTrue();
          setDisplayedItems((prev: FlowItem[]) => [...prev, currentItem]);
          setCurrentIndex(prev => prev + 1);
          // brief suppression window to avoid ghost Enter creating newline in new editor
          suppressEnterUntilRef.current = Date.now() + 300;
          // lock dimming state briefly to avoid flicker during rapid transitions
          dimmingLockUntilRef.current = Date.now() + 800;
          
          // If it's a text-input, wait for user input
          if (currentItem.type === "text-input") {
            setIsWaitingForInput(true);
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyPress);
    return () => window.removeEventListener("keydown", handleKeyPress);
  }, [currentIndex, isWaitingForInput, currentInput, typedData.flow]);

  // Auto-focus input when waiting for input
  useEffect(() => {
    if (isWaitingForInput) {
      // Draft.js will handle focus automatically when component mounts
    }
  }, [isWaitingForInput]);

  // Auto-show first block on page load
  useEffect(() => {
    if (currentIndex === 0 && typedData.flow.length > 0) {
      const firstItem = typedData.flow[0] as FlowItem;
      setDisplayedItems([firstItem]);
      setCurrentIndex(1);
      
      // If first item is text-input, wait for input
      if (firstItem.type === "text-input") {
        setIsWaitingForInput(true);
      }
    }
  }, [typedData.flow, currentIndex]);

  // Scroll to top on page load/reload
  useEffect(() => {
    // Use GSAP for more reliable scrolling
    gsap.to(window, {
      scrollTo: 0,
      duration: 0,
      ease: "none"
    });
    
    // Also use setTimeout as backup
    setTimeout(() => {
      gsap.to(window, {
        scrollTo: 0,
        duration: 0,
        ease: "none"
      });
    }, 100);
  }, []);

  useEffect(() => {
    if (displayedItems.length > 0) {
      const latestIndex = displayedItems.length - 1;
      const latestElement = textBlocksRef.current[latestIndex];
      
      if (latestElement) {
        // Animate the new text block
        const currentItem = typedData.flow[currentIndex - 1];
        
        if (currentItem?.type === "text" || currentItem?.type === "heading") {
          // Only animate text blocks and headings, not input fields
          setIsAnimating(true);
          const split = new SplitText(latestElement, { type: "words" });
          const words = split.words;
          
          // Set initial state
          gsap.set(words, { opacity: 0, y: 50 });
          
          // Animate words in with delay
          setTimeout(() => {
            gsap.to(words, {
              opacity: 1,
              y: 0,
              duration: 1.2,
              stagger: 0.015,
              ease: "power2.out",
              onComplete: () => {
                setAnimatingComplete();
              }
            });
          }, 200);
        } else if (currentItem?.type === "text-input" || currentItem?.type === "select-card-stack") {
          // For text-input and select-card-stack blocks, animate the prompt text immediately
          setAnimatingTrue();
          const promptElement = latestElement.querySelector('.prompt-text');
          if (promptElement) {
            const split = new SplitText(promptElement, { type: "words" });
            const words = split.words;
            
            // Set initial state
            gsap.set(words, { opacity: 0, y: 50 });
            
            // Animate words in immediately (no delay)
            gsap.to(words, {
              opacity: 1,
              y: 0,
              duration: 1.2,
              stagger: 0.01,
              ease: "power2.out",
              onComplete: () => {
                setAnimatingComplete();
              }
            });
          } else {
            // If no prompt element, just set animating to false
            setAnimatingComplete();
          }
          
          // Ensure the rest of the element is visible
          gsap.set(latestElement, { opacity: 1 });
        }

        // Auto-scroll to center the latest text
        if (latestIndex > 0) {
          const windowHeight = window.innerHeight;
          const elementTop = latestElement.offsetTop;
          const elementHeight = latestElement.offsetHeight;
          
          let scrollTo;
          if (currentItem?.type === "heading") {
            // For headings, scroll to show the heading at the top of viewport
            // since the heading centers itself with padding
            scrollTo = elementTop;
          } else {
            // For other blocks, use normal centering
            scrollTo = elementTop - (windowHeight / 2) + (elementHeight / 2);
          }
          
          gsap.to(window, {
            scrollTo: scrollTo,
            duration: 1,
            ease: "power2.inOut"
          });
        }
      }
    }
  }, [displayedItems, typedData.flow, currentIndex]);

  // Handle opacity animations for blocks (dim true/false)
  useLayoutEffect(() => {
    const updateOpacity = () => {
      if (displayedItems.length === 0) return;

      const latestIndex = displayedItems.length - 1;
      const latestElement = textBlocksRef.current[latestIndex];
      if (!latestElement) return;

      const windowHeight = window.innerHeight;
      const latestRect = latestElement.getBoundingClientRect();
      const latestTop = latestRect.top;

      // Check if reference block is above 50vh (relative to viewport)
      const isReferenceAbove50vh = latestTop < windowHeight * 0.5;
      const isDimmingLocked = Date.now() < dimmingLockUntilRef.current;
      const shouldDim = isDimmingLocked || isReferenceAbove50vh;

      textBlocksRef.current.forEach((element, index) => {
        if (!element) return;
        
        if (shouldDim) {
          // If reference block is above 50vh, latest block is full opacity, others are 20%
          const latestIndex = displayedItems.length - 1;
          const targetOpacity = index === latestIndex ? 1 : 0.25;
          gsap.to(element, {
            opacity: targetOpacity,
            duration: 0.2,
            ease: "power1.inOut",
            overwrite: "auto"
          });
        } else {
          // Otherwise, make everything full opacity
          gsap.to(element, {
            opacity: 1,
            duration: 0.5,
            ease: "power2.out",
            overwrite: "auto"
          });
        }
      });
    };

    const handleScroll = () => updateOpacity();
    updateOpacity();
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, [displayedItems, isAnimating]);

  const renderBlock = (item: FlowItem, index: number) => {
    const isActive = isWaitingForInput && index === displayedItems.length - 1;
    
    switch (item.type) {
      case "text":
        return <TextBlock content={item.content} data={item.data} variables={variables} />;
      case "heading":
        return <HeadingBlock topText={item.topText!} mainText={item.mainText!} variables={variables} />;
      case "text-input":
        return (
          <TextInputBlock
            prompt={item.prompt!}
            inputType={item.inputType!}
            data={item.data!}
            value={isActive ? currentInput : (typeof variables[item.data!] === 'string' ? variables[item.data!] as string : "")}
            onChange={setCurrentInput}
            isActive={isActive}
            suppressUntilTs={suppressEnterUntilRef.current}
            variables={variables}
          />
        );
      case "card-stack":
        return <CardStackBlock data={item.data} variables={variables} topText={item.topText} bottomText={item.bottomText} />;
      case "select-card-stack":
        return (
          <SelectCardStackBlock 
            prompt={item.prompt}
            data={item.data} 
            variables={variables} 
            topText={item.topText} 
            bottomText={item.bottomText}
            selectType={item.selectType}
            limit={item.limit}
            onSubmit={(selected) => {
              // Store selected cards in variables
              const writeKey = item.dataWrite || item.data;
              if (writeKey) {
                const newVariables = { ...variables };
                newVariables[writeKey] = selected.map(c => c.textContent);
                setVariables(newVariables);
                
                // Move to next item
                if (currentIndex < typedData.flow.length) {
                  const nextItem = typedData.flow[currentIndex] as FlowItem;
                  // Force dim state immediately to avoid flash before animation hook runs
                  setAnimatingTrue();
                  setDisplayedItems((prev: FlowItem[]) => [...prev, nextItem]);
                  setCurrentIndex(prev => prev + 1);
                  // brief suppression window to avoid ghost Enter creating newline in new editor
                  suppressEnterUntilRef.current = Date.now() + 300;
                  // lock dimming state briefly to avoid flicker during rapid transitions
                  dimmingLockUntilRef.current = Date.now() + 800;
                  
                  // If next item is text-input, wait for input
                  if (nextItem.type === "text-input") {
                    setIsWaitingForInput(true);
                  }
                }
              }
            }}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 font-sans dark:bg-black">
      <main className="w-full px-8">
        <div className={`flex flex-col gap-16 ${displayedItems.length > 1 ? 'pb-[50vh]' : ''}`}>
          {displayedItems.map((item, index) => (
            <div
              key={index}
              ref={el => { textBlocksRef.current[index] = el; }}
              className="text-3xl text-gray-800 dark:text-gray-200 whitespace-normal break-normal font-serif"
            >
              {renderBlock(item, index)}
            </div>
          ))}
        </div>
      </main>
      
      {/* Fixed Enter indicator */}
      {currentIndex < typedData.flow.length && (
        <div className="fixed bottom-6 right-6 text-xs text-gray-400 dark:text-gray-500 font-inter">
          {isWaitingForInput ? "⌘+Enter" : "Enter"}
        </div>
      )}
      
      {/* Debug Modal */}
      <DebugModal 
        isOpen={isDebugModalOpen}
        onClose={() => setIsDebugModalOpen(false)}
        data={variables}
      />
    </div>
  );
}
