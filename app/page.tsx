"use client";

import { useState, useEffect, useRef } from "react";
import { gsap } from "gsap";
import { SplitText } from "gsap/SplitText";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import fearData from "../fear.json";

// Register GSAP plugins
gsap.registerPlugin(SplitText, ScrollToPlugin);

interface FlowItem {
  type: "text" | "text-input";
  content?: string;
  prompt?: string;
  inputType?: "bullet-points" | "paragraph" | "single-line";
  variable?: string;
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
  const textBlocksRef = useRef<(HTMLDivElement | null)[]>([]);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const handleKeyPress = (event: KeyboardEvent) => {
        if (event.key === "Enter") {
          if (isWaitingForInput) {
            // Only submit on Command+Enter (Mac) or Ctrl+Enter (Windows/Linux)
            if (event.metaKey || event.ctrlKey) {
              // Save the input and continue
              const currentItem = fearData.flow[currentIndex - 1];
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
                const nextItem = fearData.flow[currentIndex];
                setDisplayedItems(prev => [...prev, nextItem]);
                setCurrentIndex(prev => prev + 1);
                
                // If next item is also text-input, wait for input
                if (nextItem.type === "text-input") {
                  setIsWaitingForInput(true);
                }
              }
            }
          } else if (currentIndex < fearData.flow.length) {
          const currentItem = fearData.flow[currentIndex];
          setDisplayedItems(prev => [...prev, currentItem]);
          setCurrentIndex(prev => prev + 1);
          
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
    if (isWaitingForInput && inputRef.current) {
      // Set initial opacity to 0 for fade-in animation
      gsap.set(inputRef.current, { opacity: 0 });
      
      // Small delay to ensure DOM is updated
      setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
    }
  }, [isWaitingForInput]);

  // Auto-show first block on page load
  useEffect(() => {
    if (currentIndex === 0 && fearData.flow.length > 0) {
      const firstItem = fearData.flow[0];
      setDisplayedItems([firstItem]);
      setCurrentIndex(1);
      
      // If first item is text-input, wait for input
      if (firstItem.type === "text-input") {
        setIsWaitingForInput(true);
      }
    }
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
        const split = new SplitText(latestElement, { type: "words" });
        const words = split.words;
        
        // Set initial state
        gsap.set(words, { opacity: 0, y: 50 });
        
        // Animate words in with delay
        setTimeout(() => {
          gsap.to(words, {
            opacity: 1,
            y: 0,
            duration: 0.8,
            stagger: 0.01,
            ease: "power2.out",
            onComplete: () => {
              // After text animation completes, fade in input field if it's a text-input
              const currentItem = fearData.flow[currentIndex - 1];
              if (currentItem?.type === "text-input" && inputRef.current) {
                gsap.set(inputRef.current, { opacity: 0 });
                gsap.to(inputRef.current, {
                  opacity: 1,
                  duration: 0.5,
                  ease: "power2.out"
                });
              }
            }
          });
        }, 200);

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

  return (
    <div className="min-h-screen bg-zinc-50 font-sans dark:bg-black">
      <main className="w-full max-w-4xl mx-auto px-8">
        <div className="flex flex-col gap-16 pb-[50vh]">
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
                  <div className="text-gray-600 dark:text-gray-400 italic">
                    {item.prompt}
                  </div>
                  {variables[item.variable!] && (
                    <div className="text-gray-700 dark:text-gray-300">
                      {item.inputType === "bullet-points" ? (
                        <ul className="list-disc list-inside space-y-2">
                          {variables[item.variable!].split('\n').map((point, i) => (
                            <li key={i}>{point.trim()}</li>
                          ))}
                        </ul>
                      ) : (
                        <div className="whitespace-pre-wrap">
                          {variables[item.variable!]}
                        </div>
                      )}
                    </div>
                  )}
                  {/* Show input field if this is the current item waiting for input */}
                  {isWaitingForInput && index === displayedItems.length - 1 && (
                    <div className="space-y-2">
                      {item.inputType === "bullet-points" ? (
                        <div className="relative">
                          {/* Hidden textarea for input */}
                          <textarea
                            ref={inputRef}
                            value={currentInput}
                            onChange={(e) => {
                              setCurrentInput(e.target.value);
                              // Auto-resize textarea
                              e.target.style.height = 'auto';
                              e.target.style.height = Math.max(e.target.scrollHeight, 144) + 'px';
                            }}
                            className="absolute inset-0 w-full p-0 border-0 bg-transparent text-transparent font-serif text-3xl resize-none focus:outline-none overflow-hidden"
                            style={{ minHeight: '144px' }}
                            placeholder="Enter each point on a new line..."
                          />
                          {/* Visible bullet point display */}
                          <div 
                            className="w-full p-0 text-gray-800 dark:text-gray-200 font-serif text-3xl"
                            style={{ minHeight: '144px', whiteSpace: 'pre-wrap' }}
                          >
                            <ul className="list-disc list-inside space-y-2">
                              {currentInput ? (
                                currentInput.split('\n').map((point, i) => (
                                  <li key={i}>{point.trim()}</li>
                                ))
                              ) : (
                                <li className="text-gray-400">Enter each point on a new line...</li>
                              )}
                            </ul>
                          </div>
                        </div>
                      ) : item.inputType === "paragraph" ? (
                        <textarea
                          ref={inputRef}
                          value={currentInput}
                          onChange={(e) => {
                            setCurrentInput(e.target.value);
                            // Auto-resize textarea
                            e.target.style.height = 'auto';
                            e.target.style.height = Math.max(e.target.scrollHeight, 192) + 'px'; // 192px = 8 rows * 24px
                          }}
                          className="w-full p-0 border-0 bg-transparent text-gray-800 dark:text-gray-200 font-serif text-3xl resize-none focus:outline-none overflow-hidden"
                          style={{ minHeight: '192px' }}
                          placeholder="Write your response here..."
                        />
                      ) : (
                        <input
                          ref={inputRef}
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
