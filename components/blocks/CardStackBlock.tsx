"use client";

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { gsap } from 'gsap';
import Card from '../Card';
import BlockWrapper from './BlockWrapper';
import { interpolateVariables } from '../../lib/variableInterpolation';
import { VariableStatus } from '../../lib/asyncAIService';

interface CardData {
  textContent: string;
  bgColor?: string;
  textTop?: string;
  textBottom?: string;
  imageUrl?: string;
}

interface CardStackBlockProps {
  data?: string;
  cards?: CardData[]; // Direct card data (for historical blocks)
  variables?: Record<string, VariableStatus>;
  topText?: string;
  bottomText?: string;
}

export default function CardStackBlock({ data, cards: directCards, variables, topText, bottomText }: CardStackBlockProps) {
  // const [hoveredCard, setHoveredCard] = useState<number | null>(null);
  const [scrollState, setScrollState] = useState({ canScrollLeft: false, canScrollRight: false });
  const [backgroundColor, setBackgroundColor] = useState('rgb(250, 250, 250)');
  const scrollRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  
  // Apply variable interpolation
  const interpolatedTopText = useMemo(() => {
    // Convert VariableStatus to legacy format for interpolation
    const legacyVariables = variables ? Object.fromEntries(
      Object.entries(variables).map(([key, status]) => [key, status.value])
    ) : undefined;
    return interpolateVariables(topText, legacyVariables);
  }, [topText, variables]);
  
  const interpolatedBottomText = useMemo(() => {
    // Convert VariableStatus to legacy format for interpolation
    const legacyVariables = variables ? Object.fromEntries(
      Object.entries(variables).map(([key, status]) => [key, status.value])
    ) : undefined;
    return interpolateVariables(bottomText, legacyVariables);
  }, [bottomText, variables]);

  const getCardData = (): CardData[] => {
    // If direct cards are provided, use them (for historical blocks)
    if (directCards !== undefined) {
      return directCards;
    }
    
    // Otherwise, read from variables using data as variable name
    if (data && variables) {
      const variableStatus = variables[data];
      if (!variableStatus || variableStatus.status !== 'ready') {
        return []; // Return empty array if variable is pending or doesn't exist
      }
      
      const dataValue = variableStatus.value;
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

  // Generate fixed Y translations for each card - only once
  const cardYTranslations = useMemo(() => 
    cards.map(() => Math.random() * 16 - 8), 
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
    return 'rgb(250, 250, 250)';
  };

  const parseColorToRGB = (color: string): { r: number; g: number; b: number } | null => {
    const normalized = color.trim();
    // rgb or rgba with commas or spaces
    let m = normalized.match(/^rgb\(\s*(\d+)\s*[ ,]\s*(\d+)\s*[ ,]\s*(\d+)\s*\)$/i);
    if (!m) {
      m = normalized.match(/^rgba\(\s*(\d+)\s*[ ,]\s*(\d+)\s*[ ,]\s*(\d+)\s*,\s*(\d*\.?\d+)\s*\)$/i);
    }
    if (m) {
      return { r: parseInt(m[1], 10), g: parseInt(m[2], 10), b: parseInt(m[3], 10) };
    }
    // hex #rgb, #rrggbb
    const hex = normalized.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      const h = hex[1];
      if (h.length === 3) {
        const r = parseInt(h[0] + h[0], 16);
        const g = parseInt(h[1] + h[1], 16);
        const b = parseInt(h[2] + h[2], 16);
        return { r, g, b };
      } else {
        const r = parseInt(h.slice(0, 2), 16);
        const g = parseInt(h.slice(2, 4), 16);
        const b = parseInt(h.slice(4, 6), 16);
        return { r, g, b };
      }
    }
    return null;
  };

  const toRgba = (color: string, alpha: number): string => {
    const rgb = parseColorToRGB(color);
    if (rgb) {
      return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
    }
    // fallback: if already rgba(xx) just replace last component via regex
    const rgbaMatch = color.replace(/\s+/g, '').match(/^rgba\((\d+),(\d+),(\d+),(\d*\.?\d+)\)$/i);
    if (rgbaMatch) {
      const [, r, g, b] = rgbaMatch;
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
    return color;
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
    }
    const onResize = () => checkScrollState();
    window.addEventListener('resize', onResize);
    // also schedule a post-paint check in case layout sizes change after mount
    requestAnimationFrame(checkScrollState);
    return () => {
      if (scrollElement) scrollElement.removeEventListener('scroll', checkScrollState);
      window.removeEventListener('resize', onResize);
    };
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
        y: (i: number) => cardYTranslations[i],
        duration: 1.2,
        ease: 'power2.out',
        stagger: 0.1,
        onComplete: () => targets.forEach(t => (t.style.willChange = '')),
      });
    }
  }, [cards.length, cardRotations, cardYTranslations]);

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
        {/* Edge fade via CSS mask on scroll container (more robust than overlay) */}
        <div 
          ref={scrollRef}
          className="flex gap-8 overflow-x-scroll px-[188px] py-14 scrollbar-hide"
          style={{
            WebkitMaskImage: `linear-gradient(to right, rgba(0,0,0,${scrollState.canScrollLeft ? 0 : 1}) 0, rgba(0,0,0,1) ${scrollState.canScrollLeft ? '148px' : '0px'}, rgba(0,0,0,1) calc(100% - ${scrollState.canScrollRight ? '148px' : '0px'}), rgba(0,0,0,${scrollState.canScrollRight ? 0 : 1}) 100%)`,
            maskImage: `linear-gradient(to right, rgba(0,0,0,${scrollState.canScrollLeft ? 0 : 1}) 0, rgba(0,0,0,1) ${scrollState.canScrollLeft ? '148px' : '0px'}, rgba(0,0,0,1) calc(100% - ${scrollState.canScrollRight ? '148px' : '0px'}), rgba(0,0,0,${scrollState.canScrollRight ? 0 : 1}) 100%)`,
          }}
        >
          {cards.map((card, index) => (
            <div 
              key={index} 
              ref={(el) => { cardRefs.current[index] = el; }}
              className="shrink-0"
              onMouseEnter={() => {
                const target = cardRefs.current[index];
                if (target) {
                  gsap.to(target, { 
                    rotation: 0, 
                    y: cardYTranslations[index] - 8,
                    duration: 0.2, 
                    ease: 'power2.out' 
                  });
                }
              }}
              onMouseLeave={() => {
                const target = cardRefs.current[index];
                if (target) {
                  gsap.to(target, { 
                    rotation: cardRotations[index], 
                    y: cardYTranslations[index],
                    duration: 0.2, 
                    ease: 'power2.out' 
                  });
                }
              }}
            >
              <Card
                textContent={card.textContent}
                bgColor={card.bgColor}
                textTop={interpolatedTopText}
                textBottom={interpolatedBottomText}
                imageUrl={card.imageUrl}
              />
            </div>
          ))}
        </div>
      </div>
    </BlockWrapper>
  );
}