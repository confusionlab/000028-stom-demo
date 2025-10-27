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
          const windowHeight = window.innerHeight;
          const elementTop = latestElement.offsetTop;
          const elementHeight = latestElement.offsetHeight;
          const scrollTo = elementTop - (windowHeight / 2) + (elementHeight / 2);
          
          gsap.to(window, {
            scrollTo: scrollTo,
            duration: 1,
            ease: "power2.inOut"
          });
        }, 200);
      }
    }
  }, [displayedItems]);

  return (
    <div className="min-h-screen bg-zinc-50 font-sans dark:bg-black">
      <main className="w-full max-w-4xl mx-auto px-8">
        <div className="flex flex-col gap-16 pt-[50vh] pb-[50vh]">
          {displayedItems.map((item, index) => (
            <div
              key={index}
              ref={el => { textBlocksRef.current[index] = el; }}
              className="p-12 bg-gradient-to-br from-gray-100 to-gray-200 dark:from-gray-800 dark:to-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 text-2xl text-gray-800 dark:text-gray-200 shadow-lg transform transition-all duration-300 hover:scale-105"
            >
              {item.content}
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
