export interface PaymentRecord {
  txn: string;
  channel: string;
  amount: number;
  status: 'PENDING' | 'PAID';
  createdAt: string;
  receiptNo?: string | null;
  paidAt?: string | null;
}

/**
 * A DEMO payment of a booking's fees: nothing is charged and no money moves. It walks through the steps a real
 * LGU e-payment would (choose a channel, scan or open the checkout, pay, get an acknowledgement receipt) so the
 * flow can be shown in a pitch. In production this would be the LGU treasurer's payment gateway.
 */
export class Payment {
  private constructor(
    readonly transactionId: string,
    readonly channel: string,
    readonly amount: number,
    readonly createdAt: string,
    private paid: { receiptNo: string | null; paidAt: string | null } | null = null,
  ) {}

  static start(transactionId: string, channel: string, amount: number, createdAt: string): Payment {
    return new Payment(transactionId, channel, amount, createdAt);
  }

  markPaid(receiptNo: string, paidAt: string): void {
    this.paid ??= { receiptNo, paidAt };
  }

  get isPaid(): boolean { return this.paid !== null; }
  get status(): 'PENDING' | 'PAID' { return this.paid ? 'PAID' : 'PENDING'; }
  get receiptNo(): string | null { return this.paid?.receiptNo ?? null; }
  get paidAt(): string | null { return this.paid?.paidAt ?? null; }

  /** Stored as one JSON object on the booking. */
  toRecord(): PaymentRecord {
    const record: PaymentRecord = {
      txn: this.transactionId, channel: this.channel, amount: this.amount, status: this.status, createdAt: this.createdAt,
    };
    if (this.receiptNo) record.receiptNo = this.receiptNo;
    if (this.paidAt) record.paidAt = this.paidAt;
    return record;
  }

  static fromRecord(r: PaymentRecord | null | undefined): Payment | null {
    if (!r?.txn) return null;
    return new Payment(r.txn, r.channel, Number(r.amount), r.createdAt,
      r.status === 'PAID' ? { receiptNo: r.receiptNo ?? null, paidAt: r.paidAt ?? null } : null);
  }
}
