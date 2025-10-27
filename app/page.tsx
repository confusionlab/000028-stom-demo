"use client";

import { useState, useEffect, useRef } from "react";
import { gsap } from "gsap";
import { SplitText } from "gsap/SplitText";
import fearData from "../fear.json";

// Register SplitText plugin
gsap.registerPlugin(SplitText);

interface FearItem {
  type: string;
  content: string;
}

export default function Home() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [displayedItems, setDisplayedItems] = useState<FearItem[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);
  const textBlocksRef = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const handleKeyPress = (event: KeyboardEvent) => {
      if (event.key === "Enter") {
        if (currentIndex < fearData.length) {
          setDisplayedItems(prev => [...prev, fearData[currentIndex]]);
          setCurrentIndex(prev => prev + 1);
        }
      }
    };

    window.addEventListener("keydown", handleKeyPress);
    return () => window.removeEventListener("keydown", handleKeyPress);
  }, [currentIndex]);

  useEffect(() => {
    if (displayedItems.length > 0) {
      const latestIndex = displayedItems.length - 1;
      const latestElement = textBlocksRef.current[latestIndex];
      
      if (latestElement) {
        // Animate the new text block
        const split = new SplitText(latestElement, { type: "words" });
        const words = split.words;
        
        // Set initial state
        gsap.set(words, { opacity: 0, y: 50 });
        
        // Animate words in
        gsap.to(words, {
          opacity: 1,
          y: 0,
          duration: 0.8,
          stagger: 0.1,
          ease: "power2.out"
        });

        // Auto-scroll to center the latest text
        setTimeout(() => {
          if (containerRef.current) {
            const containerHeight = containerRef.current.offsetHeight;
            const elementTop = latestElement.offsetTop;
            const elementHeight = latestElement.offsetHeight;
            const scrollTo = elementTop - (containerHeight / 2) + (elementHeight / 2);
            
            gsap.to(containerRef.current, {
              scrollTop: scrollTo,
              duration: 1,
              ease: "power2.inOut"
            });
          }
        }, 200);
      }
    }
  }, [displayedItems]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex min-h-screen w-full max-w-3xl flex-col items-center justify-center py-32 px-16 bg-white dark:bg-black">
        <div className="flex flex-col items-center gap-6 text-center">
          <h1 className="text-3xl font-semibold leading-10 tracking-tight text-black dark:text-zinc-50 mb-8">
            Press Enter to reveal text blocks
          </h1>
          
          <div 
            ref={containerRef}
            className="flex flex-col gap-8 w-full max-w-2xl max-h-[60vh] overflow-y-auto scrollbar-hide"
            style={{ scrollBehavior: 'smooth' }}
          >
            {displayedItems.map((item, index) => (
              <div
                key={index}
                ref={el => { textBlocksRef.current[index] = el; }}
                className="p-8 bg-gradient-to-br from-gray-100 to-gray-200 dark:from-gray-800 dark:to-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 text-xl text-gray-800 dark:text-gray-200 shadow-lg transform transition-all duration-300 hover:scale-105"
              >
                {item.content}
              </div>
            ))}
          </div>

          {currentIndex < fearData.length && (
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-4 animate-pulse">
              Press Enter to continue ({currentIndex + 1}/{fearData.length})
            </p>
          )}

          {currentIndex >= fearData.length && displayedItems.length > 0 && (
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-4">
              All text blocks revealed!
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
