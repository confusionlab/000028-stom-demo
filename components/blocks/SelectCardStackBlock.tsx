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

interface SelectCardStackBlockProps {
  data?: string;
  variables?: Record<string, string | string[] | Record<string, any>>;
  topText?: string;
  bottomText?: string;
  selectType?: 'single-select' | 'multi-select';
  limit?: number;
  onSubmit?: (selected: CardData[]) => void;
}

export default function SelectCardStackBlock({ 
  data, 
  variables, 
  topText, 
  bottomText, 
  selectType = 'single-select',
  limit,
  onSubmit
}: SelectCardStackBlockProps) {
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [scrollState, setScrollState] = useState({ canScrollLeft: false, canScrollRight: false });
  const scrollRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const selectedCardsRef = useRef<(HTMLDivElement | null)[]>([]);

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
  
  const cardRotations = useMemo(() => 
    cards.map(() => Math.random() * 8 - 4), 
    [cards.length]
  );

  const cardYTranslations = useMemo(() => 
    cards.map(() => Math.random() * 16 - 8), 
    [cards.length]
  );

  const checkScrollState = () => {
    if (scrollRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
      setScrollState({
        canScrollLeft: scrollLeft > 1,
        canScrollRight: scrollLeft < scrollWidth - clientWidth - 1
      });
    }
  };

  useEffect(() => {
    checkScrollState();
    const scrollElement = scrollRef.current;
    if (scrollElement) {
      scrollElement.addEventListener('scroll', checkScrollState);
    }
    window.addEventListener('resize', checkScrollState);
    requestAnimationFrame(checkScrollState);
    return () => {
      if (scrollElement) scrollElement.removeEventListener('scroll', checkScrollState);
      window.removeEventListener('resize', checkScrollState);
    };
  }, [cards.length]);

  // GSAP animation for cards
  useEffect(() => {
    if (cards.length > 0 && cardRefs.current.length > 0) {
      const targets = cardRefs.current.filter((el): el is HTMLDivElement => !!el);
      if (targets.length === 0) return;

      const CARD_WIDTH = 192;
      const CARD_GAP = 32;
      gsap.killTweensOf(targets);
      targets.forEach(t => (t.style.willChange = 'transform, opacity, width'));

      gsap.set(targets, {
        opacity: 0,
        y: 100,
        rotation: (i: number) => cardRotations[i],
        width: CARD_WIDTH + CARD_GAP, // Include gap in width
      });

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

  // Handle card selection
  const handleCardClick = (index: number) => {
    if (selectType === 'single-select') {
      // Single select: submit immediately
      const selectedCard = cards[index];
      if (onSubmit) {
        onSubmit([selectedCard]);
      }
      return;
    }

    // Multi-select
    const newSelected = new Set(selectedIndices);
    if (newSelected.has(index)) {
      // Deselect
      newSelected.delete(index);
      setSelectedIndices(newSelected);
      // Animate card back
      const cardElement = cardRefs.current[index];
      if (cardElement) {
        const tl = gsap.timeline();
        const CARD_WIDTH = 192;
        const CARD_GAP = 32;
        tl.to(cardElement, {
          width: CARD_WIDTH + CARD_GAP, // Restore width with gap
          duration: 0.2,
          ease: 'power2.out'
        })
        .set(cardElement, { position: '', zIndex: '' })
        .to(cardElement, {
          x: 0,
          y: cardYTranslations[index],
          rotation: cardRotations[index],
          scale: 1,
          duration: 0.3,
          ease: 'power2.out'
        });
      }
    } else {
      // Check limit
      if (limit && newSelected.size >= limit) {
        return;
      }
      // Select
      newSelected.add(index);
      setSelectedIndices(newSelected);
      // Animate card to bottom of container
      const cardElement = cardRefs.current[index];
      if (cardElement && containerRef.current) {
        const selectedIndex = Array.from(newSelected).indexOf(index);
        const cardWidth = 192; // w-48 = 192px
        const gap = 32; // gap-8 = 32px
        
        // Get container bounds
        const containerRect = containerRef.current.getBoundingClientRect();
        const cardRect = cardElement.getBoundingClientRect();
        
        // Calculate position at bottom of container
        const containerWidth = containerRect.width;
        const startX = (containerWidth - (newSelected.size * cardWidth + (newSelected.size - 1) * gap)) / 2;
        const targetX = containerRect.left + startX + selectedIndex * (cardWidth + gap) - cardRect.left;
        const targetY = containerRect.bottom - 280 - cardRect.top; // 256px card + 24px spacing
        
        // Shrink wrapper width to smoothly close gap while animating card out
        const CARD_WIDTH = 192;
        const CARD_GAP = 32;
        gsap.to(cardElement, { width: 0, duration: 0.3, ease: 'power2.out' });

        gsap.to(cardElement, {
          x: targetX,
          y: targetY,
          rotation: 0,
          scale: 0.9,
          duration: 0.5,
          ease: 'power2.out',
          onComplete: () => {
            cardElement.style.position = 'absolute';
            cardElement.style.zIndex = '1000';
          }
        });
      }
    }
  };

  // Handle Cmd+Enter for multi-select submission
  useEffect(() => {
    if (selectType !== 'multi-select' || selectedIndices.size === 0) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        const selectedCards = Array.from(selectedIndices).map(i => cards[i]);
        if (onSubmit) {
          onSubmit(selectedCards);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectType, selectedIndices, cards, onSubmit]);

  if (cards.length === 0) {
    return null;
  }

  return (
    <BlockWrapper maxWidth="full">
      <div ref={containerRef} className="py-10 w-screen -mx-8 relative min-h-[400px]">
        <div 
          ref={scrollRef}
          className="flex overflow-x-scroll px-[188px] py-14 pb-[272px] scrollbar-hide"
          style={{
            WebkitMaskImage: `linear-gradient(to right, rgba(0,0,0,${scrollState.canScrollLeft ? 0 : 1}) 0, rgba(0,0,0,1) ${scrollState.canScrollLeft ? '148px' : '0px'}, rgba(0,0,0,1) calc(100% - ${scrollState.canScrollRight ? '148px' : '0px'}), rgba(0,0,0,${scrollState.canScrollRight ? 0 : 1}) 100%)`,
            maskImage: `linear-gradient(to right, rgba(0,0,0,${scrollState.canScrollLeft ? 0 : 1}) 0, rgba(0,0,0,1) ${scrollState.canScrollLeft ? '148px' : '0px'}, rgba(0,0,0,1) calc(100% - ${scrollState.canScrollRight ? '148px' : '0px'}), rgba(0,0,0,${scrollState.canScrollRight ? 0 : 1}) 100%)`,
          }}
        >
          {cards.map((card, index) => (
            <div 
              key={index} 
              ref={(el) => { cardRefs.current[index] = el; }}
              className="shrink-0 cursor-pointer"
              onClick={() => handleCardClick(index)}
              onMouseEnter={() => {
                if (!selectedIndices.has(index)) {
                  const target = cardRefs.current[index];
                  if (target) {
                    gsap.to(target, { 
                      rotation: 0, 
                      y: cardYTranslations[index] - 8,
                      duration: 0.2, 
                      ease: 'power2.out' 
                    });
                  }
                }
              }}
              onMouseLeave={() => {
                if (!selectedIndices.has(index)) {
                  const target = cardRefs.current[index];
                  if (target) {
                    gsap.to(target, { 
                      rotation: cardRotations[index], 
                      y: cardYTranslations[index],
                      duration: 0.2, 
                      ease: 'power2.out' 
                    });
                  }
                }
              }}
            >
              <Card
                textContent={card.textContent}
                bgColor={selectedIndices.has(index) ? '#e0e0e0' : card.bgColor}
                textTop={topText}
                textBottom={bottomText}
                imageUrl={card.imageUrl}
              />
            </div>
          ))}
        </div>
        
        {selectType === 'multi-select' && selectedIndices.size > 0 && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 text-sm text-gray-500 font-inter">
            Selected: {selectedIndices.size}{limit ? ` / ${limit}` : ''} • Press ⌘+Enter to submit
          </div>
        )}
      </div>
    </BlockWrapper>
  );
}