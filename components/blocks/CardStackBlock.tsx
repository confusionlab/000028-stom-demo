"use client";

import React, { useState, useMemo, useRef, useEffect } from 'react';
import Card from '../Card';
import BlockWrapper from './BlockWrapper';

interface CardData {
  textContent: string;
  bgColor?: string;
  textTop?: string;
  textBottom?: string;
  imageUrl?: string;
}

interface CardStackBlockProps {
  data?: string;
  variables?: Record<string, string | string[] | Record<string, any>>;
  topText?: string;
  bottomText?: string;
}

export default function CardStackBlock({ data, variables, topText, bottomText }: CardStackBlockProps) {
  const [hoveredCard, setHoveredCard] = useState<number | null>(null);
  const [scrollState, setScrollState] = useState({ canScrollLeft: false, canScrollRight: false });
  const [backgroundColor, setBackgroundColor] = useState('rgb(250 250 250)');
  const scrollRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const getCardData = (): CardData[] => {
    if (data && variables) {
      const dataValue = variables[data];
      if (Array.isArray(dataValue)) {
        return dataValue.map((item) => {
          if (typeof item === 'object' && item !== null) {
            return {
              textContent: (item as any).textContent || (item as any).text || '',
              bgColor: (item as any).bgColor || (item as any).backgroundColor,
              textTop: (item as any).textTop || (item as any).topText,
              textBottom: (item as any).textBottom || (item as any).bottomText,
              imageUrl: (item as any).imageUrl || (item as any).image || (item as any).src
            };
          } else if (typeof item === 'string') {
            return {
              textContent: item
            };
          }
          return { textContent: String(item) };
        });
      }
    }
    return [];
  };

  const cards = getCardData();
  
  // Generate fixed rotations for each card - only once
  const cardRotations = useMemo(() => 
    cards.map(() => Math.random() * 8 - 4), 
    [cards.length]
  );

  // Check scroll state
  const checkScrollState = () => {
    if (scrollRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
      const canScrollLeft = scrollLeft > 1; // Use 1px threshold instead of 0
      const canScrollRight = scrollLeft < scrollWidth - clientWidth - 1; // Use 1px threshold
      
      console.log('Scroll state:', { scrollLeft, scrollWidth, clientWidth, canScrollLeft, canScrollRight });
      
      setScrollState({
        canScrollLeft,
        canScrollRight
      });
    }
  };

  useEffect(() => {
    checkScrollState();
    const scrollElement = scrollRef.current;
    if (scrollElement) {
      scrollElement.addEventListener('scroll', checkScrollState);
      return () => scrollElement.removeEventListener('scroll', checkScrollState);
    }
  }, [cards.length]);

  // Detect background color
  useEffect(() => {
    if (containerRef.current) {
      const computedStyle = window.getComputedStyle(containerRef.current);
      const bgColor = computedStyle.backgroundColor;
      setBackgroundColor(bgColor);
    }
  }, []);

  if (cards.length === 0) {
    return null;
  }

  return (
    <BlockWrapper maxWidth="full">
      <div ref={containerRef} className="py-10 w-screen -mx-8 relative">
        {/* Left gradient mask */}
        <div 
          className={`absolute left-0 top-0 bottom-0 w-48 z-20 pointer-events-none transition-opacity duration-500 ${
            scrollState.canScrollLeft ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            background: `linear-gradient(to right, ${backgroundColor}, ${backgroundColor}60, ${backgroundColor}00)`
          }}
        />
        
        {/* Right gradient mask */}
        <div 
          className={`absolute right-0 top-0 bottom-0 w-48 z-20 pointer-events-none transition-opacity duration-500 ${
            scrollState.canScrollRight ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            background: `linear-gradient(to left, ${backgroundColor}, ${backgroundColor}60, ${backgroundColor}00)`
          }}
        />
        
        <div 
          ref={scrollRef}
          className="flex gap-8 overflow-x-scroll px-8 py-14 scrollbar-hide"
        >
          {cards.map((card, index) => (
            <div 
              key={index} 
              className="shrink-0 transition-transform duration-200"
              style={{ 
                transform: `rotate(${hoveredCard === index ? 0 : cardRotations[index]}deg) translateY(${hoveredCard === index ? '-8px' : '0px'})` 
              }}
              onMouseEnter={() => setHoveredCard(index)}
              onMouseLeave={() => setHoveredCard(null)}
            >
              <Card
                textContent={card.textContent}
                bgColor={card.bgColor}
                textTop={topText}
                textBottom={bottomText}
                imageUrl={card.imageUrl}
              />
            </div>
          ))}
        </div>
      </div>
    </BlockWrapper>
  );
}