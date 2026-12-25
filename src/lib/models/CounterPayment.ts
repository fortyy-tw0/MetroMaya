import { InvalidInput } from '../errors';

export interface CounterPaymentRecord {
  amount: number;
  officialReceiptNo: string;
  recordedAt: string;
  recordedBy: string;
}

/** A city hall payment verified against an official treasurer receipt, separate from demo online checkout. */
export class CounterPayment {
  readonly officialReceiptNo: string;

  constructor(readonly amount: number, officialReceiptNo: string | null | undefined,
              readonly recordedAt: string, readonly recordedBy: string) {
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) throw new InvalidInput('Enter a valid paid amount.');
    if (!officialReceiptNo || !/^[A-Za-z0-9][A-Za-z0-9 ._/-]{3,59}$/.test(officialReceiptNo)) {
      throw new InvalidInput('Enter a valid official receipt number (4–60 characters).');
    }
    if (!recordedAt || !recordedBy) throw new InvalidInput('A treasurer and time are required to verify payment.');
    this.officialReceiptNo = officialReceiptNo.trim();
  }

  toRecord() {
    return {
      amount: this.amount, officialReceiptNo: this.officialReceiptNo,
      recordedAt: this.recordedAt, recordedBy: this.recordedBy, source: 'CITY_HALL', verified: true,
    };
  }

  static fromRecord(r: CounterPaymentRecord | null | undefined): CounterPayment | null {
    return r ? new CounterPayment(Number(r.amount), r.officialReceiptNo, r.recordedAt, r.recordedBy) : null;
  }
}
