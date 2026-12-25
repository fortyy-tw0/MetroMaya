import { app } from './app';
import { daysBetween } from './dates';
import type { Appointment } from './models/Appointment';
import { cents } from './models/FeeBreakdown';
import type { OfficePolicy } from './models/OfficePolicy';
import type { Payment } from './models/Payment';
import type { Quote } from './models/PermitService';
import { MAX_MONTHS_AHEAD, type BookingResult } from './services/AppointmentService';
import type { VerifiedPerson } from './services/verification';

// What the API sends for each kind of object.

/** The booking window: up to 3 months ahead, minus weekends and the regular holidays listed here. */
export function windowJson() {
  const { appointments } = app();
  const today = appointments.today(), last = appointments.lastBookableDate();
  return {
    maxDate: last,
    maxDaysAhead: daysBetween(today, last),
    maxMonthsAhead: MAX_MONTHS_AHEAD,
    holidays: appointments.upcomingHolidays(),
  };
}

export function quoteJson({ size, fee, inspections, requirements, estimatedMinutes }: Quote) {
  return {
    size: { id: size.id, label: size.label, range: size.range },
    fee: { lines: fee.lines, total: fee.total },
    inspections: inspections.map((type) => ({
      label: type.label,
      fee: cents(type.fee * size.inspectionFactor),
      minutes: Math.round(type.minutes * size.inspectionFactor),
    })),
    requirements,
    estimatedMinutes,
  };
}

function paymentJson(p: Payment) {
  return {
    txn: p.transactionId, channel: p.channel, amount: p.amount, status: p.status,
    receiptNo: p.receiptNo, paidAt: p.paidAt, demo: true,
  };
}

export function appointmentData(a: Appointment) {
  return {
    referenceNo: a.referenceNo,
    status: a.status,
    date: a.date,
    time: a.time,
    serviceId: a.service.id,
    serviceName: a.service.name,
    officeId: a.office.id,
    officeName: a.office.name,
    officeAddress: a.office.address,
    businessName: a.business.name,
    businessAddress: a.business.address,
    industryName: a.business.industry.name,
    employees: a.business.employeeCount,
    ownerName: a.applicant.fullName,
    email: a.applicant.email,
    verified: a.applicant.isVerified,
    quote: quoteJson(a.quote),
    amountDue: app().appointments.amountDue(a),
    payment: a.payment && paymentJson(a.payment),
    counterPayment: a.counterPayment?.toRecord() ?? null,
    acceptedAt: a.acceptedAt,
    queueNumber: a.queueNumber,
    walkIn: a.walkIn,
    demoRecord: a.demoRecord,
    noShowAt: a.noShowAt,
    checkInCode: a.checkInCode,
  };
}

export const appointmentJson = (a: Appointment) => ({ appointment: appointmentData(a) });

/** Includes the private access code, which is only ever sent when it was just issued. */
export const bookingResultJson = (result: BookingResult) =>
  ({ ...appointmentJson(result.appointment), managementToken: result.managementToken });

/** What the demo checkout page shows: just enough to pay, no personal details beyond the business name. */
export function checkoutJson(a: Appointment) {
  return {
    payment: {
      ...paymentJson(a.payment!),
      referenceNo: a.referenceNo,
      description: a.service.name + ' · ' + a.business.name,
      payTo: a.office.name,
      bookingActive: a.isActive,
    },
  };
}

export function policyJson(policy: OfficePolicy) {
  return {
    policy: {
      officeId: policy.officeId,
      times: policy.slotTimes,
      capacity: policy.capacityPerSlot,
      closures: [...policy.closures].map(([date, closed]) => ({ date, ...closed })).sort((a, b) => (a.date < b.date ? -1 : 1)),
      checklists: Object.fromEntries(policy.checklists),
    },
  };
}

/** A pass for the booking form, plus what to fill it in with. The address is not part of the pass and isn't stored. */
export function verifiedJson({ fullName, email, mobile, method, address, ...person }: VerifiedPerson) {
  return {
    pass: app().passes!.issue({ fullName, email, mobile, method, address, ...person }),
    fullName, email, mobile, method,
    ...(address && { address }),
  };
}
