"use client";

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { gsap } from 'gsap';
import Card from '../Card';
import BlockWrapper from './BlockWrapper';
import { parseMarkdown } from '../../lib/markdown';
import { interpolateVariables } from '../../lib/variableInterpolation';
import { VariableStatus } from '../../lib/asyncAIService';

interface CardData {
  textContent: string;
  bgColor?: string;
  textTop?: string;
  textBottom?: string;
  imageUrl?: string;
}

interface SelectCardStackBlockProps {
  prompt?: string;
  data?: string; // Variable name (legacy)
  cards?: CardData[]; // Inline cards (new)
  variables?: Record<string, VariableStatus>;
  topText?: string;
  bottomText?: string;
  selectType?: 'single-select' | 'multi-select';
  limit?: number;
  onSubmit?: (selected: CardData[]) => void;
}

export default function SelectCardStackBlock({ 
  prompt,
  data, 
  cards: inlineCards,
  variables, 
  topText, 
  bottomText, 
  selectType = 'single-select',
  limit,
  onSubmit
}: SelectCardStackBlockProps) {
  // Apply variable interpolation
  const interpolatedPrompt = useMemo(() => {
    // Convert VariableStatus to legacy format for interpolation
    const legacyVariables = variables ? Object.fromEntries(
      Object.entries(variables).map(([key, status]) => [key, status.value])
    ) : undefined;
    return interpolateVariables(prompt, legacyVariables);
  }, [prompt, variables]);
  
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
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [scrollState, setScrollState] = useState({ canScrollLeft: false, canScrollRight: false });
  const [isInitialAnimationComplete, setIsInitialAnimationComplete] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const selectedCardsRef = useRef<(HTMLDivElement | null)[]>([]);

  const getCardData = (): CardData[] => {
    // Prioritize inline cards if provided
    if (inlineCards && Array.isArray(inlineCards) && inlineCards.length > 0) {
      return inlineCards;
    }
    
    // Fall back to reading from variables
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
  
  const CARD_WIDTH = 192;
  const CARD_GAP = 32;
  const CARD_BOTTOM_OFFSET = 24;

  // Generate fixed rotations for each card - only once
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
        ease: 'power2.inOut',
        stagger: 0.1,
        onComplete: () => {
          targets.forEach(t => (t.style.willChange = ''));
          setIsInitialAnimationComplete(true);
        },
      });
    }
  }, [cards.length, cardRotations, cardYTranslations]);

  const layoutSelectedCards = (selectedSet: Set<number>, excludeIndex?: number) => {
    if (!containerRef.current || selectedSet.size === 0) return;
    const selectedArray = Array.from(selectedSet);
    const containerRect = containerRef.current.getBoundingClientRect();
    const containerWidth = containerRef.current.clientWidth;
    const cardHeight = cardRefs.current[selectedArray[0]]?.offsetHeight ?? 256;
    const totalWidth = selectedArray.length * CARD_WIDTH + Math.max(0, selectedArray.length - 1) * CARD_GAP;
    const startLeft = (containerWidth - totalWidth) / 2;
    const targetTop = containerRef.current.clientHeight - cardHeight - CARD_BOTTOM_OFFSET - 90;

    selectedArray.forEach((cardIndex, position) => {
      if (excludeIndex !== undefined && cardIndex === excludeIndex) return; // skip animating the new one here

      const el = cardRefs.current[cardIndex];
      if (!el) return;

      const currentRect = el.getBoundingClientRect();
      const containerLeft = containerRect.left;
      const containerTop = containerRect.top;

      const currentX = Number(gsap.getProperty(el, 'x')) || 0;
      const currentY = Number(gsap.getProperty(el, 'y')) || 0;

      if (el.style.position !== 'absolute') {
        el.style.position = 'absolute';
        // offset by current transforms so there is no visual snap
        el.style.left = `${currentRect.left - containerLeft - currentX}px`;
        el.style.top = `${currentRect.top - containerTop - currentY}px`;
      }
      el.style.zIndex = '1000';

      gsap.to(el, {
        left: startLeft + position * (CARD_WIDTH + CARD_GAP),
        top: targetTop,
        x: 0,
        y: 0,
        width: CARD_WIDTH,
        rotation: 0,
        duration: 0.4,
        ease: 'power2.inOut'
      });
    });
  };

  const animateNewlySelectedToBottom = (index: number, selectedSet: Set<number>) => {
    if (!containerRef.current) return;
    const containerRect = containerRef.current.getBoundingClientRect();
    const containerWidth = containerRef.current.clientWidth;
    const cardHeight = cardRefs.current[index]?.offsetHeight ?? 256;
    const totalWidth = selectedSet.size * CARD_WIDTH + Math.max(0, selectedSet.size - 1) * CARD_GAP;
    const startLeft = (containerWidth - totalWidth) / 2;
    const targetTop = containerRef.current.clientHeight - cardHeight - CARD_BOTTOM_OFFSET - 90;

    const pos = Array.from(selectedSet).indexOf(index);
    const el = cardRefs.current[index];
    if (!el) return;

    const currentRect = el.getBoundingClientRect();
    const containerLeft = containerRect.left;
    const containerTop = containerRect.top;

    const currentX = Number(gsap.getProperty(el, 'x')) || 0;
    const currentY = Number(gsap.getProperty(el, 'y')) || 0;

    // set absolute at current position so movement is smooth
    el.style.position = 'absolute';
    // offset by current transforms so there is no visual snap
    el.style.left = `${currentRect.left - containerLeft - currentX}px`;
    el.style.top = `${currentRect.top - containerTop - currentY}px`;
    el.style.zIndex = '1000';

    gsap.to(el, {
      left: startLeft + pos * (CARD_WIDTH + CARD_GAP),
      top: targetTop,
      x: 0,
      y: 0,
      width: CARD_WIDTH,
      rotation: 0,
      scale: 1,
      duration: 0.4,
      ease: 'power2.inOut'
    });
  };

  // Handle card selection
  const handleCardClick = (index: number) => {
    if (isSubmitted) return;
    
    if (selectType === 'single-select') {
      // Single select: submit immediately
      const selectedCard = cards[index];
      setSelectedIndices(new Set([index]));
      setIsSubmitted(true);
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
      if (cardElement && containerRef.current && scrollRef.current) {
        const CARD_WIDTH = 192;
        const CARD_GAP = 32;
        const containerRect = containerRef.current.getBoundingClientRect();
        const scrollContainer = scrollRef.current;

        // Find the target position where card should return (based on original index)
        const targetIndex = index;
        let targetElement: Element | null = null;
        for (let i = 0; i < scrollContainer.children.length; i++) {
          if (cardRefs.current[targetIndex] === scrollContainer.children[i]) {
            targetElement = scrollContainer.children[i];
            break;
          }
        }
        if (!targetElement && cardRefs.current[targetIndex]) {
          targetElement = cardRefs.current[targetIndex];
        }

        // Create placeholder that will grow
        const placeholder = document.createElement('div');
        placeholder.style.width = '0px';
        placeholder.style.height = `${cardElement.offsetHeight}px`;
        placeholder.style.flexShrink = '0';
        placeholder.style.opacity = '0';

        // Insert placeholder where the card should return
        if (targetElement && targetElement.parentNode === scrollContainer) {
          scrollContainer.insertBefore(placeholder, targetElement);
        } else {
          scrollContainer.appendChild(placeholder);
        }

        // Immediately set card to absolute position to prevent jolt
        const cardRectNow = cardElement.getBoundingClientRect();
        const currentX = Number(gsap.getProperty(cardElement, 'x')) || 0;
        const currentY = Number(gsap.getProperty(cardElement, 'y')) || 0;
        cardElement.style.position = 'absolute';
        cardElement.style.left = `${cardRectNow.left - containerRect.left - currentX}px`;
        cardElement.style.top = `${cardRectNow.top - containerRect.top - currentY}px`;
        cardElement.style.zIndex = '1000';

        // Measure on next frame to ensure layout is updated
        requestAnimationFrame(() => {
          const placeholderRect = placeholder.getBoundingClientRect();

          const targetLeft = placeholderRect.left - containerRect.left;
          const targetTop = placeholderRect.top - containerRect.top;

          // Animate placeholder growing and card moving back simultaneously
          gsap.to(placeholder, {
            width: CARD_WIDTH + CARD_GAP,
            duration: 0.4,
            ease: 'power2.inOut',
            onComplete: () => {
              // Replace placeholder with card and reset inline styles (only if still attached)
              const parent = placeholder.parentNode;
              if (parent) {
                try {
                  parent.replaceChild(cardElement, placeholder);
                } catch {
                  // Ignore if nodes were reparented meanwhile
                }
              }
              cardElement.style.position = '';
              cardElement.style.left = '';
              cardElement.style.top = '';
              cardElement.style.zIndex = '';
              // Ensure card gets its normal width in flow and baseline transforms
              gsap.set(cardElement, { width: CARD_WIDTH + CARD_GAP, rotation: cardRotations[index] || 0, y: cardYTranslations[index] || 0, x: 0 });
            }
          });

          gsap.to(cardElement, {
            left: targetLeft,
            top: targetTop,
            x: 0,
            y: 0,
            rotation: cardRotations[index] || 0,
            scale: 1,
            duration: 0.4,
            ease: 'power2.inOut'
          });
        });
      }
      layoutSelectedCards(newSelected);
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
        const currentWidth = cardElement.offsetWidth;
        const cardRect = cardElement.getBoundingClientRect();
        const containerRect = containerRef.current.getBoundingClientRect();
        
        // Create a placeholder div that will shrink
        const placeholder = document.createElement('div');
        placeholder.style.width = `${currentWidth}px`;
        placeholder.style.height = `${cardElement.offsetHeight}px`;
        placeholder.style.flexShrink = '0';
        placeholder.style.opacity = '0';
        
        // Insert placeholder right after the card element
        cardElement.parentNode?.insertBefore(placeholder, cardElement.nextSibling);
        
        // Immediately make card absolute and position it
        const currentX = Number(gsap.getProperty(cardElement, 'x')) || 0;
        const currentY = Number(gsap.getProperty(cardElement, 'y')) || 0;
        cardElement.style.position = 'absolute';
        // Offset by current transforms so there is no visual snap
        cardElement.style.left = `${cardRect.left - containerRect.left - currentX}px`;
        cardElement.style.top = `${cardRect.top - containerRect.top - currentY}px`;
        cardElement.style.zIndex = '1000';
        
        // Animate placeholder shrinking
        gsap.to(placeholder, {
          width: 0,
          duration: 0.4,
          ease: 'power2.inOut',
          onComplete: () => {
            if (placeholder.parentNode) {
              placeholder.parentNode.removeChild(placeholder);
            }
          }
        });
        
        // Reflow other selected cards and animate new card to bottom simultaneously
        layoutSelectedCards(newSelected, index);
        animateNewlySelectedToBottom(index, newSelected);
      } else {
        layoutSelectedCards(newSelected);
      }
    }
  };

  // Reset hover states when submitted
  useEffect(() => {
    if (isSubmitted && isInitialAnimationComplete) {
      cardRefs.current.forEach((target, index) => {
        if (target && !selectedIndices.has(index)) {
          gsap.to(target, { 
            rotation: cardRotations[index] || 0, 
            y: cardYTranslations[index] || 0,
            duration: 0.2, 
            ease: 'power2.inOut' 
          });
        }
      });
    }
  }, [isSubmitted, isInitialAnimationComplete, selectedIndices, cardRotations, cardYTranslations]);

  // Handle Enter/Cmd+Enter for multi-select submission
  useEffect(() => {
    if (selectType !== 'multi-select' || selectedIndices.size === 0 || isSubmitted) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && selectedIndices.size > 0 && !isSubmitted) {
        // Allow both regular Enter and Cmd+Enter for multi-select
        e.preventDefault();
        e.stopPropagation();
        setIsSubmitted(true);
        const selectedCards = Array.from(selectedIndices).map(i => cards[i]);
        if (onSubmit) {
          onSubmit(selectedCards);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectType, selectedIndices, cards, onSubmit, isSubmitted]);

  if (cards.length === 0) {
    return null;
  }

  return (
    <>
      {prompt && interpolatedPrompt && (
        <BlockWrapper>
          <div className="prompt-text text-center">
            {parseMarkdown(interpolatedPrompt)}
          </div>
        </BlockWrapper>
      )}
      <BlockWrapper maxWidth="full">
        <div ref={containerRef} className="py-10 pb-16 w-screen -mx-8 relative h-fit">
        <div 
          ref={scrollRef}
          className="flex overflow-x-scroll px-[188px] py-14 pb-[372px] scrollbar-hide h-[660px]"
          style={{
            WebkitMaskImage: `linear-gradient(to right, rgba(0,0,0,${scrollState.canScrollLeft ? 0 : 1}) 0, rgba(0,0,0,1) ${scrollState.canScrollLeft ? '148px' : '0px'}, rgba(0,0,0,1) calc(100% - ${scrollState.canScrollRight ? '148px' : '0px'}), rgba(0,0,0,${scrollState.canScrollRight ? 0 : 1}) 100%)`,
            maskImage: `linear-gradient(to right, rgba(0,0,0,${scrollState.canScrollLeft ? 0 : 1}) 0, rgba(0,0,0,1) ${scrollState.canScrollLeft ? '148px' : '0px'}, rgba(0,0,0,1) calc(100% - ${scrollState.canScrollRight ? '148px' : '0px'}), rgba(0,0,0,${scrollState.canScrollRight ? 0 : 1}) 100%)`,
          }}
        >
          {cards.map((card, index) => (
            <div 
              key={index} 
              ref={(el) => { cardRefs.current[index] = el; }}
              className={`shrink-0 ${isSubmitted ? 'cursor-default' : 'cursor-pointer'}`}
              style={isSubmitted ? { pointerEvents: 'none' } : undefined}
              onClick={() => handleCardClick(index)}
              {...(!isSubmitted && {
                onMouseEnter: () => {
                  if (isInitialAnimationComplete && !selectedIndices.has(index)) {
                    const target = cardRefs.current[index];
                    if (target) {
                      gsap.to(target, { 
                        rotation: 0, 
                        y: cardYTranslations[index] - 8,
                        duration: 0.2, 
                        ease: 'power2.inOut' 
                      });
                    }
                  }
                },
                onMouseLeave: () => {
                  if (isInitialAnimationComplete && !selectedIndices.has(index)) {
                    const target = cardRefs.current[index];
                    if (target) {
                      gsap.to(target, { 
                        rotation: cardRotations[index], 
                        y: cardYTranslations[index],
                        duration: 0.2, 
                        ease: 'power2.inOut' 
                      });
                    }
                  }
                }
              })}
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
    </>
  );
}