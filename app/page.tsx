"use client";

import { useState, useEffect } from "react";
import fearData from "../fear.json";

interface FearItem {
  type: string;
  content: string;
}

export default function Home() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [displayedItems, setDisplayedItems] = useState<FearItem[]>([]);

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

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex min-h-screen w-full max-w-3xl flex-col items-center justify-center py-32 px-16 bg-white dark:bg-black">
        <div className="flex flex-col items-center gap-6 text-center">
          <h1 className="text-3xl font-semibold leading-10 tracking-tight text-black dark:text-zinc-50 mb-8">
            Press Enter to reveal text blocks
          </h1>
          
          <div className="flex flex-col gap-4 w-full max-w-2xl">
            {displayedItems.map((item, index) => (
              <div
                key={index}
                className="p-6 bg-gray-100 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 text-lg text-gray-800 dark:text-gray-200"
              >
                {item.content}
              </div>
            ))}
          </div>

          {currentIndex < fearData.length && (
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-4">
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
