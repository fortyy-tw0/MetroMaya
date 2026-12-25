import { InvalidInput } from '../errors';

export const ROLES = ['STAFF', 'DISTRICT_HEAD', 'ADMIN', 'TREASURER'] as const;
export type Role = (typeof ROLES)[number];

export const USERNAME = /^[a-z0-9][a-z0-9._-]{2,39}$/;

export function parseRole(value: string | null | undefined): Role {
  const role = ROLES.find((r) => r === value);
  if (!role) throw new InvalidInput('Choose a role.');
  return role;
}

/** A staff identity. District heads and staff are restricted to one office; admins have no office. */
export class StaffAccount {
  constructor(
    readonly username: string,
    readonly passwordHash: string,
    readonly role: Role,
    readonly officeId: string | null,
    readonly active: boolean,
  ) {
    if (!USERNAME.test(username)) {
      throw new InvalidInput('Username must be 3–40 lowercase letters, numbers, dots, dashes or underscores.');
    }
    if (role !== 'ADMIN' && !officeId) throw new InvalidInput('Staff and district heads need an office.');
    if (role === 'ADMIN' && officeId) throw new InvalidInput('Administrators are not assigned to one office.');
  }

  /** What the staff page may see: never the password hash. */
  toPublic() {
    return { username: this.username, role: this.role, officeId: this.officeId, active: this.active };
  }
}
