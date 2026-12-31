import { PIECE_TYPES } from './engine';
import { newUnlocks, type Unlock } from './game/achievements';
import { rankReward } from './game/boosters';
import { getProfile, grantRewards, type SaveData } from './game/save';
import { requestPersistentStorage, SaveStore } from './game/store';
import { SYNC_URL } from './sync/config';
import { FamilySync, httpApi } from './sync/family-sync';
import { Groups, httpGroupApi } from './sync/groups';
import { preloadPieces } from './ui/assets';
import { Sfx } from './ui/audio';
import { Toaster } from './ui/badges';
import { h, type Screen } from './ui/dom';
import { badgesScreen } from './ui/screens/badges';
import { cityScreen } from './ui/screens/city';
import { crewScreen } from './ui/screens/crew';
import { grownupsScreen } from './ui/screens/grownups';
import { homeScreen } from './ui/screens/home';
import { leaderboardScreen, type LeaderboardTab } from './ui/screens/leaderboard';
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
  /** This device's id (per-device tallies such as boosters used). */
  readonly deviceId = this.store.data.deviceId;
  /** "New rank!" toasts. Screens decide when it's a calm moment to show them. */
  readonly toaster = new Toaster(this.sfx);
  private host: HTMLElement;
  private screen: Screen | null = null;
  /** A newer version of the game is installed; reload next time we're back at the player picker. */
  updateReady = false;
  /** Family sync (players and progress shared between linked devices). */
  readonly sync = new FamilySync(this.store, SYNC_URL ? httpApi(SYNC_URL) : null, undefined, (changed) => {
    // New players or progress from another device: refresh the player picker if it's showing.
    if (changed && this.screenName === 'profiles') this.show(profilesScreen(this), 'profiles');
  });
  private screenName = '';
  /** Titanic crews: the weekly goal and the sticker chat. */
  readonly groups = new Groups(this.store, SYNC_URL ? httpGroupApi(SYNC_URL) : null);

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
    // Sync when the app opens, whenever it comes back to the front, and every minute while open.
    const refresh = () => {
      void this.sync.syncNow();
      void this.groups.refreshAll();
    };
    refresh();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refresh();
    });
    window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 60_000);
  }

  /**
   * Save a change for one kid and report any achievement ranks it unlocked. Every change
   * that can move a counter (moves, level wins, free-play best) goes through here.
   */
  track(profileId: string, change: (save: SaveData) => SaveData): Unlock[] {
    const before = getProfile(this.store.data, profileId);
    this.store.update(change);
    const after = getProfile(this.store.data, profileId);
    const unlocks = before && after ? newUnlocks(before, after) : [];
    // Every new badge rank earns a fan for the booster panel.
    for (const u of unlocks) {
      let fans = 0;
      this.store.update((save) => {
        const r = grantRewards(save, profileId, [rankReward(u.def.id, u.tier)]);
        fans = r.added.fan;
        return r.save;
      });
      if (fans > 0) u.fans = fans;
    }
    return unlocks;
  }

  private show(screen: Screen, name = ''): void {
    this.screen?.destroy?.();
    this.screen = screen;
    this.screenName = name;
    this.host.replaceChildren(screen.el);
  }

  showProfiles(): void {
    if (this.updateReady) {
      window.location.reload();
      return;
    }
    this.show(profilesScreen(this), 'profiles');
  }

  showCrew(profileId: string): void {
    this.show(crewScreen(this, profileId));
  }

  showCity(profileId: string): void {
    this.show(cityScreen(this, profileId));
  }

  showGrownups(): void {
    this.show(grownupsScreen(this));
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

  showBadges(profileId: string): void {
    this.show(badgesScreen(this, profileId));
  }

  /** The leaderboard. From a player's home, back goes there; from the start screen, back to players. */
  showLeaderboard(profileId: string | null, tab: LeaderboardTab = 'stars'): void {
    this.show(leaderboardScreen(this, profileId, tab));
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
