import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { TranslationLoader } from '../core/i18n/translation-loader';
import { InvitationDto } from '../core/services/invitation-api.service';
import { CrmStateService } from '../services/crm-state.service';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { UsersComponent } from './users.component';

const LINK = 'https://example.com/invite/accept?token=abc';

/** The users page with one pending invitation, for someone who may write users. */
function setup(over: Partial<InvitationDto>) {
  const invite = {
    id: 'i1', email: 'amina@example.com', display_name: 'Amina', role: 'ADMIN', status: 'PENDING', team_id: null,
    expires_at: '2030-01-01T00:00:00Z', send_count: 1, invited_by_name: 'Admin', ...over,
  } as InvitationDto;
  const state = {
    users: signal([]), activeUsers: signal([]), teams: signal([]), currentUserId: signal('me'), breadcrumbLabel: signal(''),
    invitations: signal([invite]), invitationsLoaded: signal(true), loadInvitations: vi.fn(), resendInvitation: vi.fn(), hasAuthority: () => true,
  };
  const actions: Record<string, (...args: unknown[]) => unknown> = {};
  TestBed.configureTestingModule({
    imports: [UsersComponent],
    providers: [
      provideRouter([]),
      { provide: CrmStateService, useValue: state },
      { provide: VoiceRegistry, useValue: { provide: (a: typeof actions) => { Object.assign(actions, a); return () => undefined; } } },
      { provide: TranslationLoader, useValue: { load: () => of({}) } },
    ],
  });
  const fixture = TestBed.createComponent(UsersComponent);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { state, actions, copyButton: () => el.querySelector('button[title="nx.sta.users.copyLinkTitle"]'), text: () => el.textContent ?? '' };
}

describe('the invitation link on the users page', () => {
  const writeText = vi.fn(async () => undefined);
  beforeEach(() => {
    writeText.mockClear();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  });

  it('is copied when the server sent it', () => {
    const page = setup({ invitation_url: LINK });
    (page.copyButton() as HTMLButtonElement).click();
    expect(writeText).toHaveBeenCalledWith(LINK);
  });

  it('has no copy button when the server kept it, and the other actions stay', () => {
    const page = setup({ token: null, invitation_url: null });
    expect(page.text()).toContain('amina@example.com');
    expect(page.copyButton()).toBeNull();
    expect(page.text()).toContain('nx.sta.users.resend');
  });

  it('refuses the voice command too, without sending the invitation again', async () => {
    const page = setup({ token: null, invitation_url: null });
    await expect(page.actions['users.invitation.copy']('Amina')).rejects.toMatchObject({ key: 'nx.sta.voice.notAllowed' });
    expect(writeText).not.toHaveBeenCalled();
    expect(page.state.resendInvitation).not.toHaveBeenCalled();
  });
});
