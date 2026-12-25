/** One line of a fee breakdown, such as "Fire safety inspection: 500.00". */
export interface FeeLine {
  label: string;
  amount: number;
}

export const cents = (n: number) => Math.round(n * 100) / 100;

/** An itemised fee. Amounts are kept to two decimal places. */
export class FeeBreakdown {
  private readonly items: FeeLine[] = [];

  add(label: string, amount: number): this {
    const rounded = cents(amount);
    if (rounded > 0) this.items.push({ label, amount: rounded });
    return this;
  }

  addAll(more: FeeLine[]): this {
    more.forEach((line) => this.add(line.label, line.amount));
    return this;
  }

  get lines(): FeeLine[] { return this.items.map((line) => ({ ...line })); }
  get total(): number { return cents(this.items.reduce((sum, line) => sum + line.amount, 0)); }
}
