import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { CrmStateService } from '../services/crm-state.service';
import { allCommands } from './commands';
import { VoiceCommand, VoiceContext, VoiceGrammar } from './voice-parser';

type Handler = (...args: unknown[]) => void | Promise<void>;

/** The command list, the actions pages provide to it, and the context commands run in. */
@Injectable({ providedIn: 'root' })
export class VoiceRegistry {
  private router = inject(Router);
  private state = inject(CrmStateService);

  private readonly commands = signal<VoiceCommand[]>(allCommands());
  private readonly handlers = new Map<string, Handler>();
  /** Actions that are always there (the shell's), as opposed to those of the page on screen. */
  private readonly ambient = new Set<string>();

  /** Commands the signed-in user's authorities allow. */
  readonly available = computed(() => this.commands().filter(c => {
    if (!c.authority) return true;
    return (Array.isArray(c.authority) ? c.authority : [c.authority]).some(a => this.state.hasAuthority(a));
  }));
  readonly grammar = computed(() => new VoiceGrammar(this.available()));

  /** A page or the shell offers an action for as long as it is on screen. Returns the function that withdraws it. */
  provide(actions: Record<string, Handler>, ambient = false): () => void {
    for (const [id, fn] of Object.entries(actions)) { this.handlers.set(id, fn); if (ambient) this.ambient.add(id); }
    return () => { for (const [id, fn] of Object.entries(actions)) if (this.handlers.get(id) === fn) this.handlers.delete(id); };
  }

  /** Whether a command belongs to the page on screen: what was said is more likely about it. */
  onScreen(command: VoiceCommand): boolean {
    const family = command.id.split('.')[0];
    for (const id of this.handlers.keys()) if (!this.ambient.has(id) && id.split('.')[0] === family) return true;
    return false;
  }

  /** Runs a provided action; a page that was just navigated to gets a moment to appear. */
  async call(id: string, ...args: unknown[]): Promise<void> {
    for (let waited = 0; !this.handlers.has(id) && waited < 4000; waited += 50) await new Promise(r => setTimeout(r, 50));
    const fn = this.handlers.get(id);
    if (!fn) throw new Error(`voice: no action "${id}" on this screen`);
    await fn(...args);
  }

  context(): VoiceContext {
    return {
      go: async (route, query) => { await this.router.navigate([route], { queryParams: Object.fromEntries(Object.entries(query ?? {}).filter(([, v]) => v !== null)) }); },
      call: (id, ...args) => this.call(id, ...args),
      session: new Map<string, unknown>(),
    };
  }
}
