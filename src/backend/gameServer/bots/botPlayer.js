// botPlayer.js
// BotPlayer class to simulate a bot player in the card game

// Imports the required modules
const { io } = require('socket.io-client');

// BotPlayer class definition
class BotPlayer {

  // Static variable to prevent concurrent UNO penalty processing
  static unoPenaltyLock = false;

  // Map of pending UNO timers by target user
  static unoTimers = new Map();

  // Constructor to initialize the BotPlayer instance
  constructor(serverUrl, roomCode, user_id, options = {}, verboseGameplay = false) {

    // Initializes instance variables
    this.serverUrl = serverUrl;                               // Server URL for the game
    this.roomCode = roomCode;                                 // Room code to join    
    this.user_id = user_id;                                   // Unique identifier for the bot player
    this.deck = [];                                           // The bot's current deck of cards
    this.canPlay = false;                                     // Flag indicating if the bot can play
    this.pendingTurnTimer = null;                             // Timer for pending turn actions
    this.difficulty = options.difficulty ?? 'easy';           // Difficulty level of the bot
    this.verboseGameplay = verboseGameplay;                   // Flag for verbose gameplay logging
    this.lastJoinTs = 0;                                      // Timestamp of the last join attempt
    this.joinDebounceMs = options.joinDebounceMs ?? 300;      // Debounce time for join attempts
    this.lastDeckHash = '';                                   // Hash of the last received deck
    this.minDelayMs = options.minDelayMs ?? 3000;             // Minimum delay for bot actions
    this.maxDelayMs = options.maxDelayMs ?? 5000;             // Maximum delay for bot actions
    this.penaltyTimeoutMs = options.penaltyTimeoutMs ?? 2000; // Timeout for UNO penalty checks

    // Initializes the socket connection to the server
    this.socket = io(serverUrl, {
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: options.reconnectionAttempts ?? 10,
      reconnectionDelay: options.reconnectionDelay ?? 500,
      transports: options.transports ?? ['websocket', 'polling']
    });

    // Sets up socket event handlers
    this.socket.on('connect', () => {

      // Joins the specified room upon connection
      this.join();
    });

    // Handles the 'deckAssigned' event to receive the bot's deck
    this.socket.on('deckAssigned', (data) => {

      // Parses the new deck from the received data
      const newDeck = Array.isArray(data.deck) ? data.deck : JSON.parse(data.deck);

      // Creates a hash of the new deck for change detection
      const hash = JSON.stringify(newDeck);

      // If the deck has changed
      if (hash !== this.lastDeckHash) {

        // Logs the received deck if verbose gameplay is enabled
        if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} received its deck:`, newDeck);

        // Updates the bot's deck
        this.deck = newDeck;

        // Updates the last deck hash
        this.lastDeckHash = hash;
      };
    });

    // Handles the 'disconnect' event
    this.socket.on('disconnect', (reason) => {

      // Logs the disconnection event
      if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} disconnected: ${reason}`);

      // Sets canPlay to false on disconnect
      this.canPlay = false;

      // if there is a pending turn timer
      if (this.pendingTurnTimer) {

        // Clears the pending turn timer
        clearTimeout(this.pendingTurnTimer);

        // Resets the pending turn timer variable
        this.pendingTurnTimer = null;
      };
    });

    // Handles errors when joining a room
    this.socket.on('errorJoin', (data) => console.error(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} error joining room:`, data));

    // Handles errors when playing a card
    this.socket.on('errorPlayCard', (data) => console.error(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} error playing card:`, data));

    // Handles the 'gameStarted' event
    this.socket.on('gameStarted', (data) => {

      // Logs the game start event if verbose gameplay is enabled
      if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} sees gameStarted:`, data);

      // Sets canPlay to true when the game starts
      this.canPlay = true;
    });

    // Handles the 'gamePaused' event
    this.socket.on('gamePaused', (data) => {

      // Logs the game pause event if verbose gameplay is enabled
      if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} sees gamePaused:`, data);

      // Sets canPlay to false when the game is paused
      this.canPlay = false;
    });

    // Handles the 'gameResumed' event
    this.socket.on('gameResumed', (data) => {


      // Logs the game resume event if verbose gameplay is enabled
      if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} sees gameResumed:`, data);

      // Sets canPlay to true when the game resumes
      this.canPlay = true;
    });

    // Handles the 'gameFinished' event
    this.socket.on('gameFinished', (data) => {

      // Logs the game finish event if verbose gameplay is enabled
      if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} sees gameFinished:`, data);

      // Sets canPlay to false when the game finishes
      this.canPlay = false;
    });

    // Handles the 'nextTurn' event
    this.socket.on('nextTurn', (data) => {

      // If it's the bot's turn and it can play
      if (this.canPlay && data.currentPlayer === this.user_id) {

        // Calculates a random delay within the specified range
        const delay = this.randomDelay(this.minDelayMs, this.maxDelayMs);

        // Sets a timer to take the bot's turn after the calculated delay
        this.pendingTurnTimer = setTimeout(async () => {

          // Takes the bot's turn
          await this.takeTurn(data.topCard || null);

          // Clears the pending turn timer variable
          this.pendingTurnTimer = null;
        }, delay);
      };
    });

    // Handles the 'cardDrawn' event
    this.socket.on('cardDrawn', ({ user_id, card }) => {

      // If the bot is the one who drew the card
      if (user_id === this.user_id) {

        // Adds the drawn card to the bot's deck
        this.deck.push(card);

        // Updates the last deck hash after drawing a card
        this.lastDeckHash = JSON.stringify(this.deck);

        // Logs the drawn card if verbose gameplay is enabled
        if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} added drawn card:`, card);
      };
    });

    // Handles the 'cardPlayed' event
    this.socket.on('cardPlayed', ({ user_id, card }) => {

      // If the bot is the one who played the card
      if (user_id === this.user_id) {

        // Finds the index of the played card in the bot's deck
        const idx = this.deck.findIndex(c => c.value === card.value && (c.color === card.color || c.color === 'black'));

        // If the card is found in the deck
        if (idx >= 0) {

          // Removes the played card from the bot's deck
          this.deck.splice(idx, 1);

          // Sets the last deck hash after playing a card
          this.lastDeckHash = JSON.stringify(this.deck);
        };

      // If another player played the card
      } else {

        // Logs the played card by another player if verbose gameplay is enabled
        if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} saw that ${user_id <= 10 ? 'Bot' : 'Player'} ${user_id} played card:`, card);
      };
    });

    // Handles the 'deckSizeUpdated' event
    this.socket.on('deckSizeUpdated', ({ user_id, deckSize }) => {

      // If the update is for this bot
      if (user_id === this.user_id) {

        // Logs the bot's own deck size update if verbose gameplay is enabled
        if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} now has ${deckSize} cards`);

      // If the update is for another player
      } else {

        // Logs other players' deck size updates if verbose gameplay is enabled
        if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} saw that ${user_id <= 10 ? 'Bot' : 'Player'} ${user_id} now has ${deckSize} cards`);

        // If another player has exactly 1 card
        if (deckSize === 1) {

          // If no timer exists for this target
          if (!BotPlayer.unoTimers.has(user_id)) {

            // Starts a penalty timer
            const timer = setTimeout(() => {

              // If still pending after timeout
              if (BotPlayer.unoTimers.has(user_id)) {

                // Logs the UNO penalty action if verbose gameplay is enabled
                if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} penalizes ${user_id} for not declaring UNO`);

                // Emits the 'declareUno' event to penalize the target player
                this.socket.emit('declareUno', { code: this.roomCode, user_id: this.user_id, target_user_id: user_id });

                // Removes the timer from the map
                BotPlayer.unoTimers.delete(user_id);
              }
            }, this.penaltyTimeoutMs);

            // Stores the timer in the map
            BotPlayer.unoTimers.set(user_id, timer);
          };
        };
      };
    });

    // Handles the 'playerJoined' event
    this.socket.on('playerJoined', (data) => {

      // If the joining player is this bot
      if (data.user_id === this.user_id) {

        // Logs the join attempt if verbose gameplay is enabled
        if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} joined the room`);
      };
    });

    // Handles the 'declareUno' event
    this.socket.on('declareUno', ({ user_id }) => {

      // Logs the UNO declaration if verbose gameplay is enabled
      if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} saw UNO declared by ${user_id <= 10 ? 'Bot' : 'Player'} ${user_id}`);

      // If there is a pending UNO timer for this user
      if (BotPlayer.unoTimers.has(user_id)) {

        // Clears the UNO timer for the user
        clearTimeout(BotPlayer.unoTimers.get(user_id));

        // Removes the timer from the map
        BotPlayer.unoTimers.delete(user_id);
      };
    });

    // Handles the 'unoPenalty' event
    this.socket.on('unoPenalty', ({ penalized }) => {

      // Logs the UNO penalty if verbose gameplay is enabled
      if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} saw penalty applied to ${penalized}`);

      // If there is a pending UNO timer for the penalized user
      if (BotPlayer.unoTimers.has(penalized)) {

        // Clears the UNO timer for the penalized user
        clearTimeout(BotPlayer.unoTimers.get(penalized));

        // Removes the timer from the map
        BotPlayer.unoTimers.delete(penalized);
      };
    });
  };

  // Method for the bot to join a room
  join() {

    // Gets the current timestamp
    const now = Date.now();

    // Debounces join attempts to avoid spamming
    if (now - this.lastJoinTs < this.joinDebounceMs) return;

    // Updates the last join timestamp
    this.lastJoinTs = now;

    // Emits the 'joinRoom' event to join the specified room
    this.socket.emit('joinRoom', { code: this.roomCode, user_id: this.user_id });
  };

  // Method for the bot to take its turn
  async takeTurn(topCard) {

    // Finds a valid card to play based on the top card
    const candidate = this.findValidCard(topCard);

    // If a valid card is found
    if (candidate) {

      // Prepares the card to play (handles wild cards)
      const cardToPlay = this.prepareCard(candidate);

      // Plays the selected card
      this.playCard(cardToPlay);

    // If no valid card is found
    } else {

      // Logs that the bot has no valid move if verbose gameplay is enabled
      if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} has no valid move, drawing a card...`);

      // Emits the 'drawCard' event to draw a card
      this.socket.emit('drawCard', { code: this.roomCode, user_id: this.user_id, voluntary: true });

      // Waits briefly to allow the server to process the drawn card
      await new Promise(r => setTimeout(r, 500));

      // Tries to find a valid card again after drawing
      const retry = this.findValidCard(topCard);

      // If a valid card is found after drawing
      if (retry) {

        // Prepares the card to play (handles wild cards)
        const cardToPlay = this.prepareCard(retry);

        // Plays the selected card
        this.playCard(cardToPlay);

      } else {

        // Logs that the bot still has no valid move if verbose gameplay is enabled
        if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} still has no valid move, passing turn`);

        // Emits the 'passTurn' event to pass the turn
        this.socket.emit('passTurn', { code: this.roomCode, user_id: this.user_id });
      };
    };
  };

  // Method to find a valid card to play based on the top card
  findValidCard(topCard) {

    // If there is no top card, return the first card in the deck (unlikely scenario)
    if (!topCard) return this.deck[0] || null;

    // Filters the deck for valid cards that can be played
    const validCards = this.deck.filter(c =>
      c.color === 'black' ||
      c.color === topCard.color ||
      c.value === topCard.value
    );

    // Returns null if no valid cards are found
    if (validCards.length === 0) return null;

    // Selects a card to play based on the bot's difficulty level
    switch (this.difficulty) {

      // If the difficulty is 'easy'
      case 'easy':

        // Plays the first valid card for easy difficulty
        return validCards[0];

      // If the difficulty is 'medium'
      case 'medium':

        // Prioritizes action cards
        const actionCard = validCards.find(c => ['skip','reverse','draw2','wild_draw4'].includes(c.value));

        // Plays an action card if available, otherwise plays the first valid card
        return actionCard || validCards[0];

      // If the difficulty is 'hard'
      case 'hard':

        // Determines the dominant color in the bot's deck
        const dominant = this.pickDominantColor();

        // Prioritizes cards matching the dominant color in the bot's deck
        const sameColorCard = validCards.find(c => c.color === dominant);

        // Plays a card with the dominant color if available, otherwise plays the first valid card
        return sameColorCard || validCards[0];

      // If the difficulty is unknown
      default:

        // Plays the first valid card
        return validCards[0];
    };
  };

  // Method to prepare a card before playing (handles wild cards)
  prepareCard(card) {

    // If the card is a wild card
    if (card.color === 'black') {

      // Store the chosen color
      let chosenColor;

      // If the bot's difficulty is 'easy'
      if (this.difficulty === 'easy') {

        // Array of possible colors
        const colors = ['red','blue','green','yellow'];

        // Picks a random color
        chosenColor = colors[Math.floor(Math.random()*colors.length)];

      // If the bot's difficulty is 'medium' or 'hard'
      } else {

        // Picks the dominant color from the bot's deck
        chosenColor = this.pickDominantColor();
      };

      // Prepares the card object with the chosen color
      const prepared = { color: chosenColor, value: card.value };

      // Logs the chosen color if verbose gameplay is enabled
      if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} chooses color ${chosenColor} for ${card.value}`);

      // Returns the prepared card object
      return prepared;
    };

    // Returns the original card if it's not a wild card
    return card;
  };

  // Method for the bot to play a card
  playCard(card) {

    // If the bot is disconnected or cannot play
    if (!this.socket.connected || !this.canPlay) {

      // Logs a message and ignores the play attempt
      if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} tried to play while disconnected/paused, ignoring`);

      // Ends the process
      return;
    };

    // Logs the played card if verbose gameplay is enabled
    if (this.verboseGameplay) console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} playing card:`, card, `(new deck size: ${this.deck.length - 1})`);

    // If after playing this card the bot will have exactly 1 card left
    if (this.deck.length - 1 === 1) {

      // Logs the UNO declaration
      console.log(`[${new Date().toLocaleString()}] (${this.roomCode}) Bot ${this.user_id} declares UNO!`);

      // Emits the 'declareUno' event to declare UNO
      this.socket.emit('declareUno', { code: this.roomCode, user_id: this.user_id });
    };

    // Emits the 'playCard' event to play the selected card
    this.socket.emit('playCard', { code: this.roomCode, user_id: this.user_id, card });  
  };

  // Method to pick the dominant color in the bot's deck
  pickDominantColor() {

    // Initializes color counts
    const counts = { red: 0, blue: 0, green: 0, yellow: 0 };

    // For each card in the deck
    for (const deckCard of this.deck) {

      // If the card's color is one of the recognized colors, increment its count
      if (counts[deckCard.color] !== undefined) counts[deckCard.color]++;
    };

    // Stores the order of colors to break ties
    const order = ['red','blue','green','yellow'];

    // Initializes the best color variable
    let best = 'red';

    // Initializes the best count to a value lower than any possible count
    let bestCount = -1;

    // For each color in the predefined order
    for (const color of order) {

      // Checks if the current color has a higher count than the best count
      if (counts[color] > bestCount) {

        // Updates the best count and best color
        bestCount = counts[color];

        // Updates the best color
        best = color;
      };
    };

    // Returns the dominant color
    return best;
  };

  // Method to generate a random delay between minMs and maxMs
  randomDelay(minMs, maxMs) {

    // Calculates the minimum and maximum values
    const min = Math.ceil(minMs);
    const max = Math.floor(maxMs);

    // Returns a random delay between minMs and maxMs
    return Math.floor(Math.random() * (max - min + 1)) + min;
  };
};

// Exports the BotPlayer class
module.exports = BotPlayer;
