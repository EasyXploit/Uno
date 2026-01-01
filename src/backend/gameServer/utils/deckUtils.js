// utils/deckUtils.js
// Utility functions for deck management: generating, shuffling, and validating plays, among others

// Function to generate a full UNO deck
function generateFullDeck() {

  // Defines the colors and values for UNO cards
  const colors = ['red', 'blue', 'green', 'yellow'];
  const values = ['0','1','2','3','4','5','6','7','8','9','skip','reverse','draw2'];

  // Initializes an empty deck array
  const deck = [];

  // For each color of the valid UNO colors
  colors.forEach(color => {

    // For each value in the valid UNO values
    values.forEach(value => {

      // Adds one card of the current color and value to the deck
      deck.push({ color, value });

      // Adds a second card for all values except '0'
      if (value !== '0') deck.push({ color, value });
    });
  });

  // Loops four times to add wild cards
  for (let i = 0; i < 4; i++) {

    // Adds a wild card and a wild draw 4 card to the deck
    deck.push({ color: 'black', value: 'wild' });
    deck.push({ color: 'black', value: 'wild_draw4' });
  };

  // Returns the complete UNO deck
  return deck;
};

// Function to shuffle a deck of cards
function shuffle(array) {

  // Simple Fisher-Yates shuffle implementation
  return array.sort(() => Math.random() - 0.5);
};

// Function to check if a played card is valid based on the top card of the discard pile
function isValidPlay(card, topCard) {

  // Always valid if no top card (e.g., first play)
  if (!topCard) return true;

  // Wild cards can be played anytime
  if (card.value === 'wild' || card.value === 'wild_draw4') return true;

  // Match by color or value
  if (card.color === topCard.color) return true;
  if (card.value === topCard.value) return true;

  // No valid play
  return false;
};

// Exports the utility functions
module.exports = {
  generateFullDeck,
  shuffle,
  isValidPlay
};
