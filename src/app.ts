import { PIECE_TYPES } from './engine';
import { requestPersistentStorage, SaveStore } from './game/store';
import { preloadPieces } from './ui/assets';
import { Sfx } from './ui/audio';
import { h, type Screen } from './ui/dom';
import { homeScreen } from './ui/screens/home';
import { leaderboardScreen } from './ui/screens/leaderboard';
import { levelScreen } from './ui/screens/level';
import { mapScreen } from './ui/screens/map';
import { playScreen, type PlayMode } from './ui/screens/play';
import { profileEditScreen } from './ui/screens/profile-edit';
import { profilesScreen } from './ui/screens/profiles';

const WAVE = `<svg viewBox="0 0 1200 100" preserveAspectRatio="none" aria-hidden="true"><path fill="#3b98c4" d="M0 40 Q75 20 150 40 T300 40 T450 40 T600 40 T750 40 T900 40 T1050 40 T1200 40 V100 H0z"/></svg>`;

/** Owns the save data and the sound, and switches between screens. */
export class App {
  readonly store = new SaveStore();
  readonly sfx = new Sfx();
  private host: HTMLElement;
  private screen: Screen | null = null;

  constructor(root: HTMLElement) {
    root.replaceChildren(
      h('div', { class: 'sea', html: WAVE.replace('<svg', '<svg class="back"') + WAVE }),
      (this.host = h('div', { class: 'screen-host' }, h('p', { class: 'loading' }, 'Loading…'))),
    );
  }

  async start(): Promise<void> {
    requestPersistentStorage();
    await preloadPieces(PIECE_TYPES);
    this.showProfiles();
  }

  private show(screen: Screen): void {
    this.screen?.destroy?.();
    this.screen = screen;
    this.host.replaceChildren(screen.el);
  }

  showProfiles(): void {
    this.show(profilesScreen(this));
  }

  /** Make a new player (no id) or edit one. */
  showEditor(profileId?: string): void {
    this.show(profileEditScreen(this, profileId));
  }

  showHome(profileId: string): void {
    this.show(homeScreen(this, profileId));
  }

  showPlay(profileId: string, mode: PlayMode): void {
    this.show(playScreen(this, profileId, mode));
  }

  showMap(profileId: string): void {
    this.show(mapScreen(this, profileId));
  }

  showLevel(profileId: string, levelId: number): void {
    this.show(levelScreen(this, profileId, levelId));
  }

  /** The Top 10. From a player's home, back goes there; from the start screen, back to players. */
  showLeaderboard(profileId: string | null): void {
    this.show(leaderboardScreen(this, profileId));
  }
}

/** An id for a new profile. crypto.randomUUID needs https, which the phone-on-Wi-Fi dev setup lacks. */
export function newId(): string {
  try {
    if (crypto.randomUUID) return crypto.randomUUID();
  } catch {
    // fall through
  }
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
