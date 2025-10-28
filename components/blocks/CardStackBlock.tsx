"use client";

import React from 'react';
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
}

export default function CardStackBlock({ data, variables }: CardStackBlockProps) {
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

  if (cards.length === 0) {
    return null;
  }

  return (
    <BlockWrapper maxWidth="full">
      <div className="py-10 w-screen -mx-8">
        <div className="flex gap-4 overflow-x-scroll px-8 pb-4 justify-center">
          {cards.map((card, index) => (
            <div key={index} className="shrink-0">
              <Card
                textContent={card.textContent}
                bgColor={card.bgColor}
                textTop={card.textTop}
                textBottom={card.textBottom}
                imageUrl={card.imageUrl}
              />
            </div>
          ))}
        </div>
      </div>
    </BlockWrapper>
  );
}
