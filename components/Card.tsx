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
      className="w-48 h-64 rounded-2xl shadow-md hover:shadow-xl overflow-hidden flex flex-col transition-all duration-200 hover:scale-105 hover:-translate-y-2 select-none"
      style={{ backgroundColor: bgColor }}
    >
      {/* Top text */}
      {textTop && (
        <div className="px-3 py-2 text-[10px] text-center text-gray-600 font-inter">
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
        <p className="text-2xl text-center text-gray-800 leading-relaxed line-clamp-3">
          {textContent}
        </p>
      </div>
      
      {/* Bottom text */}
      {textBottom && (
        <div className="px-3 py-2 text-[10px] text-center text-gray-600 font-inter">
          {textBottom}
        </div>
      )}
    </div>
  );
}
