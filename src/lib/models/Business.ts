import { InvalidInput } from '../errors';
import { BusinessSize } from './BusinessSize';
import type { Industry } from './Industry';

export const MAX_EMPLOYEES = 100_000;

/** The business a permit is for. Its size is worked out from the employee count. */
export class Business {
  private constructor(
    readonly name: string,
    readonly address: string,
    readonly industry: Industry,
    readonly employeeCount: number,
  ) {
    if (!industry) throw new InvalidInput('Please choose your type of business.');
    if (employeeCount < 1 || employeeCount > MAX_EMPLOYEES) {
      throw new InvalidInput(`Number of employees must be between 1 and ${MAX_EMPLOYEES}.`);
    }
  }

  static of(name: string | null | undefined, address: string | null | undefined,
            industry: Industry, employeeCount: number): Business {
    if (!name || name.trim().length < 2) throw new InvalidInput('Please enter your business name.');
    if (!address || address.trim().length < 5) {
      throw new InvalidInput('Please enter the business address, including the barangay.');
    }
    return new Business(name.trim(), address.trim(), industry, employeeCount);
  }

  /** A nameless business used only to price a quote before anyone books. */
  static forEstimate(industry: Industry, employeeCount: number): Business {
    return new Business('Estimate', '', industry, employeeCount);
  }

  get size(): BusinessSize { return BusinessSize.fromEmployees(this.employeeCount); }
}
