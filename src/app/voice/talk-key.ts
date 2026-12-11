import { Injectable, computed, signal } from '@angular/core';

/**
 * The push-to-talk key: Caps Lock unless the person chose another key or a mouse side button, kept in this
 * browser. A key that types (a letter, Space) does not start listening while the person types in a field.
 */
const KEY = 'bento_next_voice_talk_key';
export const DEFAULT_TALK_KEY = 'CapsLock';

/** Mouse buttons are stored as "Mouse3" (middle), "Mouse4" (back), "Mouse5" (forward). */
export const mouseCode = (button: number): string => `Mouse${button + 1}`;

const NAMES: Record<string, string> = {
  CapsLock: 'Caps Lock', Space: 'Space', ScrollLock: 'Scroll Lock', Pause: 'Pause', Insert: 'Insert',
  ControlRight: 'Right Ctrl', ControlLeft: 'Left Ctrl', AltRight: 'Right Alt', AltLeft: 'Left Alt',
  ShiftRight: 'Right Shift', ShiftLeft: 'Left Shift', MetaLeft: 'Windows', MetaRight: 'Right Windows',
  ContextMenu: 'Menu', Backquote: '`', Home: 'Home', End: 'End', PageUp: 'Page Up', PageDown: 'Page Down',
  ArrowUp: 'Up arrow', ArrowDown: 'Down arrow', ArrowLeft: 'Left arrow', ArrowRight: 'Right arrow',
  NumpadEnter: 'Numpad Enter', Mouse3: 'Middle mouse button', Mouse4: 'Mouse back button', Mouse5: 'Mouse forward button',
};

/** "KeyQ" → "Q", "Digit1" → "1", "Numpad5" → "Numpad 5", "F9" → "F9". */
export function talkKeyName(code: string): string {
  if (NAMES[code]) return NAMES[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad/.test(code)) return 'Numpad ' + code.slice(6);
  return code;
}

/** Keys that type text: they only count outside text fields. */
export function typesText(code: string): boolean {
  return /^(Key[A-Z]|Digit\d|Numpad\d|Space|Minus|Equal|Bracket(Left|Right)|Backslash|Semicolon|Quote|Comma|Period|Slash|Backquote|IntlBackslash)$/.test(code);
}

/** Keys that cannot be push-to-talk: they are needed to close dialogs, move between fields and send forms. */
export function reservedKey(code: string): boolean {
  return /^(Escape|Tab|Enter|Backspace|Delete)$/.test(code);
}

const inTextField = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'
    || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file)$/.test((el as HTMLInputElement).type));
};

@Injectable({ providedIn: 'root' })
export class TalkKeyService {
  readonly code = signal(this.read());
  readonly name = computed(() => talkKeyName(this.code()));
  readonly isMouse = computed(() => this.code().startsWith('Mouse'));
  /** True while Settings waits for the person to press the new key: it must not start listening then. */
  readonly capturing = signal(false);

  private read(): string {
    try { return localStorage.getItem(KEY) || DEFAULT_TALK_KEY; } catch { return DEFAULT_TALK_KEY; }
  }

  set(code: string): void {
    if (!code || reservedKey(code)) return;
    this.code.set(code);
    try { if (code === DEFAULT_TALK_KEY) localStorage.removeItem(KEY); else localStorage.setItem(KEY, code); } catch { /* private mode */ }
  }

  /** Whether this key event is the push-to-talk key, where it may be used. */
  matchesKey(e: KeyboardEvent): boolean {
    if (e.code !== this.code()) return false;
    return !(typesText(e.code) && inTextField(e.target));
  }

  matchesMouse(e: MouseEvent): boolean {
    return this.isMouse() && mouseCode(e.button) === this.code();
  }
}
