import { describe, expect, it } from 'vitest';
import { mouseCode, reservedKey, talkKeyName, typesText } from './talk-key';

describe('push-to-talk key', () => {
  it('names keys the way they are printed on the keyboard', () => {
    expect(talkKeyName('CapsLock')).toBe('Caps Lock');
    expect(talkKeyName('KeyQ')).toBe('Q');
    expect(talkKeyName('Digit7')).toBe('7');
    expect(talkKeyName('F9')).toBe('F9');
    expect(talkKeyName('ControlRight')).toBe('Right Ctrl');
    expect(talkKeyName(mouseCode(3))).toBe('Mouse back button');
  });
  it('knows which keys type text and which cannot be used', () => {
    expect(typesText('KeyA')).toBe(true);
    expect(typesText('Space')).toBe(true);
    expect(typesText('CapsLock')).toBe(false);
    expect(typesText('F8')).toBe(false);
    expect(reservedKey('Escape')).toBe(true);
    expect(reservedKey('Tab')).toBe(true);
    expect(reservedKey('CapsLock')).toBe(false);
  });
});
