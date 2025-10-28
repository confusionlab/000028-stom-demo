"use client";

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { gsap } from 'gsap';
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
  // const [hoveredCard, setHoveredCard] = useState<number | null>(null);
  const [scrollState, setScrollState] = useState({ canScrollLeft: false, canScrollRight: false });
  const [backgroundColor, setBackgroundColor] = useState('rgb(250 250 250)');
  const scrollRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);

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

  // Helper to find the effective (non-transparent) background color up the DOM tree
  const getEffectiveBackgroundColor = (el: HTMLElement | null): string => {
    let node: HTMLElement | null = el;
    while (node) {
      const bg = window.getComputedStyle(node).backgroundColor;
      if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
        return bg;
      }
      node = node.parentElement;
    }
    return 'rgb(250 250 250)';
  };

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
    const resolved = getEffectiveBackgroundColor(containerRef.current);
    setBackgroundColor(resolved);
  }, []);

  // GSAP animation for cards
  useEffect(() => {
    if (cards.length > 0 && cardRefs.current.length > 0) {
      const targets = cardRefs.current.filter((el): el is HTMLDivElement => !!el);
      if (targets.length === 0) return;

      gsap.killTweensOf(targets);
      targets.forEach(t => (t.style.willChange = 'transform, opacity'));

      // Ensure all targets are in the FROM state immediately
      gsap.set(targets, {
        opacity: 0,
        y: 100,
        rotation: (i: number) => cardRotations[i],
      });

      // Stagger to the TO state; off-queue targets remain in the FROM state
      gsap.to(targets, {
        opacity: 1,
        y: 0,
        duration: 1.2,
        ease: 'power2.out',
        stagger: 0.1,
        onComplete: () => targets.forEach(t => (t.style.willChange = '')),
      });
    }
  }, [cards.length, cardRotations]);

  // Handle hover animations
  // useEffect(() => {
  //   if (hoveredCard !== null && cardRefs.current[hoveredCard]) {
  //     gsap.to(cardRefs.current[hoveredCard], {
  //       y: -8,
  //       rotation: 0,
  //       duration: 0.2,
  //       ease: "power2.out"
  //     });
  //   } else if (hoveredCard === null) {
  //     // Reset all cards to original position
  //     cardRefs.current.forEach((cardRef, index) => {
  //       if (cardRef) {
  //         gsap.to(cardRef, {
  //           y: 0,
  //           rotation: cardRotations[index],
  //           duration: 0.2,
  //           ease: "power2.out"
  //         });
  //       }
  //     });
  //   }
  // }, [hoveredCard, cardRotations]);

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
              ref={(el) => { cardRefs.current[index] = el; }}
              className="shrink-0"
              onMouseEnter={() => {
                const target = cardRefs.current[index];
                if (target) {
                  gsap.to(target, { rotation: 0, duration: 0.2, ease: 'power2.out' });
                }
              }}
              onMouseLeave={() => {
                const target = cardRefs.current[index];
                if (target) {
                  gsap.to(target, { rotation: cardRotations[index], duration: 0.2, ease: 'power2.out' });
                }
              }}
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