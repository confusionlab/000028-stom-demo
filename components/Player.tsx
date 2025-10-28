"use client";

import React, { useState, useEffect, useRef, useLayoutEffect, useMemo } from "react";
import { gsap } from "gsap";
import { SplitText } from "gsap/SplitText";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { convertFromRaw } from 'draft-js';
import { TextBlock, HeadingBlock, TextInputBlock, CardStackBlock, SelectCardStackBlock, BackgroundBlock } from './blocks';
import DebugModal from './DebugModal';
import { getContrastColor } from '../lib/contrast';

// Register GSAP plugins
gsap.registerPlugin(SplitText, ScrollToPlugin);

interface AIProcessingConfig {
  prompt: string;
  data: string;
}

interface FlowItem {
  type: "text" | "text-input" | "heading" | "card-stack" | "select-card-stack" | "background";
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
  color?: string;
  image?: string;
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
  const [currentBackground, setCurrentBackground] = useState<{ color?: string; image?: string }>({});
  const textBlocksRef = useRef<(HTMLDivElement | null)[]>([]);
  const backgroundRefs = useRef<(HTMLDivElement | null)[]>([]);
  const singleLineInputRef = useRef<HTMLInputElement | null>(null);
  const suppressEnterUntilRef = useRef<number>(0);
  const dimmingLockUntilRef = useRef<number>(0);
  const animatingCountRef = useRef(0);
  const imageLayerARef = useRef<HTMLDivElement | null>(null);
  const imageLayerBRef = useRef<HTMLDivElement | null>(null);
  const activeImageLayerRef = useRef<'A' | 'B'>('A');
  const hasInitializedImageRef = useRef(false);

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
              // Skip background blocks automatically
              let nextIndex = currentIndex;
              let nextItem = typedData.flow[nextIndex] as FlowItem;
              const backgroundBlocksToAdd: FlowItem[] = [];
              
              // Collect all consecutive background blocks first
              while (nextItem?.type === "background" && nextIndex < typedData.flow.length) {
                backgroundBlocksToAdd.push(nextItem);
                nextIndex += 1;
                nextItem = typedData.flow[nextIndex] as FlowItem;
              }
              
              if (nextIndex < typedData.flow.length && nextItem) {
                // Force dim state immediately to avoid flash before animation hook runs
                setAnimatingTrue();
                // Add all background blocks and the next non-background block in one update
                setDisplayedItems((prev: FlowItem[]) => [...prev, ...backgroundBlocksToAdd, nextItem]);
                setCurrentIndex(nextIndex + 1);
                // brief suppression window to avoid ghost Enter creating newline in new editor
                suppressEnterUntilRef.current = Date.now() + 300;
                // lock dimming state briefly to avoid flicker during rapid transitions
                dimmingLockUntilRef.current = Date.now() + 800;
                
                // If next item is also text-input, wait for input
                if (nextItem.type === "text-input") {
                  setIsWaitingForInput(true);
                }
              } else {
                setCurrentIndex(nextIndex);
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
          
          // Skip background blocks automatically
          let nextIndex = currentIndex;
          let nextItem = typedData.flow[nextIndex] as FlowItem;
          const backgroundBlocksToAdd: FlowItem[] = [];
          
          // Collect all consecutive background blocks first
          while (nextItem?.type === "background" && nextIndex < typedData.flow.length) {
            backgroundBlocksToAdd.push(nextItem);
            nextIndex += 1;
            nextItem = typedData.flow[nextIndex] as FlowItem;
          }
          
          if (nextIndex < typedData.flow.length && nextItem) {
            const currentItem = nextItem;
            // Force dim state immediately to avoid flash before animation hook runs
            setAnimatingTrue();
            // Add all background blocks and the next non-background block in one update
            setDisplayedItems((prev: FlowItem[]) => [...prev, ...backgroundBlocksToAdd, currentItem]);
            setCurrentIndex(nextIndex + 1);
            // brief suppression window to avoid ghost Enter creating newline in new editor
            suppressEnterUntilRef.current = Date.now() + 300;
            // lock dimming state briefly to avoid flicker during rapid transitions
            dimmingLockUntilRef.current = Date.now() + 800;
            
            // If it's a text-input, wait for user input
            if (currentItem.type === "text-input") {
              setIsWaitingForInput(true);
            }
          } else {
            setCurrentIndex(nextIndex);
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
      // Skip background blocks at the start
      let firstIndex = 0;
      let firstItem = typedData.flow[firstIndex] as FlowItem;
      const initialItems: FlowItem[] = [];
      
      while (firstItem?.type === "background" && firstIndex < typedData.flow.length) {
        initialItems.push(firstItem);
        // Set initial background if it's the first block
        if (firstIndex === 0 && (firstItem.color || firstItem.image)) {
          setCurrentBackground({ color: firstItem.color, image: firstItem.image });
        }
        firstIndex += 1;
        firstItem = typedData.flow[firstIndex] as FlowItem;
      }
      
      if (firstItem) {
        initialItems.push(firstItem);
        setDisplayedItems(initialItems);
        setCurrentIndex(firstIndex + 1);
        
        // If first item is text-input, wait for input
        if (firstItem.type === "text-input") {
          setIsWaitingForInput(true);
        }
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
      // Find the latest non-background block
      let latestIndex = displayedItems.length - 1;
      while (latestIndex >= 0 && displayedItems[latestIndex]?.type === "background") {
        latestIndex -= 1;
      }
      
      if (latestIndex < 0) return;
      
      // Map displayedItems index to textBlocksRef index
      let textBlockIndex = 0;
      for (let i = 0; i < latestIndex; i++) {
        if (displayedItems[i]?.type !== "background") {
          textBlockIndex += 1;
        }
      }
      
      const latestElement = textBlocksRef.current[textBlockIndex];
      
      if (latestElement) {
        // Animate the new text block
        const currentItem = displayedItems[latestIndex];
        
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
        // Count how many non-background blocks have appeared before this one
        let nonBgBlockCount = 0;
        for (let i = 0; i < latestIndex; i++) {
          if (displayedItems[i]?.type !== "background") {
            nonBgBlockCount += 1;
          }
        }
        
        if (nonBgBlockCount > 0) {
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
  }, [displayedItems, currentIndex]);

  // Handle opacity animations for blocks (dim true/false)
  useLayoutEffect(() => {
    const updateOpacity = () => {
      if (displayedItems.length === 0) return;

      // Find the latest non-background block and its textBlocksRef index
      let latestNonBgIndex = displayedItems.length - 1;
      while (latestNonBgIndex >= 0 && displayedItems[latestNonBgIndex]?.type === "background") {
        latestNonBgIndex -= 1;
      }
      
      if (latestNonBgIndex < 0) return;
      
      // Map displayedItems index to textBlocksRef index (skip background blocks)
      let textBlockRefIndex = 0;
      for (let i = 0; i < latestNonBgIndex; i++) {
        if (displayedItems[i]?.type !== "background") {
          textBlockRefIndex += 1;
        }
      }
      
      const latestElement = textBlocksRef.current[textBlockRefIndex];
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
          const targetOpacity = index === textBlockRefIndex ? 1 : 0.25;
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

  // Handle background changes based on scroll position
  useLayoutEffect(() => {
    const updateBackground = () => {
      const viewportCenterY = window.innerHeight * 0.5;
      
      // Find the last background marker that we've scrolled past
      let activeBackground: { color?: string; image?: string } = {};
      
      // Iterate through displayedItems to find background blocks
      displayedItems.forEach((item, index) => {
        if (item.type !== "background") return;
        
        const element = backgroundRefs.current[index];
        if (!element) return;
        
        const rect = element.getBoundingClientRect();
        const elementCenterY = rect.top + rect.height / 2;
        
        // If the marker's center is above the viewport center (halfway screen), use this background
        if (elementCenterY <= viewportCenterY) {
          // Use item properties directly instead of data attributes
          if (item.color || item.image) {
            activeBackground = { 
              color: item.color || undefined, 
              image: item.image || undefined 
            };
          }
        }
      });
      
      // Update background only if it actually changes
      // Use functional setState to avoid stale closures and prevent update loops
      if (activeBackground.color || activeBackground.image) {
        setCurrentBackground(prev => {
          const nextColor = activeBackground.color || undefined;
          const nextImage = activeBackground.image || undefined;
          const isSame = (prev.color || "") === (nextColor || "") && (prev.image || "") === (nextImage || "");
          return isSame ? prev : { color: nextColor, image: nextImage };
        });
      } else if (displayedItems.length > 0) {
        // If no background found, check if first item is a background (for initial state)
        const firstItem = displayedItems[0];
        if (firstItem?.type === "background" && (firstItem.color || firstItem.image)) {
          setCurrentBackground(prev => {
            const nextColor = firstItem.color || undefined;
            const nextImage = firstItem.image || undefined;
            const isSame = (prev.color || "") === (nextColor || "") && (prev.image || "") === (nextImage || "");
            return isSame ? prev : { color: nextColor, image: nextImage };
          });
        }
      }
    };

    const handleScroll = () => updateBackground();
    // Small delay to ensure refs are set
    setTimeout(updateBackground, 100);
    updateBackground();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [displayedItems]);

  const renderBlock = (item: FlowItem, index: number) => {
    const isActive = isWaitingForInput && index === displayedItems.length - 1;
    
    switch (item.type) {
      case "text":
        return <TextBlock content={item.content} data={item.data} variables={variables} textColor={textColor} />;
      case "heading":
        return <HeadingBlock topText={item.topText!} mainText={item.mainText!} variables={variables} textColor={textColor} />;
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
            textColor={textColor}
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
                  // Skip background blocks automatically
                  let nextIndex = currentIndex;
                  let nextItem = typedData.flow[nextIndex] as FlowItem;
                  const backgroundBlocksToAdd: FlowItem[] = [];
                  
                  // Collect all consecutive background blocks first
                  while (nextItem?.type === "background" && nextIndex < typedData.flow.length) {
                    backgroundBlocksToAdd.push(nextItem);
                    nextIndex += 1;
                    nextItem = typedData.flow[nextIndex] as FlowItem;
                  }
                  
                  if (nextIndex < typedData.flow.length && nextItem) {
                    // Force dim state immediately to avoid flash before animation hook runs
                    setAnimatingTrue();
                    // Add all background blocks and the next non-background block in one update
                    setDisplayedItems((prev: FlowItem[]) => [...prev, ...backgroundBlocksToAdd, nextItem]);
                    setCurrentIndex(nextIndex + 1);
                    // brief suppression window to avoid ghost Enter creating newline in new editor
                    suppressEnterUntilRef.current = Date.now() + 300;
                    // lock dimming state briefly to avoid flicker during rapid transitions
                    dimmingLockUntilRef.current = Date.now() + 800;
                    
                    // If next item is text-input, wait for input
                    if (nextItem.type === "text-input") {
                      setIsWaitingForInput(true);
                    }
                  } else {
                    setCurrentIndex(nextIndex);
                  }
                }
              }
            }}
          />
        );
      case "background":
        // Background blocks are handled separately in the map, so this shouldn't be called
        return null;
      default:
        return null;
    }
  };

  // Calculate best text color based on background
  const textColor = useMemo(() => {
    if (currentBackground.color) {
      return getContrastColor(currentBackground.color);
    } else if (currentBackground.image) {
      // For images, default to white (can be improved with image analysis later)
      return 'white';
    }
    return 'black'; // Default fallback
  }, [currentBackground.color, currentBackground.image]);

  // Build background style with smooth transitions
  const backgroundStyle: React.CSSProperties = {
    transition: 'background-color 0.8s ease',
    minHeight: '100vh',
  };
  
  if (currentBackground.color) {
    backgroundStyle.backgroundColor = currentBackground.color;
  } else if (!currentBackground.image) {
    // Default fallback if no color or image is set
    backgroundStyle.backgroundColor = 'rgb(250 250 250)'; // zinc-50
  }

  // Cross-fade background images using two fixed layers
  useEffect(() => {
    const imageUrl = currentBackground.image;
    const layerA = imageLayerARef.current;
    const layerB = imageLayerBRef.current;
    if (!layerA || !layerB) return;

    const duration = 0.8;

    // If no image, fade out both layers (reveals color background)
    if (!imageUrl) {
      gsap.to([layerA, layerB], { opacity: 0, duration, ease: 'power2.out', overwrite: 'auto' });
      return;
    }

    const currentActive = activeImageLayerRef.current;
    const incoming = currentActive === 'A' ? layerB : layerA;
    const outgoing = currentActive === 'A' ? layerA : layerB;

    // Prepare incoming layer
    incoming.style.backgroundImage = `url(${imageUrl})`;
    incoming.style.backgroundSize = 'cover';
    incoming.style.backgroundPosition = 'center';
    incoming.style.backgroundRepeat = 'no-repeat';
    gsap.set(incoming, { opacity: 0 });

    // First-time init: just fade in without cross-fading
    if (!hasInitializedImageRef.current) {
      gsap.set(outgoing, { opacity: 0 });
      gsap.to(incoming, { opacity: 1, duration, ease: 'power2.out', overwrite: 'auto' });
      activeImageLayerRef.current = currentActive === 'A' ? 'B' : 'A';
      hasInitializedImageRef.current = true;
      return;
    }

    // Cross-fade between layers
    gsap.to(outgoing, { opacity: 0, duration, ease: 'power2.out', overwrite: 'auto' });
    gsap.to(incoming, { opacity: 1, duration, ease: 'power2.out', overwrite: 'auto' });
    activeImageLayerRef.current = currentActive === 'A' ? 'B' : 'A';
  }, [currentBackground.image]);

  return (
    <div 
      className="font-sans relative"
      style={backgroundStyle}
    >
      {/* Image layers for cross-fade (fixed to emulate background-attachment: fixed) */}
      <div
        ref={imageLayerARef}
        className="pointer-events-none fixed inset-0 z-0"
        style={{ backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat', opacity: 0 }}
        aria-hidden="true"
      />
      <div
        ref={imageLayerBRef}
        className="pointer-events-none fixed inset-0 z-0"
        style={{ backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat', opacity: 0 }}
        aria-hidden="true"
      />

      <main className="relative z-10 w-full px-8">
        <div className={`flex flex-col ${displayedItems.length > 1 ? 'pb-[50vh]' : ''}`}>
          {displayedItems.map((item, index) => {
            if (item.type === "background") {
              // Background blocks are rendered as invisible markers without spacing
              return (
                <BackgroundBlock
                  key={index}
                  ref={el => { backgroundRefs.current[index] = el; }}
                  color={item.color}
                  image={item.image}
                />
              );
            }
            // Add gap before non-background blocks (except the first one)
            const isFirstNonBgBlock = index === 0 || displayedItems.slice(0, index).every(item => item.type === "background");
            return (
              <div
                key={index}
                ref={el => { 
                  // Map displayedItems index to textBlocksRef index (skip background blocks)
                  let textBlockIndex = 0;
                  for (let i = 0; i < index; i++) {
                    if (displayedItems[i]?.type !== "background") {
                      textBlockIndex += 1;
                    }
                  }
                  textBlocksRef.current[textBlockIndex] = el;
                }}
                className={`text-3xl whitespace-normal break-normal font-serif ${!isFirstNonBgBlock ? 'mt-16' : ''}`}
                style={{ color: textColor === 'white' ? '#ffffff' : '#1f2937', transition: 'color 0.3s ease' }}
              >
                {renderBlock(item, index)}
              </div>
            );
          })}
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
