import type { PieceType } from '../engine';

/** Character frames. 'grin' exists for Big Dino only (bombs), 'cry' for the cow only ("So close!"). */
export type Frame = 'idle' | 'happy' | 'blink' | 'grin' | 'cry';

/**
 * Tile tints: six clearly different hues (yellow, sky blue, lavender, green, rose, amber) so
 * pieces read at a glance. The white cow sits on blue and black Mono on lavender for contrast.
 */
export const TILE_TINT: Record<PieceType, string> = {
  captain: '#FFF1B3',
  cow: '#BCDCF7',
  mono: '#D8CBF5',
  bigDino: '#DDF2C4',
  ninaDino: '#FFC2CF',
  bull: '#F6CC98',
};

/** Particle colors for pops: each character's main color. */
export const POP_COLOR: Record<PieceType, string> = {
  captain: '#FFD21F',
  cow: '#FFFFFF',
  mono: '#2A2A33',
  bigDino: '#8CD13A',
  ninaDino: '#EE5B3E',
  bull: '#A35A22',
};

export const PIECE_NAME: Record<PieceType, string> = {
  captain: 'Captain Quack',
  cow: 'Cow',
  mono: 'Mono',
  bigDino: 'Big Dino',
  ninaDino: 'Niña Dino',
  bull: 'Bull',
};

export function pieceUrl(type: PieceType, frame: Frame = 'idle'): string {
  const file = frame === 'idle' ? type : `${type}_${frame}`;
  return `${import.meta.env.BASE_URL}pieces/${file}.png`;
}

/** Load every frame up front so swapping faces mid-animation never flickers. */
export function preloadPieces(types: readonly PieceType[]): Promise<void> {
  const frames: Frame[] = ['idle', 'happy', 'blink'];
  const loads = types.flatMap((type) =>
    [...frames, ...(type === 'bigDino' ? (['grin'] as Frame[]) : []), ...(type === 'cow' ? (['cry'] as Frame[]) : [])].map(
      (frame) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = img.onerror = () => resolve();
          img.src = pieceUrl(type, frame);
        }),
    ),
  );
  return Promise.all(loads).then(() => undefined);
}
