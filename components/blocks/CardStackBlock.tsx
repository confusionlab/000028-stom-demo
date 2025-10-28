"use client";

import React, { useState, useMemo } from 'react';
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

  if (cards.length === 0) {
    return null;
  }

  return (
    <BlockWrapper maxWidth="full">
      <div className="py-10 w-screen -mx-8">
        <div className="flex gap-8 overflow-x-scroll px-8 py-14 scrollbar-hide">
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