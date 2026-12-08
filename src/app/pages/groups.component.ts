import { Component, DestroyRef, computed, inject, signal, ViewChild, ElementRef, AfterViewChecked, OnDestroy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CrmStateService, CrmGroup, GroupMessage, GroupMeeting, CrmUser } from '../services/crm-state.service';
import { ApiService } from '../services/api.service';
import { TranslationService } from '../services/translation.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { PageComponent } from '../kit/page.component';
import { SegmentedComponent, SegOption } from '../kit/segmented.component';
import { DialogComponent } from '../kit/dialog.component';
import { AvatarComponent } from '../kit/avatar.component';
import { AvatarStackComponent } from '../kit/avatar-stack.component';
import { IconComponent } from '../kit/icon.component';
import { VoiceRegistry } from '../voice/voice-registry.service';
import { VoiceError } from '../voice/voice.service';
import { normalize } from '../voice/voice-parser';

/** A chat message as the API and the live stream send it (the old page read it untyped). */
interface RawGroupMessage { id: string | number; groupId: string | number; authorUserId?: string | number; senderUserId?: string | number; content: string; createdAt?: string; sentAt?: string | Date; readByUserIds?: (string | number)[] }

/** Collaboration groups: group list, live chat and meetings. Logic carried over from bento-crm. */
@Component({
  selector: 'app-groups',
  imports: [FormsModule, TranslatePipe, PageComponent, SegmentedComponent, DialogComponent, AvatarComponent, AvatarStackComponent, IconComponent],
  template: `
    <app-page [label]="'nx.grp.title' | translate" [figure]="'' + state.groups().length" [trailing]="heroTrailing()"
      [action]="canCreateGroup() ? ('nx.grp.create' | translate) : ''" (act)="toggleCreateGroupForm()">

      <div class="grid gap-2 min-[1024px]:h-[calc(100dvh-20rem)] min-[1024px]:min-h-[520px] min-[1024px]:grid-cols-[300px_minmax(0,1fr)]">

        <!-- Group list -->
        <aside class="card flex max-h-[420px] min-h-0 flex-col overflow-hidden min-[1024px]:max-h-none">
          <div class="px-5 pb-3 pt-5">
            <h2 class="card-title">{{ 'nx.grp.listTitle' | translate }}</h2>
            <p class="card-desc mt-1">{{ 'nx.grp.subtitle' | translate }}</p>
          </div>

          <!-- Create group, inline -->
          @if (canCreateGroup()) {
            <div class="grid flex-none transition-[grid-template-rows] duration-200" [class]="showCreateForm() ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'" [attr.inert]="showCreateForm() ? null : ''">
              <div class="min-h-0 overflow-hidden">
                <div class="tile mx-3 mb-3 grid gap-3 p-3">
                  <h3 class="text-[13px] font-semibold">{{ 'nx.grp.create' | translate }}</h3>
                  <label><span class="field-label">{{ 'nx.grp.name' | translate }} *</span>
                    <input class="field" [(ngModel)]="newGroupName" [placeholder]="'nx.grp.namePh' | translate" /></label>
                  <label><span class="field-label">{{ 'nx.grp.description' | translate }}</span>
                    <textarea class="field h-auto py-2.5" rows="2" [(ngModel)]="newGroupDesc" [placeholder]="'nx.grp.descPh' | translate"></textarea></label>
                  <div>
                    <label><span class="field-label">{{ 'nx.grp.members' | translate }} *</span>
                      <input #searchBox class="field" type="text" [placeholder]="'nx.grp.searchUsers' | translate"
                        (input)="searchUsers(searchBox.value)" (focus)="searchUsers(searchBox.value)" (blur)="clearSearchDelay()" /></label>
                    @if (userSearchMatches().length > 0) {
                      <div class="tile-white mt-1 max-h-36 overflow-y-auto p-1">
                        @for (match of userSearchMatches(); track match.id) {
                          <button type="button" class="flex w-full items-center gap-2 rounded-[10px] border-0 bg-transparent px-2 py-1.5 text-start text-[13px]" (click)="addMemberChip(match)">
                            <app-avatar [name]="match.displayName" [size]="22" />
                            <span class="truncate">{{ match.displayName }}</span>
                          </button>
                        }
                      </div>
                    }
                    @if (selectedMemberChips().length > 0) {
                      <div class="mt-2 flex flex-wrap gap-1.5">
                        @for (chip of selectedMemberChips(); track chip.id) {
                          <span class="chip chip-white h-6 pe-1">
                            {{ chip.displayName.split(' ')[0] }}
                            <button type="button" class="grid size-4 place-items-center rounded-full border-0 bg-transparent p-0 text-secondary" (click)="removeMemberChip(chip.id)"
                              [attr.aria-label]="'nx.grp.removeMember' | translate: { name: chip.displayName }" [title]="'nx.grp.removeMember' | translate: { name: chip.displayName }"><app-icon name="close" [size]="14" /></button>
                          </span>
                        }
                      </div>
                    }
                  </div>
                  <div class="flex justify-end gap-1">
                    <button type="button" class="btn btn-white btn-sm" (click)="closeCreateGroupForm()">{{ 'nx.common.cancel' | translate }}</button>
                    <button type="button" class="btn btn-black btn-sm" (click)="saveGroup()" [disabled]="!newGroupName.trim() || selectedMemberChips().length === 0">{{ 'nx.grp.createBtn' | translate }}</button>
                  </div>
                </div>
              </div>
            </div>
          }

          <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
            @for (grp of state.groups(); track grp.id) {
              @let lastMsg = getGroupLastMessage(grp.id);
              @let unreadCount = getUnreadCount(grp.id);
              <button type="button" class="flex w-full items-start justify-between gap-2 rounded-[14px] border-s-4 px-3 py-3 text-start transition-colors"
                [class]="selectedGroupId() === grp.id ? 'border-primary bg-white' : 'border-transparent bg-transparent'"
                [attr.aria-current]="selectedGroupId() === grp.id ? 'true' : null" (click)="selectGroup(grp.id)">
                <span class="block min-w-0 flex-1">
                  <span class="block truncate text-[14px] font-medium">{{ grp.name }}</span>
                  <span class="mt-0.5 block truncate text-[12px] text-secondary">{{ lastMsg ? lastMsg.content : ('nx.grp.noMessages' | translate) }}</span>
                  @if (lastMsg) { <span class="num mt-0.5 block text-[11px] text-faint">{{ getRelativeTime(lastMsg.sentAt) }}</span> }
                </span>
                @if (unreadCount > 0) {
                  <span class="chip num flex-none bg-black text-white" [attr.aria-label]="'nx.grp.unread' | translate: { n: unreadCount }">{{ unreadCount }}</span>
                }
              </button>
            } @empty {
              <p class="px-3 py-8 text-center text-[12px] text-secondary">{{ 'nx.grp.none' | translate }}</p>
            }
          </div>
        </aside>

        <!-- Workspace -->
        <section class="card flex h-[70dvh] min-h-[420px] min-w-0 flex-col overflow-hidden min-[1024px]:h-auto min-[1024px]:min-h-0">
          @if (selectedGroup(); as grp) {
            <div class="flex flex-none flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-5">
              <div class="min-w-0">
                <h2 class="card-title truncate">{{ grp.name }}</h2>
                <p class="card-desc mt-0.5 num">{{ 'nx.grp.membersInSync' | translate: { n: grp.memberUserIds.length } }}</p>
              </div>
              <div class="flex items-center gap-1">
                @if (canWriteGroup()) {
                  <button type="button" class="btn btn-white btn-icon btn-sm w-8" (click)="toggleEditGroupForm(grp)" [attr.aria-expanded]="showEditGroupForm()"
                    [attr.aria-label]="'nx.grp.edit' | translate" [title]="'nx.grp.edit' | translate"><app-icon name="edit" [size]="16" /></button>
                }
                @if (canDeleteGroup()) {
                  <button type="button" class="btn btn-white btn-icon btn-sm w-8 text-danger" (click)="openDeleteGroupModal(grp)"
                    [attr.aria-label]="'nx.grp.delete' | translate" [title]="'nx.grp.delete' | translate"><app-icon name="delete" [size]="16" /></button>
                }
                <app-segmented class="w-[220px] max-w-full" [options]="tabs()" [value]="activeTab()" (valueChange)="setTab($event)" />
              </div>
            </div>

            <!-- Edit group, inline -->
            <div class="grid flex-none transition-[grid-template-rows] duration-200" [class]="showEditGroupForm() ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'" [attr.inert]="showEditGroupForm() ? null : ''">
              <div class="min-h-0 overflow-hidden">
                <div class="tile mx-5 mb-3 grid gap-3 p-4">
                  <h3 class="text-[13px] font-semibold">{{ 'nx.grp.edit' | translate }}</h3>
                  <label><span class="field-label">{{ 'nx.grp.name' | translate }} *</span>
                    <input class="field" [(ngModel)]="editGroupName" [placeholder]="'nx.grp.name' | translate" /></label>
                  <label><span class="field-label">{{ 'nx.grp.description' | translate }}</span>
                    <textarea class="field h-auto py-2.5" rows="2" [(ngModel)]="editGroupDesc" [placeholder]="'nx.grp.descPh' | translate"></textarea></label>
                  <div class="flex justify-end gap-1">
                    <button type="button" class="btn btn-white btn-sm" (click)="closeEditGroupForm()">{{ 'nx.common.cancel' | translate }}</button>
                    <button type="button" class="btn btn-black btn-sm" (click)="saveGroupEdit(grp)" [disabled]="!editGroupName.trim()">{{ 'nx.common.save' | translate }}</button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Chat -->
            @if (activeTab() === 'chat') {
              <div class="flex min-h-0 flex-1 flex-col">
                <div #messageThread id="message-thread" class="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-3" role="log" [attr.aria-label]="'nx.grp.chat' | translate">
                  @for (msg of getGroupMessages(grp.id); track msg.id) {
                    @let isMe = msg.senderUserId === state.currentUserId();
                    <div class="flex max-w-[70%] flex-col" [class]="isMe ? 'ms-auto items-end' : 'items-start'">
                      <div class="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-secondary">
                        @if (!isMe) {
                          <app-avatar [name]="getSenderName(msg.senderUserId)" [size]="20" />
                          <span>{{ getSenderName(msg.senderUserId) }}</span>
                        } @else {
                          <span>{{ 'nx.grp.you' | translate }}</span>
                        }
                      </div>
                      <div class="whitespace-pre-wrap break-words rounded-[16px] px-3.5 py-2 text-[13px] leading-relaxed"
                        [class]="isMe ? 'rounded-se-none bg-primary text-black' : 'rounded-ss-none bg-white text-black'">{{ msg.content }}</div>
                      <span class="num mt-1 text-[11px] text-faint">{{ clock(msg.sentAt) }}</span>
                    </div>
                  }
                </div>
                @if (canWriteGroup()) {
                  <div class="flex flex-none gap-2 px-5 pb-5 pt-2">
                    <input class="field flex-1" type="text" [(ngModel)]="chatInputValue" (keydown.enter)="sendMessage(grp.id)"
                      [placeholder]="'nx.grp.messagePh' | translate" [attr.aria-label]="'nx.grp.messagePh' | translate" />
                    <button type="button" class="btn btn-black" (click)="sendMessage(grp.id)" [disabled]="!chatInputValue.trim()"><app-icon name="send" [size]="18" /> {{ 'nx.grp.send' | translate }}</button>
                  </div>
                }
              </div>
            }

            <!-- Meetings -->
            @if (activeTab() === 'meetings') {
              @let meetings = getMeetingsList(grp.id);
              <div class="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-1">
                <div class="flex flex-wrap items-center justify-between gap-2 pb-3">
                  <h3 class="text-[13px] font-semibold num">{{ 'nx.grp.meetingsCount' | translate: { n: meetings.length } }}</h3>
                  @if (canWriteGroup()) {
                    <button type="button" class="btn btn-white btn-sm" (click)="toggleScheduleForm()" [attr.aria-expanded]="showScheduleForm()"><app-icon name="event" [size]="16" /> {{ 'nx.grp.schedule' | translate }}</button>
                  }
                </div>

                @if (canWriteGroup()) {
                  <div class="grid transition-[grid-template-rows] duration-200" [class]="showScheduleForm() ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'" [attr.inert]="showScheduleForm() ? null : ''">
                    <div class="min-h-0 overflow-hidden">
                      <div class="tile mb-3 grid gap-3 p-4">
                        <h4 class="text-[13px] font-semibold">{{ 'nx.grp.scheduleTitle' | translate }}</h4>
                        <label><span class="field-label">{{ 'nx.grp.m.title' | translate }} *</span>
                          <input class="field" [(ngModel)]="meetTitle" [placeholder]="'nx.grp.m.titlePh' | translate" /></label>
                        <label><span class="field-label">{{ 'nx.grp.m.dateTime' | translate }} *</span>
                          <input class="field num" type="datetime-local" [(ngModel)]="meetDateStr" /></label>
                        <div class="grid gap-3 min-[560px]:grid-cols-2">
                          <label><span class="field-label">{{ 'nx.grp.m.duration' | translate }}</span>
                            <select class="field" [(ngModel)]="meetDuration">
                              @for (d of [30, 60, 90, 120]; track d) { <option [value]="d">{{ 'nx.grp.m.min' | translate: { n: d } }}</option> }
                            </select></label>
                          <label><span class="field-label">{{ 'nx.grp.description' | translate }}</span>
                            <input class="field" [(ngModel)]="meetDesc" [placeholder]="'nx.grp.m.descPh' | translate" /></label>
                        </div>
                        <fieldset>
                          <legend class="field-label">{{ 'nx.grp.m.attendees' | translate }}</legend>
                          <div class="tile-white grid max-h-36 gap-1 overflow-y-auto p-2 min-[560px]:grid-cols-2">
                            @for (uid of grp.memberUserIds; track uid) {
                              <label class="flex cursor-pointer select-none items-center gap-2 rounded-[10px] px-2 py-1.5">
                                <input type="checkbox" [checked]="meetAttendeeIds().includes(uid)" (change)="toggleMeetingAttendee(uid)" />
                                <app-avatar [name]="getSenderName(uid)" [size]="24" />
                                <span class="truncate text-[12px] font-medium">{{ getSenderName(uid) }}</span>
                              </label>
                            }
                          </div>
                        </fieldset>
                        <div class="flex justify-end gap-1">
                          <button type="button" class="btn btn-white btn-sm" (click)="closeScheduleForm()">{{ 'nx.common.cancel' | translate }}</button>
                          <button type="button" class="btn btn-black btn-sm" (click)="saveMeeting(grp.id)" [disabled]="!meetTitle.trim() || !meetDateStr || meetAttendeeIds().length === 0">{{ 'nx.grp.schedule' | translate }}</button>
                        </div>
                      </div>
                    </div>
                  </div>
                }

                <div class="grid gap-2">
                  @for (meet of meetings; track meet.id) {
                    <article class="tile-white grid gap-3 p-5">
                      <div class="flex items-start justify-between gap-2">
                        <div class="min-w-0">
                          <h4 class="text-[15px] font-medium">{{ meet.title }}</h4>
                          @if (meet.description) { <p class="card-desc mt-1">{{ meet.description }}</p> }
                        </div>
                        <span class="chip flex-none" [class]="meetingTone(meet.status)">{{ 'nx.e.meetingStatus.' + meet.status | translate }}</span>
                      </div>
                      <dl class="grid gap-3 border-t border-line pt-3 text-[12px] min-[560px]:grid-cols-2">
                        <div><dt class="text-secondary">{{ 'nx.grp.m.time' | translate }}</dt>
                          <dd class="mt-1 flex items-center gap-1.5 font-medium"><app-icon name="schedule" [size]="16" /><span class="num">{{ meetingWhen(meet.scheduledAt) }} ({{ 'nx.grp.m.min' | translate: { n: meet.durationMinutes } }})</span></dd></div>
                        <div><dt class="text-secondary">{{ 'nx.grp.m.organizer' | translate }}</dt>
                          <dd class="mt-1 flex items-center gap-1.5 font-medium"><app-avatar [name]="getSenderName(meet.organizerUserId)" [size]="20" /><span class="truncate">{{ getSenderName(meet.organizerUserId) }}</span></dd></div>
                      </dl>
                      <div class="flex items-center justify-between border-t border-line pt-3 text-[12px]">
                        <span class="text-secondary">{{ 'nx.grp.m.attendeesShort' | translate }}</span>
                        <app-avatar-stack [names]="attendeeNames(meet)" [size]="24" [max]="3" />
                      </div>
                    </article>
                  } @empty {
                    <p class="tile-white px-5 py-8 text-center text-[12px] text-secondary">{{ 'nx.grp.noMeetings' | translate }}</p>
                  }
                </div>
              </div>
            }
          } @else {
            <div class="grid flex-1 place-items-center p-8 text-center">
              <div class="max-w-[360px]">
                <span class="mx-auto grid size-11 place-items-center rounded-[12px] bg-white"><app-icon name="forum" /></span>
                <h2 class="card-title mt-4">{{ 'nx.grp.selectTitle' | translate }}</h2>
                <p class="card-desc mt-1.5">{{ 'nx.grp.selectText' | translate }}</p>
              </div>
            </div>
          }
        </section>
      </div>
    </app-page>

    <!-- Delete group -->
    <app-dialog [open]="deleteGroupModalOpen() && !!groupToDelete()" [title]="'nx.grp.delete' | translate" [width]="420" [closeLabel]="'nx.common.close' | translate" (closed)="cancelDeleteGroup()">
      <p class="card-desc">{{ 'nx.grp.deleteText' | translate }}</p>
      <p class="card mt-3 px-4 py-3 text-[14px] font-semibold">{{ groupToDelete()?.name }}</p>
      <div class="mt-6 flex justify-end gap-2">
        <button type="button" class="btn btn-ghost" (click)="cancelDeleteGroup()">{{ 'nx.common.cancel' | translate }}</button>
        <button type="button" class="btn bg-danger text-white" (click)="confirmDeleteGroup()"><app-icon name="delete" [size]="18" /> {{ 'nx.common.delete' | translate }}</button>
      </div>
    </app-dialog>
  `,
})
export class GroupsComponent implements AfterViewChecked, OnDestroy {
  state = inject(CrmStateService);
  private route = inject(ActivatedRoute);
  private api = inject(ApiService);
  private eventSource: EventSource | null = null;

  selectedGroupId = signal<string | null>(null);
  activeTab = signal<'chat' | 'meetings'>('chat');

  // Chat signals
  chatInputValue = '';
  @ViewChild('messageThread') messageThreadEl!: ElementRef<HTMLDivElement>;

  // Schedule signals
  showSchedule = signal<boolean>(false);
  meetTitle = '';
  meetDateStr = '';
  meetDuration = 60;
  meetDesc = '';
  meetAttendeeIds = signal<string[]>([]);

  // Create group signals
  showCreateGroup = signal<boolean>(false);
  newGroupName = '';
  newGroupDesc = '';
  selectedMemberChips = signal<CrmUser[]>([]);
  userSearchMatches = signal<CrmUser[]>([]);

  constructor() {
    this.route.queryParams.subscribe(params => {
      if (params['groupId']) {
        this.selectGroup(params['groupId']);
      } else {
        // Auto-select first group for visual richness on landing
        const first = this.state.groups()[0];
        if (first) {
          this.selectGroup(first.id);
        }
      }
    });
  }

  canCreateGroup(): boolean {
    return this.state.hasAuthority('GROUPS_CREATE');
  }

  canWriteGroup(): boolean {
    return this.state.hasAuthority('GROUPS_WRITE');
  }

  canDeleteGroup(): boolean {
    return this.state.hasAuthority('GROUPS_DELETE');
  }

  // Edit group
  showEditGroupForm = signal(false);
  editGroupName = '';
  editGroupDesc = '';

  toggleEditGroupForm(group: CrmGroup) {
    if (!this.canWriteGroup()) return;
    this.editGroupName = group.name;
    this.editGroupDesc = group.description || '';
    this.showEditGroupForm.set(!this.showEditGroupForm());
  }

  closeEditGroupForm() {
    this.showEditGroupForm.set(false);
  }

  saveGroupEdit(group: CrmGroup) {
    if (!this.canWriteGroup() || !this.editGroupName.trim()) return;
    this.state.updateGroup(group.id, { name: this.editGroupName.trim(), description: this.editGroupDesc.trim() });
    this.showEditGroupForm.set(false);
  }

  // Delete group
  deleteGroupModalOpen = signal(false);
  groupToDelete = signal<CrmGroup | null>(null);

  openDeleteGroupModal(group: CrmGroup) {
    if (!this.canDeleteGroup()) return;
    this.groupToDelete.set(group);
    this.deleteGroupModalOpen.set(true);
  }

  cancelDeleteGroup() {
    this.deleteGroupModalOpen.set(false);
    this.groupToDelete.set(null);
  }

  confirmDeleteGroup() {
    if (!this.canDeleteGroup()) return;
    const group = this.groupToDelete();
    if (group) {
      if (this.selectedGroupId() === group.id) this.selectedGroupId.set(null);
      this.state.deleteGroup(group.id);
    }
    this.deleteGroupModalOpen.set(false);
    this.groupToDelete.set(null);
  }

  ngAfterViewChecked() {
    this.scrollChatToBottom();
  }

  ngOnDestroy(): void {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
  }

  selectGroup(groupId: string) {
    this.selectedGroupId.set(groupId);
    this.markMessagesAsRead(groupId);
    this.closeScheduleForm();
    this.activeTab.set('chat');
    this.loadGroupMessages(groupId);
    this.connectGroupStream(groupId);
    setTimeout(() => this.scrollChatToBottom(true), 50);
  }

  private loadGroupMessages(groupId: string): void {
    this.api.getGroupMessages(groupId).subscribe({
      next: (messages: RawGroupMessage[]) => {
        const mapped: GroupMessage[] = messages.map(raw => ({
          id: String(raw.id),
          groupId: String(raw.groupId),
          senderUserId: String(raw.authorUserId || raw.senderUserId),
          content: raw.content,
          sentAt: raw.createdAt ? new Date(raw.createdAt) : (raw.sentAt ? new Date(raw.sentAt) : new Date()),
          readByUserIds: (raw.readByUserIds || []).map(u => String(u))
        }));
        this.state.groupMessages.update(list => {
          const otherGroups = list.filter(m => m.groupId !== groupId);
          return [...otherGroups, ...mapped];
        });
        setTimeout(() => this.scrollChatToBottom(true), 50);
      },
      error: () => console.error('Failed to load group messages')
    });
  }

  private connectGroupStream(groupId: string): void {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('accessToken') : null;
    const streamUrl = this.api.getGroupStreamUrl(groupId) + (token ? `?token=${encodeURIComponent(token)}` : '');

    try {
      this.eventSource = new EventSource(streamUrl, { withCredentials: true });
      this.eventSource.addEventListener('message', (event: MessageEvent) => {
        try {
          const raw = JSON.parse(event.data) as RawGroupMessage | null;
          if (!raw || !raw.id) return;
          const incoming: GroupMessage = {
            id: String(raw.id),
            groupId: String(raw.groupId),
            senderUserId: String(raw.authorUserId || raw.senderUserId),
            content: raw.content,
            sentAt: raw.createdAt ? new Date(raw.createdAt) : (raw.sentAt ? new Date(raw.sentAt) : new Date()),
            readByUserIds: (raw.readByUserIds || []).map(u => String(u))
          };
          this.state.groupMessages.update(list => {
            if (list.some(m => m.id === incoming.id)) {
              return list;
            }
            return [...list, incoming];
          });
          if (this.selectedGroupId() === groupId) {
            setTimeout(() => this.scrollChatToBottom(true), 50);
          }
        } catch (e) {
          console.error('Failed to parse SSE message', e);
        }
      });
      this.eventSource.onerror = (err) => {
        console.debug('Group stream connection error, will reconnect', err);
      };
    } catch (e) {
      console.error('Failed to initialize EventSource', e);
    }
  }

  markMessagesAsRead(groupId: string) {
    const meId = this.state.currentUserId();
    this.state.groupMessages.update(list => list.map(m => {
      if (m.groupId === groupId && !m.readByUserIds.includes(meId)) {
        return { ...m, readByUserIds: [...m.readByUserIds, meId] };
      }
      return m;
    }));
  }

  selectedGroup = computed(() => {
    const id = this.selectedGroupId();
    if (!id) return null;
    return this.state.groups().find(g => g.id === id) || null;
  });

  // Group Details
  getGroupMessages(groupId: string): GroupMessage[] {
    return this.state.groupMessages().filter(m => m.groupId === groupId);
  }

  getGroupLastMessage(groupId: string): GroupMessage | undefined {
    const msgs = this.getGroupMessages(groupId);
    return msgs.length > 0 ? msgs[msgs.length - 1] : undefined;
  }

  getMeetingsList(groupId: string): GroupMeeting[] {
    return this.state.groupMeetings()
      .filter(m => m.groupId === groupId)
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  }

  getUnreadCount(groupId: string): number {
    const meId = this.state.currentUserId();
    return this.state.groupMessages().filter(m =>
      m.groupId === groupId && !m.readByUserIds.includes(meId)
    ).length;
  }

  // Chat actions
  sendMessage(groupId: string) {
    if (!this.canWriteGroup() || !this.chatInputValue.trim()) return;

    this.state.sendGroupMessage(groupId, this.state.currentUserId(), this.chatInputValue.trim());
    this.chatInputValue = '';
    setTimeout(() => this.scrollChatToBottom(true), 50);
  }

  scrollChatToBottom(force = false) {
    if (this.messageThreadEl) {
      const el = this.messageThreadEl.nativeElement;
      // Scroll if forced or already close to bottom
      if (force || (el.scrollHeight - el.scrollTop - el.clientHeight < 150)) {
        el.scrollTop = el.scrollHeight;
      }
    }
  }

  // Schedule meeting actions
  toggleScheduleForm() {
    if (!this.canWriteGroup()) return;
    this.showSchedule.set(!this.showSchedule());
    if (this.showSchedule()) {
      this.meetTitle = '';
      this.meetDateStr = '';
      this.meetDuration = 60;
      this.meetDesc = '';
      // Default attendees to everyone in group except current user
      const grp = this.selectedGroup();
      if (grp) {
        this.meetAttendeeIds.set(grp.memberUserIds);
      }
    }
  }

  closeScheduleForm() {
    this.showSchedule.set(false);
  }

  showScheduleForm(): boolean {
    return this.showSchedule();
  }

  toggleMeetingAttendee(userId: string) {
    this.meetAttendeeIds.update(list => {
      if (list.includes(userId)) {
        return list.filter(id => id !== userId);
      } else {
        return [...list, userId];
      }
    });
  }

  saveMeeting(groupId: string) {
    if (!this.canWriteGroup() || !this.meetTitle.trim() || !this.meetDateStr) return;

    this.state.scheduleMeeting({
      groupId,
      title: this.meetTitle.trim(),
      description: this.meetDesc.trim() || undefined,
      scheduledAt: new Date(this.meetDateStr),
      durationMinutes: Number(this.meetDuration),
      organizerUserId: this.state.currentUserId(),
      attendeeUserIds: this.meetAttendeeIds()
    });

    this.closeScheduleForm();
  }

  // Create group actions
  toggleCreateGroupForm() {
    if (!this.canCreateGroup()) return;
    this.showCreateGroup.set(!this.showCreateGroup());
    if (this.showCreateGroup()) {
      this.newGroupName = '';
      this.newGroupDesc = '';
      this.selectedMemberChips.set([]);
      this.userSearchMatches.set([]);
    }
  }

  closeCreateGroupForm() {
    this.showCreateGroup.set(false);
  }

  showCreateForm(): boolean {
    return this.showCreateGroup();
  }

  searchUsers(query: string) {
    const cleaned = query.toLowerCase().trim();
    if (!cleaned) {
      this.userSearchMatches.set([]);
      return;
    }
    const currentChips = this.selectedMemberChips().map(c => c.id);
    const candidates = this.state.users().filter(u =>
      u.isActive &&
      u.id !== this.state.currentUserId() &&
      !currentChips.includes(u.id) &&
      u.displayName.toLowerCase().includes(cleaned)
    );
    this.userSearchMatches.set(candidates);
  }

  clearSearchDelay() {
    setTimeout(() => {
      this.userSearchMatches.set([]);
    }, 200);
  }

  addMemberChip(user: CrmUser) {
    this.selectedMemberChips.update(chips => [...chips, user]);
    this.userSearchMatches.set([]);
  }

  removeMemberChip(userId: string) {
    this.selectedMemberChips.update(chips => chips.filter(c => c.id !== userId));
  }

  saveGroup() {
    if (!this.canCreateGroup() || !this.newGroupName.trim()) return;

    const meId = this.state.currentUserId();
    const members = Array.from(new Set([
      meId,
      ...this.selectedMemberChips().map(c => c.id)
    ]));

    const grp = this.state.createGroup({
      name: this.newGroupName.trim(),
      description: this.newGroupDesc.trim() || undefined,
      createdByUserId: meId,
      memberUserIds: members
    });

    this.showCreateGroup.set(false);
    this.selectGroup(grp.id);
  }

  // Helpers
  getSenderName(userId: string): string {
    return this.state.users().find(u => u.id === userId)?.displayName || this.t('nx.grp.unknown');
  }

  getRelativeTime(date: Date): string {
    const diffMs = new Date().getTime() - new Date(date).getTime();
    const diffHrs = Math.floor(diffMs / 3600000);

    if (diffHrs < 1) {
      const mins = Math.floor(diffMs / 60000);
      return mins <= 1 ? this.t('nx.grp.rel.now') : this.t('nx.grp.rel.min', { n: mins });
    }
    if (diffHrs < 24) {
      return this.t('nx.grp.rel.hour', { n: diffHrs });
    }
    const days = Math.floor(diffHrs / 24);
    return days === 1 ? this.t('nx.grp.rel.yesterday') : this.t('nx.grp.rel.days', { n: days });
  }

  // ── New front end: presentation helpers and voice actions (not in bento-crm) ──
  private i18n = inject(TranslationService);
  private t = (key: string, params?: Record<string, string | number>): string => { this.i18n.currentLang(); return this.i18n.t(key, params); };

  /** Grey part of the hero figure: unread messages across the groups loaded this session. */
  heroTrailing = computed(() => {
    const meId = this.state.currentUserId();
    const unread = this.state.groupMessages().filter(m => !m.readByUserIds.includes(meId)).length;
    return unread > 0 ? ' · ' + this.t('nx.grp.unread', { n: unread }) : '';
  });

  tabs = computed<SegOption[]>(() => [{ value: 'chat', label: this.t('nx.grp.chat') }, { value: 'meetings', label: this.t('nx.grp.meetings') }]);
  setTab(value: string): void { this.activeTab.set(value as 'chat' | 'meetings'); }

  /** Replaces the old status badge class helper (getMeetingStatusClass). */
  meetingTone(status: string): string { return status === 'completed' ? 'chip-pos' : status === 'cancelled' ? 'chip-neg' : 'chip-axis'; }

  /** HH:mm */
  clock(date: Date): string { return new Date(date).toLocaleTimeString(this.i18n.currentLang(), { hour: '2-digit', minute: '2-digit', hour12: false }); }
  /** dd MMM, HH:mm */
  meetingWhen(date: Date): string { return new Date(date).toLocaleString(this.i18n.currentLang(), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }); }
  attendeeNames(meet: GroupMeeting): string[] { return meet.attendeeUserIds.map(id => this.getSenderName(id)); }

  // Voice commands of this page (voice/commands/groups.commands.ts) act through these.
  private groupByName(spoken: unknown): CrmGroup {
    const wanted = normalize(String(spoken));
    const list = this.state.groups();
    const hit = list.find(g => normalize(g.name) === wanted) ?? list.find(g => normalize(g.name).includes(wanted));
    if (!hit) throw new VoiceError('nx.voice.notFound', { name: String(spoken) });
    return hit;
  }
  private currentGroup(): CrmGroup {
    const grp = this.selectedGroup();
    if (!grp) throw new VoiceError('nx.grp.voice.noGroup');
    return grp;
  }
  private openScheduleByVoice(title: unknown): void {
    this.currentGroup();
    this.activeTab.set('meetings');
    if (!this.showSchedule()) this.toggleScheduleForm();
    this.meetTitle = String(title ?? '');
  }
  private voiceActions = inject(DestroyRef).onDestroy(inject(VoiceRegistry).provide({
    'groups.form': name => { if (!this.showCreateGroup()) this.toggleCreateGroupForm(); this.newGroupName = String(name ?? ''); },
    'groups.create': (name, member) => {
      const wanted = normalize(String(member));
      const user = this.state.users().find(u => u.isActive && u.id !== this.state.currentUserId() && normalize(u.displayName).includes(wanted));
      if (!user) throw new VoiceError('nx.voice.notFound', { name: String(member) });
      if (!this.showCreateGroup()) this.toggleCreateGroupForm();
      this.newGroupName = String(name);
      this.selectedMemberChips.set([user]);
      this.saveGroup();
    },
    'groups.open': name => this.selectGroup(this.groupByName(name).id),
    'groups.tab': tab => { this.currentGroup(); this.setTab(String(tab)); },
    'groups.message': (text, group) => {
      if (group) this.selectGroup(this.groupByName(group).id);
      const grp = this.currentGroup();
      this.chatInputValue = String(text);
      this.sendMessage(grp.id);
    },
    'groups.meeting.form': title => this.openScheduleByVoice(title),
    'groups.meeting.new': (title, hour) => {
      this.openScheduleByVoice(title);
      const d = new Date();
      d.setDate(d.getDate() + 1);
      const two = (n: number): string => String(n).padStart(2, '0');
      this.meetDateStr = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(Math.min(23, Math.max(0, Math.floor(Number(hour)))))}:00`;
      this.saveMeeting(this.currentGroup().id);
    },
    'groups.edit': () => { const grp = this.currentGroup(); if (!this.showEditGroupForm()) this.toggleEditGroupForm(grp); },
    'groups.rename': name => {
      const grp = this.currentGroup();
      this.editGroupName = String(name);
      this.editGroupDesc = grp.description || '';
      this.saveGroupEdit(grp);
    },
    'groups.delete': name => this.openDeleteGroupModal(name ? this.groupByName(name) : this.currentGroup()),
  }));
}
