import './style.css';
import { App } from './app';

// Stop iOS pinch-zoom and double-tap zoom from fighting the board.
document.addEventListener('gesturestart', (e) => e.preventDefault());

void new App(document.querySelector<HTMLElement>('#app')!).start();
