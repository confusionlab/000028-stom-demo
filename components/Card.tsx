"use client";

import React from 'react';

interface CardProps {
  textContent: string;
  bgColor?: string;
  textTop?: string;
  textBottom?: string;
  imageUrl?: string;
}

export default function Card({ 
  textContent, 
  bgColor = '#ffffff', 
  textTop, 
  textBottom, 
  imageUrl 
}: CardProps) {
  return (
    <div 
      className="w-48 h-64 rounded-2xl shadow-md overflow-hidden flex flex-col"
      style={{ backgroundColor: bgColor }}
    >
      {/* Top text */}
      {textTop && (
        <div className="px-3 py-2 text-xs text-center text-gray-600 font-inter">
          {textTop}
        </div>
      )}
      
      {/* Image */}
      {imageUrl && (
        <div className="flex-1 relative">
          <img 
            src={imageUrl} 
            alt="" 
            className="w-full h-full object-cover"
          />
        </div>
      )}
      
      {/* Main content area */}
      <div className="px-3 py-2 flex-1 flex flex-col justify-center">
        <p className="text-xl text-center text-gray-800 leading-relaxed">
          {textContent}
        </p>
      </div>
      
      {/* Bottom text */}
      {textBottom && (
        <div className="px-3 py-2 text-xs text-center text-gray-600 font-inter">
          {textBottom}
        </div>
      )}
    </div>
  );
}
