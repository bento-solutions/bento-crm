import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WhisperService } from './whisper.service';

describe('loading Whisper at the press', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is skipped when the server transcribes, and done otherwise', async () => {
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(new Error('refused')) } });
    const whisper = TestBed.inject(WhisperService);
    const load = vi.spyOn(whisper, 'load').mockResolvedValue(undefined);
    await expect(whisper.start(false)).rejects.toThrow('refused');
    expect(load).not.toHaveBeenCalled();
    await expect(whisper.start()).rejects.toThrow('refused');
    expect(load).toHaveBeenCalledOnce();
  });
});
