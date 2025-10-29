"use client";

import React from 'react';
import { Page as PageType } from '../types/schemas';
import Page from './Page';

interface PagesSidebarProps {
  pages: Record<string, PageType>;
  onPageUpdate?: (pageId: string, content: string) => void;
  textColor?: 'white' | 'black';
}

export default function PagesSidebar({ pages, onPageUpdate, textColor = 'black' }: PagesSidebarProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [selectedPageId, setSelectedPageId] = React.useState<string | null>(null);
  
  const pageIds = Object.keys(pages);
  const selectedPage = selectedPageId ? pages[selectedPageId] : null;

  if (pageIds.length === 0) {
    return null;
  }

  return (
    <>
      {/* Sidebar Toggle Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="fixed top-4 right-4 z-50 bg-white/20 dark:bg-black/20 backdrop-blur-sm px-4 py-2 rounded-lg border border-white/30 dark:border-white/10 text-sm"
        style={{ color: textColor === 'white' ? '#ffffff' : '#1f2937' }}
      >
        📄 Pages ({pageIds.length})
      </button>

      {/* Sidebar */}
      {isOpen && (
        <div className="fixed right-0 top-0 h-full w-96 bg-white/95 dark:bg-black/95 backdrop-blur-md border-l border-gray-200 dark:border-gray-800 z-40 flex flex-col">
          {/* Sidebar Header */}
          <div className="p-4 border-b border-gray-200 dark:border-gray-800 flex justify-between items-center">
            <h3 className="text-lg font-semibold">Pages</h3>
            <button
              onClick={() => setIsOpen(false)}
              className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            >
              ✕
            </button>
          </div>

          {/* Page List */}
          <div className="flex-1 overflow-y-auto p-4">
            {selectedPage ? (
              <div className="mb-4">
                <button
                  onClick={() => setSelectedPageId(null)}
                  className="text-sm text-blue-600 dark:text-blue-400 mb-4"
                >
                  ← Back to list
                </button>
                <Page
                  page={selectedPage}
                  onUpdate={(content) => selectedPageId && onPageUpdate?.(selectedPageId, content)}
                  textColor={textColor}
                />
              </div>
            ) : (
              <ul className="space-y-2">
                {pageIds.map((pageId) => {
                  const page = pages[pageId];
                  return (
                    <li key={pageId}>
                      <button
                        onClick={() => setSelectedPageId(pageId)}
                        className="w-full text-left p-3 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                      >
                        <div className="font-medium">{page.title}</div>
                        <div className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                          Updated {new Date(page.metadata.updated).toLocaleDateString()}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </>
  );
}

