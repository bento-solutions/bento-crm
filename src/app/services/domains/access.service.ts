import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { BaseApiService } from '../../core/services/base-api.service';

/**
 * Settings → Access management (HR plan step 4a, bento-api V66). A user's rights come from a job role ("Financial
 * Analyst") and its access roles ("Accounts payable", "Bank"…), plus or minus the access roles an admin changed for
 * that user. A user without a job role keeps the rights of their Bento role.
 */

export type AccessArea = 'GENERAL' | 'SALES' | 'FINANCE' | 'PEOPLE' | 'ADMIN';
export const ACCESS_AREAS: AccessArea[] = ['GENERAL', 'SALES', 'FINANCE', 'PEOPLE', 'ADMIN'];

export interface AccessRole { code: string; area: AccessArea; permissions: string[] }

export interface JobRole {
  id: string;
  code: string;
  /** Null on a built-in job role: the screen shows its translated name. */
  name: string | null;
  description: string | null;
  accessRoles: string[];
  builtIn: boolean;
  archived: boolean;
  /** The Administrator job role: always every access role. */
  locked: boolean;
  /** A built-in job role whose access roles differ from Bento's defaults. */
  changed: boolean;
  defaults: string[];
  users: number;
}

export interface UserAccess {
  id: string;
  displayName: string;
  email: string;
  /** The Bento role (ADMIN, MANAGER…), whose rights apply while the user has no job role. */
  role: string;
  active: boolean;
  jobRoleId: string | null;
  jobRoleCode: string | null;
  added: string[];
  removed: string[];
  accessRoles: string[];
  permissions: string[];
  self: boolean;
  /** False for yourself and for anyone holding rights you don't have. */
  editable: boolean;
}

export interface AccessOverview { users: UserAccess[]; jobRoles: JobRole[]; accessRoles: AccessRole[]; myPermissions: string[] }

export type AuditAction = 'USER_ACCESS' | 'JOB_ROLE_CREATED' | 'JOB_ROLE_CHANGED' | 'JOB_ROLE_ARCHIVED' | 'JOB_ROLE_RESET';

export interface AccessAuditEntry {
  id: string;
  action: AuditAction;
  actorId: string | null;
  actorName: string | null;
  userId: string | null;
  userName: string | null;
  jobRoleId: string | null;
  jobRoleCode: string | null;
  jobRoleName: string | null;
  before: string | null;
  after: string | null;
  at: string;
}

@Injectable({ providedIn: 'root' })
export class AccessApi extends BaseApiService {
  overview(): Observable<AccessOverview> { return this.get('/access'); }
  assign(userId: string, body: { jobRoleId: string; added: string[]; removed: string[] }): Observable<UserAccess> {
    return this.put(`/access/users/${userId}`, body);
  }
  clear(userId: string): Observable<UserAccess> { return this.delete(`/access/users/${userId}`); }
  createJobRole(body: { name: string; description: string | null; accessRoles: string[] }): Observable<JobRole> {
    return this.post('/access/job-roles', body);
  }
  updateJobRole(id: string, body: { name: string | null; description: string | null; accessRoles: string[] }): Observable<JobRole> {
    return this.put(`/access/job-roles/${id}`, body);
  }
  resetJobRole(id: string): Observable<JobRole> { return this.post(`/access/job-roles/${id}/reset`, {}); }
  archiveJobRole(id: string): Observable<void> { return this.delete(`/access/job-roles/${id}`); }
  audit(limit = 200): Observable<AccessAuditEntry[]> { return this.get(`/access/audit?limit=${limit}`); }
}
