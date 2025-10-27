"use client";

import { useState, useEffect, useRef, useLayoutEffect } from "react";
import { gsap } from "gsap";
import { SplitText } from "gsap/SplitText";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { convertFromRaw } from "draft-js";
import { stateToHTML } from "draft-js-export-html";
import fearData from "../fear.json";
import DraftEditor from "../components/DraftEditor";

// Register GSAP plugins
gsap.registerPlugin(SplitText, ScrollToPlugin);

interface FlowItem {
  type: "text" | "text-input" | "heading";
  content?: string;
  prompt?: string;
  inputType?: "bullet-points" | "paragraph" | "single-line";
  variable?: string;
  topText?: string;
  mainText?: string;
}

interface FearData {
  flow: FlowItem[];
  variables: Record<string, string>;
}

export default function Home() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [displayedItems, setDisplayedItems] = useState<FlowItem[]>([]);
  const [variables, setVariables] = useState<Record<string, string>>(fearData.variables);
  const [isWaitingForInput, setIsWaitingForInput] = useState(false);
  const [currentInput, setCurrentInput] = useState("");
  const [isAnimating, setIsAnimating] = useState(false);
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

  useEffect(() => {
    const handleKeyPress = (event: KeyboardEvent) => {
        if (event.key === "Enter") {
          if (isWaitingForInput) {
            // Only submit on Command+Enter (Mac) or Ctrl+Enter (Windows/Linux)
            if (event.metaKey || event.ctrlKey) {
              // prevent the Enter from bleeding into the newly focused editor
              event.preventDefault();
              event.stopPropagation();
              // Save the input and continue
              const currentItem = fearData.flow[currentIndex - 1] as FlowItem;
              if (currentItem?.type === "text-input" && currentItem.variable) {
                setVariables(prev => ({
                  ...prev,
                  [currentItem.variable!]: currentInput
                }));
              }
              setIsWaitingForInput(false);
              setCurrentInput("");
              
              // Automatically move to next item if available
              if (currentIndex < fearData.flow.length) {
                const nextItem = fearData.flow[currentIndex] as FlowItem;
                // Force dim state immediately to avoid flash before animation hook runs
                setAnimatingTrue();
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
          } else if (currentIndex < fearData.flow.length) {
          // prevent default to avoid the Enter key affecting the next focused editor
          event.preventDefault();
          event.stopPropagation();
          const currentItem = fearData.flow[currentIndex] as FlowItem;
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
  }, [currentIndex, isWaitingForInput, currentInput]);

  // Auto-focus input when waiting for input
  useEffect(() => {
    if (isWaitingForInput) {
      // Draft.js will handle focus automatically when component mounts
    }
  }, [isWaitingForInput]);

  // Auto-show first block on page load
  useEffect(() => {
    if (currentIndex === 0 && fearData.flow.length > 0) {
      const firstItem = fearData.flow[0] as FlowItem;
      setDisplayedItems([firstItem]);
      setCurrentIndex(1);
      
      // If first item is text-input, wait for input
      if (firstItem.type === "text-input") {
        setIsWaitingForInput(true);
      }
    }
  }, []);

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
        // For the first element, adjust its position to be centered
        if (latestIndex === 0) {
          const windowHeight = window.innerHeight;
          const elementHeight = latestElement.offsetHeight;
          const centerOffset = (windowHeight - elementHeight) / 2;
          latestElement.style.marginTop = `${centerOffset}px`;
        }

        // Animate the new text block
        const currentItem = fearData.flow[currentIndex - 1];
        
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
        } else if (currentItem?.type === "text-input") {
          // For text-input blocks, animate the prompt text immediately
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

        // Auto-scroll to center the latest text (skip for first element since we positioned it manually)
        if (latestIndex > 0) {
          const windowHeight = window.innerHeight;
          const elementTop = latestElement.offsetTop;
          const elementHeight = latestElement.offsetHeight;
          const scrollTo = elementTop - (windowHeight / 2) + (elementHeight / 2);
          
          gsap.to(window, {
            scrollTo: scrollTo,
            duration: 1,
            ease: "power2.inOut"
          });
        }
      }
    }
  }, [displayedItems]);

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
          console.log(`Block ${index}: opacity 1 (below 50vh)`);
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

  return (
    <div className="min-h-screen bg-zinc-50 font-sans dark:bg-black">
      <main className="w-full max-w-4xl mx-auto px-8">
        <div className={`flex flex-col gap-16 ${displayedItems.length > 1 ? 'pb-[50vh]' : ''}`}>
          {displayedItems.map((item, index) => (
            <div
              key={index}
              ref={el => { textBlocksRef.current[index] = el; }}
              className="p-12 text-3xl text-gray-800 dark:text-gray-200 whitespace-normal break-normal font-serif"
            >
              {item.type === "text" && item.content && (
                item.content.split('\n').map((line, lineIndex) => (
                  <span key={lineIndex}>
                    {line}
                    {lineIndex < item.content!.split('\n').length - 1 && <br />}
                  </span>
                ))
              )}
              {item.type === "text-input" && (
                <div className="space-y-4">
                  <div className="prompt-text text-gray-600 dark:text-gray-400 italic">
                    {item.prompt}
                  </div>
                  {variables[item.variable!] && (
                    <div className="text-gray-800 dark:text-gray-200 font-serif text-3xl leading-relaxed">
                      {item.inputType === "bullet-points" ? (
                        <div className="whitespace-pre-wrap">
                          {(() => {
                            try {
                              const rawContent = JSON.parse(variables[item.variable!]);
                              const contentState = convertFromRaw(rawContent);
                              const plainText = contentState.getPlainText();
                              
                              // Convert to bullet points manually
                              const lines = plainText.split('\n').filter((line: string) => line.trim() !== '');
                              return (
                                <ul className="bullet-list-item">
                                  {lines.map((line: string, index: number) => (
                                    <li key={index}>{line}</li>
                                  ))}
                                </ul>
                              );
                            } catch {
                              return variables[item.variable!];
                            }
                          })()}
                        </div>
                      ) : (
                        <div className="whitespace-pre-wrap">
                          {(() => {
                            try {
                              const rawContent = JSON.parse(variables[item.variable!]);
                              const contentState = convertFromRaw(rawContent);
                              return contentState.getPlainText();
                            } catch {
                              return variables[item.variable!];
                            }
                          })()}
                        </div>
                      )}
                    </div>
                  )}
                  {/* Show input field if this is the current item waiting for input */}
                  {isWaitingForInput && index === displayedItems.length - 1 && (
                    <div className="space-y-2">
                      {item.inputType === "bullet-points" ? (
                        <DraftEditor
                          value={currentInput}
                          onChange={setCurrentInput}
                          placeholder="        Enter each point on a new line..."
                          inputType="bullet-points"
                          suppressUntilTs={suppressEnterUntilRef.current}
                        />
                      ) : item.inputType === "paragraph" ? (
                        <DraftEditor
                          value={currentInput}
                          onChange={setCurrentInput}
                          placeholder="Write your response here..."
                          inputType="paragraph"
                          suppressUntilTs={suppressEnterUntilRef.current}
                        />
                      ) : (
                        <input
                          ref={singleLineInputRef}
                          type="text"
                          value={currentInput}
                          onChange={(e) => setCurrentInput(e.target.value)}
                          className="w-full p-0 border-0 bg-transparent text-gray-800 dark:text-gray-200 font-serif text-3xl focus:outline-none"
                          placeholder="Enter your response..."
                        />
                      )}
                    </div>
                  )}
                </div>
              )}
              {item.type === "heading" && (
                <div className="text-center space-y-2">
                  <div className="text-sm text-gray-700 dark:text-gray-400 uppercase tracking-wider">
                    {item.topText}
                  </div>
                  <div className="text-7xl text-gray-900 dark:text-gray-100">
                    {item.mainText}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </main>
      
      {/* Fixed Enter indicator */}
      {currentIndex < fearData.flow.length && (
        <div className="fixed bottom-6 right-6 text-xs text-gray-400 dark:text-gray-500 font-inter">
          {isWaitingForInput ? "⌘+Enter" : "Enter"}
        </div>
      )}
    </div>
  );
}
