// Milestone 1 placeholder: proves the engine runs in the browser by showing a fresh board
// as letters. Real rendering, touch input and animation arrive in milestone 2.
import { boardToString, createRng, newGame, PIECE_LETTERS } from './engine';

const app = document.querySelector<HTMLElement>('#app')!;
const game = newGame(createRng(Date.now()));
const legend = Object.entries(PIECE_LETTERS)
  .map(([type, letter]) => `${letter} = ${type}`)
  .join(', ');

app.innerHTML = `
  <h1>Captain Quack Match-3</h1>
  <p>Engine check (milestone 1). ${legend}</p>
  <pre style="font-size: 2rem; letter-spacing: 0.5em;">${boardToString(game.board)}</pre>
`;
