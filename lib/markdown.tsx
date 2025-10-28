// Utility function to parse markdown-style formatting
export function parseMarkdown(text: string): React.ReactNode[] {
  if (!text) return [];

  // Split by lines first to preserve line breaks
  const lines = text.split('\n');
  
  return lines.map((line, lineIndex) => {
    if (!line.trim()) {
      return <br key={lineIndex} />;
    }

    // Blockquote support: lines starting with '>' (optionally preceded by spaces)
    const isBlockquote = /^\s*>\s?/.test(line);
    if (isBlockquote) {
      const content = line.replace(/^\s*>\s?/, '');
      const elements = parseInlineMarkdown(content);
      return (
        <blockquote
          key={lineIndex}
          className="border-l-2 border-gray-300 dark:border-gray-700 pl-4 italic text-gray-700 dark:text-gray-300"
        >
          {elements}
          {lineIndex < lines.length - 1 && <br />}
        </blockquote>
      );
    }

    // Parse inline formatting within each line
    const elements = parseInlineMarkdown(line);
    
    return (
      <span key={lineIndex}>
        {elements}
        {lineIndex < lines.length - 1 && <br />}
      </span>
    );
  });
}

function parseInlineMarkdown(text: string): React.ReactNode[] {
  const elements: React.ReactNode[] = [];
  let currentIndex = 0;
  
  // Regular expression to match ***bold+italic***, **bold**, and *italic* patterns
  // Order matters: *** must come before ** which must come before *
  const markdownRegex = /(\*\*\*([^*]+)\*\*\*|\*\*([^*]+)\*\*|\*([^*]+)\*)/g;
  let match;
  
  while ((match = markdownRegex.exec(text)) !== null) {
    // Add text before the match
    if (match.index > currentIndex) {
      elements.push(text.slice(currentIndex, match.index));
    }
    
    // Add the formatted text
    if (match[1].startsWith('***')) {
      // Bold and italic text: ***text***
      elements.push(
        <strong key={`bold-italic-${match.index}`}>
          <em>{match[2]}</em>
        </strong>
      );
    } else if (match[1].startsWith('**')) {
      // Bold text: **text**
      elements.push(<strong key={`bold-${match.index}`}>{match[3]}</strong>);
    } else {
      // Italic text: *text*
      elements.push(<em key={`italic-${match.index}`}>{match[4]}</em>);
    }
    
    currentIndex = match.index + match[0].length;
  }
  
  // Add remaining text after the last match
  if (currentIndex < text.length) {
    elements.push(text.slice(currentIndex));
  }
  
  return elements.length > 0 ? elements : [text];
}
