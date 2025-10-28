/**
 * Example SessionData structure for reference when authoring JSON
 * This file serves as documentation and can be used as a template
 */

import { SessionData } from './schemas';

// This is a type-safe example that you can use as reference
export const exampleSession: SessionData = {
  flow: [
    {
      type: 'heading',
      topText: 'Example',
      mainText: 'Session'
    },
    {
      type: 'text',
      content: 'This is a text block with markdown support.'
    },
    {
      type: 'text-input',
      prompt: 'What are you thinking about?',
      inputType: 'paragraph',
      data: 'thoughts',
      dataFormat: 'text',
      ai: {
        prompt: 'Extract key concepts from this response.',
        data: 'concepts'
      }
    },
    {
      type: 'background',
      color: '#ffffff',
      image: '/backgrounds/morning.webp'
    },
    {
      type: 'card-stack',
      data: 'cards_data',
      topText: 'Cards',
      bottomText: 'Scroll to see more'
    },
    {
      type: 'select-card-stack',
      prompt: 'Select your favorite cards',
      data: 'available_cards',
      dataWrite: 'selected_cards',
      selectType: 'multi-select',
      limit: 3,
      topText: 'Select',
      bottomText: 'Choose wisely'
    }
  ],
  data: {
    thoughts: '',
    concepts: '',
    cards_data: [
      { textContent: 'Card 1', bgColor: '#ff0000' },
      { textContent: 'Card 2', bgColor: '#00ff00' }
    ],
    available_cards: [
      { textContent: 'Option 1' },
      { textContent: 'Option 2' },
      { textContent: 'Option 3' }
    ],
    selected_cards: []
  }
};

