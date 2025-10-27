"use client";

import { useState, useEffect, useRef } from "react";
import { gsap } from "gsap";
import { SplitText } from "gsap/SplitText";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import fearData from "../fear.json";

// Register GSAP plugins
gsap.registerPlugin(SplitText, ScrollToPlugin);

interface FearItem {
  type: string;
  content: string;
}

export default function Home() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [displayedItems, setDisplayedItems] = useState<FearItem[]>([]);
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
            ease: "power2.out"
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
              {item.content.split('\n').map((line, lineIndex) => (
                <span key={lineIndex}>
                  {line}
                  {lineIndex < item.content.split('\n').length - 1 && <br />}
                </span>
              ))}
            </div>
          ))}
        </div>
      </main>
      
      {/* Fixed Enter indicator */}
      <div className="fixed bottom-6 right-6 text-xs text-gray-400 dark:text-gray-500 font-inter">
        Enter
      </div>
    </div>
  );
}
