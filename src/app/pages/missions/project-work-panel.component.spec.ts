import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ApiService } from '../../services/api.service';
import { CrmStateService, Task } from '../../services/crm-state.service';
import { TranslationLoader } from '../../core/i18n/translation-loader';
import { TranslationService } from '../../services/translation.service';
import { ProjectWorkPanelComponent } from './project-work-panel.component';

const EN: Record<string, string> = { 'nx.prj.assign': 'Assign', 'nx.prj.st.done': 'Done' };

function setup(tasks: Partial<Task>[]) {
  const api = {
    getProjectTasks: vi.fn(() => of(tasks as Task[])),
    getProjectTickets: vi.fn(() => of([{ id: 'k1', title: 'Bug formulaire', status: 'OPEN' }])),
    createTask: vi.fn((t: Partial<Task>) => of({ id: 'new', createdAt: '', ...t } as Task)),
    updateTask: vi.fn((_id: string, t: Partial<Task>) => of(t as Task)),
  };
  const state = {
    users: signal([{ id: 'u2', displayName: 'Salma' }]),
    currentUserId: signal('u1'),
    hasAuthority: () => true,
  };
  TestBed.configureTestingModule({
    imports: [ProjectWorkPanelComponent],
    providers: [
      provideRouter([]),
      { provide: ApiService, useValue: api },
      { provide: CrmStateService, useValue: state },
      { provide: TranslationLoader, useValue: { load: () => of(EN) } },
    ],
  });
  TestBed.inject(TranslationService).setLanguage('en').subscribe();
  const fixture = TestBed.createComponent(ProjectWorkPanelComponent);
  fixture.componentRef.setInput('missionId', 'prj-1');
  fixture.detectChanges();
  return { fixture, api, el: fixture.nativeElement as HTMLElement, component: fixture.componentInstance };
}

describe('ProjectWorkPanelComponent', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it("lists the project's tasks, open ones first, and its tickets", () => {
    const { api, el } = setup([
      { id: 't1', title: 'Livrer', status: 'Completed' },
      { id: 't2', title: 'Maquettes', status: 'Pending', assignedToUserId: 'u2', dueDate: '2026-12-20' },
    ]);
    expect(api.getProjectTasks).toHaveBeenCalledWith('prj-1');
    const titles = Array.from(el.querySelectorAll('[data-testid="project-tasks"] .tile .font-medium')).map(x => x.textContent?.trim());
    expect(titles).toEqual(['Maquettes', 'Livrer']);
    expect(el.textContent).toContain('Salma');
    expect(el.querySelector('[data-testid="project-tickets"]')?.textContent).toContain('Bug formulaire');
  });

  it('adds a task to the project, assigned to the person picked', () => {
    const { api, component, fixture } = setup([]);
    component.newTitle = 'Mise en ligne';
    component.newAssignee = 'u2';
    component.newDue = '2026-12-31';
    component.addTask();
    fixture.detectChanges();
    expect(api.createTask).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Mise en ligne', missionId: 'prj-1', assignedToUserId: 'u2', assignedByUserId: 'u1', dueDate: '2026-12-31', status: 'Pending',
    }));
    expect(component.tasks().map(t => t.title)).toEqual(['Mise en ligne']);
    expect(component.newTitle).toBe('');
  });
});
