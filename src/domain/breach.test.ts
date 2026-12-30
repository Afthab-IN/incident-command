import { describe, expect, it } from 'vitest';
import {
  allObligations,
  annualHhsDue,
  coveredEntityDiscovery,
  daysLeft,
  determine,
  holdEnd,
  obligations,
  statusOf,
  totalAffected,
} from './breach';
import type { BreachAssessment, FactorAnswer } from './types';

const low = (note = 'Recipient is a covered entity and signed a deletion attestation.'): FactorAnswer => ({
  rating: 'low',
  note,
});

function make(over: Partial<BreachAssessment> = {}): BreachAssessment {
  return {
    id: 'INC-1',
    incidentId: 'INC-1',
    stamps: {},
    phi: 'yes',
    secured: 'no',
    securedNote: '',
    exception: 'none',
    exceptionNote: '',
    fNature: { rating: null, note: '' },
    fRecipient: { rating: null, note: '' },
    fAcquired: { rating: null, note: '' },
    fMitigation: { rating: null, note: '' },
    origin: 'internal',
    discoveredOn: '2026-03-10',
    baName: '',
    baNotifiedOn: null,
    baAgent: false,
    residents: { NC: 120 },
    insufficientContact: 0,
    holdKind: 'none',
    holdStatedOn: null,
    holdUntil: null,
    sentIndividuals: null,
    sentHhs: null,
    sentMedia: {},
    signedBy: '',
    signedAt: null,
    ...over,
  };
}

const allLow = {
  fNature: low('Names and appointment dates only, no diagnosis or SSN.'),
  fRecipient: low(),
  fAcquired: low('Recipient confirmed the attachment was never opened.'),
  fMitigation: low('Signed attestation of deletion received the same day.'),
};

describe('determine: the 164.402 decision', () => {
  it('does not apply when no PHI is involved', () => {
    expect(determine(make({ phi: 'no' })).kind).toBe('not-phi');
    expect(determine(make({ phi: 'no' })).reportable).toBe(false);
  });

  it('stays open while PHI involvement is unknown', () => {
    const d = determine(make({ phi: 'unknown' }));
    expect(d.kind).toBe('open');
    expect(d.reportable).toBeNull();
  });

  it('presumes a breach when the four factors have not been assessed', () => {
    const d = determine(make());
    expect(d.kind).toBe('presumed-breach');
    expect(d.reportable).toBe(true);
    if (d.kind === 'presumed-breach') expect(d.missing).toHaveLength(4);
  });

  it('is a breach as soon as any factor is rated medium or high, even if others are blank', () => {
    const d = determine(make({ fRecipient: { rating: 'high', note: '' } }));
    expect(d.kind).toBe('breach');
    if (d.kind === 'breach') expect(d.reasons[0]).toMatch(/Who received or used it: rated high/);
    expect(determine(make({ ...allLow, fAcquired: { rating: 'medium', note: 'x' } })).kind).toBe('breach');
  });

  it('shows low probability of compromise only when all four factors are low and justified', () => {
    expect(determine(make(allLow)).kind).toBe('low-probability');
    expect(determine(make(allLow)).reportable).toBe(false);
  });

  it('does not accept a low rating without a written justification', () => {
    const d = determine(make({ ...allLow, fMitigation: { rating: 'low', note: 'ok' } }));
    expect(d.kind).toBe('presumed-breach');
    if (d.kind === 'presumed-breach')
      expect(d.missing).toEqual(['Justify "How far the risk was mitigated" in writing']);
  });

  it('applies the safe harbor for secured PHI only when the method is documented', () => {
    expect(determine(make({ secured: 'yes' })).kind).toBe('open');
    const d = determine(
      make({
        secured: 'yes',
        securedNote: 'BitLocker XTS-AES 256 verified in MDM; recovery key escrowed, not on the device.',
      }),
    );
    expect(d.kind).toBe('secured');
    expect(d.reportable).toBe(false);
  });

  it('secured PHI wins even if factors were rated high', () => {
    const d = determine(
      make({
        secured: 'yes',
        securedNote: 'FileVault enabled and verified at last check-in.',
        fRecipient: { rating: 'high', note: '' },
      }),
    );
    expect(d.kind).toBe('secured');
  });

  it('applies an exception only with a written reason', () => {
    expect(determine(make({ exception: 'authorized-person' })).kind).toBe('open');
    const d = determine(
      make({
        exception: 'authorized-person',
        exceptionNote: 'Sent to a Cedarline nurse at another clinic who deleted it.',
      }),
    );
    expect(d.kind).toBe('exception');
    if (d.kind === 'exception') expect(d.summary).toContain('164.402(1)(ii)');
  });
});

describe('breach clock: notice deadlines', () => {
  it('gives individuals 60 calendar days from discovery, counting weekends', () => {
    const o = obligations(make({ discoveredOn: '2026-03-10' }), '2026-03-11');
    expect(o.individuals?.due).toBe('2026-05-09'); // a Saturday: calendar days are not shifted
    expect(o.individuals?.cite).toBe('164.404(b)');
  });

  it('crosses month ends and leap days correctly', () => {
    expect(obligations(make({ discoveredOn: '2027-12-31' }), '2028-01-01').individuals?.due).toBe(
      '2028-02-29',
    );
    expect(obligations(make({ discoveredOn: '2028-01-01' }), '2028-01-01').individuals?.due).toBe(
      '2028-03-01',
    );
    expect(obligations(make({ discoveredOn: '2026-01-31' }), '2026-02-01').individuals?.due).toBe(
      '2026-04-01',
    );
  });

  it('routes fewer than 500 to the annual HHS log, due 60 days after the end of the calendar year', () => {
    const o = obligations(make({ discoveredOn: '2026-03-10', residents: { NC: 212 } }), '2026-03-11');
    expect(o.hhs?.route).toBe('annual');
    expect(o.hhs?.due).toBe('2027-03-01');
    expect(o.hhs?.cite).toBe('164.408(c)');
  });

  it('uses 29 February when the year after discovery is a leap year', () => {
    expect(annualHhsDue('2027-06-15')).toBe('2028-02-29');
    expect(annualHhsDue('2026-12-31')).toBe('2027-03-01');
    expect(annualHhsDue('2026-01-01')).toBe('2027-03-01');
  });

  it('a breach discovered on 31 December still belongs to that year', () => {
    const o = obligations(make({ discoveredOn: '2026-12-31', residents: { NC: 1 } }), '2026-12-31');
    expect(o.hhs?.due).toBe('2027-03-01');
    expect(o.hhs?.label).toContain('2026');
  });

  it('sends 500 or more individuals to HHS contemporaneously, not the annual log', () => {
    const o = obligations(make({ residents: { NC: 300, SC: 200 } }), '2026-03-11');
    expect(o.totalIndividuals).toBe(500);
    expect(o.hhs?.route).toBe('immediate');
    expect(o.hhs?.due).toBe(o.individuals?.due);
    const under = obligations(make({ residents: { NC: 300, SC: 199 } }), '2026-03-11');
    expect(under.hhs?.route).toBe('annual');
  });

  it('requires media notice only for more than 500 residents of one state', () => {
    const at500 = obligations(make({ residents: { NC: 500 } }), '2026-03-11');
    expect(at500.media).toHaveLength(0);
    expect(at500.hhs?.route).toBe('immediate');
    const o = obligations(make({ residents: { NC: 742, SC: 389, TN: 151, VA: 36 } }), '2026-03-11');
    expect(o.media.map((m) => m.key)).toEqual(['media:NC']);
    expect(o.media[0]?.due).toBe(o.individuals?.due);
  });

  it('does not add states together for the media threshold', () => {
    const o = obligations(make({ residents: { NC: 400, SC: 400, TN: 400 } }), '2026-03-11');
    expect(o.media).toHaveLength(0);
    expect(o.hhs?.route).toBe('immediate');
    expect(o.stateChecks.map((s) => s.state)).toEqual(['NC', 'SC', 'TN']);
  });

  it('flags every affected state for a state-law check, largest first', () => {
    const o = obligations(make({ residents: { VA: 3, NC: 40, TN: 0 } }), '2026-03-11');
    expect(o.stateChecks).toEqual([
      { state: 'NC', count: 40 },
      { state: 'VA', count: 3 },
    ]);
  });

  it('computes no notice deadlines when the outcome is not reportable', () => {
    const o = obligations(make({ ...allLow }), '2026-03-11');
    expect(o.individuals).toBeNull();
    expect(o.hhs).toBeNull();
    expect(o.media).toEqual([]);
  });

  it('runs the clock for a presumed breach', () => {
    const o = obligations(make(), '2026-03-11');
    expect(o.individuals?.due).toBe('2026-05-09');
  });

  it('waits for the affected count before choosing the HHS route', () => {
    const o = obligations(make({ residents: {} }), '2026-03-11');
    expect(o.hhs).toBeNull();
    expect(o.notes.join(' ')).toMatch(/number of affected individuals/);
  });

  it('marks notices met, late, open and overdue', () => {
    expect(statusOf('2026-05-09', '2026-05-09', '2026-06-01')).toBe('met');
    expect(statusOf('2026-05-09', '2026-05-10', '2026-06-01')).toBe('late');
    expect(statusOf('2026-05-09', null, '2026-05-09')).toBe('open');
    expect(statusOf('2026-05-09', null, '2026-05-10')).toBe('overdue');
    const o = obligations(make({ sentIndividuals: '2026-04-02' }), '2026-06-01');
    expect(o.individuals?.status).toBe('met');
  });

  it('counts days left to the end of the due date', () => {
    expect(daysLeft('2026-05-09', '2026-03-10')).toBe(60);
    expect(daysLeft('2026-05-09', '2026-05-09')).toBe(0);
    expect(daysLeft('2026-05-09', '2026-05-11')).toBe(-2);
  });

  it('lists obligations in due-date order', () => {
    const o = obligations(make({ residents: { NC: 20 } }), '2026-03-11');
    expect(allObligations(o).map((x) => x.key)).toEqual(['individuals', 'hhs']);
  });
});

describe('business associate breaches (164.410)', () => {
  const ba = {
    origin: 'business-associate' as const,
    baName: 'Northgate Billing Services',
    discoveredOn: '2026-08-03',
    baNotifiedOn: '2026-08-21',
  };

  it('gives the business associate 60 days from its own discovery to notify Cedarline', () => {
    const o = obligations(make(ba), '2026-08-22');
    expect(o.baNotice?.due).toBe('2026-10-02');
    expect(o.baNotice?.status).toBe('met');
    expect(o.baNotice?.cite).toBe('164.410(b)');
  });

  it('flags a business associate that notified late', () => {
    const o = obligations(make({ ...ba, baNotifiedOn: '2026-10-05' }), '2026-10-06');
    expect(o.baNotice?.status).toBe('late');
  });

  it("starts Cedarline's clock when the independent business associate told it", () => {
    expect(coveredEntityDiscovery(make(ba)).on).toBe('2026-08-21');
    expect(obligations(make(ba), '2026-08-22').individuals?.due).toBe('2026-10-20');
  });

  it("imputes the business associate's discovery date when it acts as Cedarline's agent", () => {
    expect(coveredEntityDiscovery(make({ ...ba, baAgent: true })).on).toBe('2026-08-03');
    expect(obligations(make({ ...ba, baAgent: true }), '2026-08-22').individuals?.due).toBe('2026-10-02');
  });

  it('has no Cedarline clock until the business associate has notified', () => {
    const o = obligations(make({ ...ba, baNotifiedOn: null }), '2026-08-22');
    expect(o.individuals).toBeNull();
    expect(o.baNotice?.status).toBe('open');
    expect(o.notes.join(' ')).toMatch(/discovery date/);
  });
});

describe('law enforcement delay (164.412)', () => {
  it('honours a written statement for the period it specifies', () => {
    const a = make({ holdKind: 'written', holdUntil: '2026-06-30' });
    expect(holdEnd(a)?.endsOn).toBe('2026-06-30');
    expect(obligations(a, '2026-03-11').individuals?.due).toBe('2026-06-30');
  });

  it('limits an oral statement to 30 days', () => {
    const a = make({ holdKind: 'oral', holdStatedOn: '2026-04-20' });
    expect(holdEnd(a)?.endsOn).toBe('2026-05-20');
    expect(obligations(a, '2026-03-11').individuals?.due).toBe('2026-05-20');
  });

  it('never shortens the normal deadline', () => {
    const a = make({ holdKind: 'oral', holdStatedOn: '2026-03-12' });
    expect(obligations(a, '2026-03-13').individuals?.due).toBe('2026-05-09');
  });

  it('warns not to send notices while the hold is running', () => {
    const a = make({ holdKind: 'written', holdUntil: '2026-06-30' });
    expect(obligations(a, '2026-04-01').notes.join(' ')).toMatch(/on hold/);
    expect(obligations(a, '2026-07-01').notes.join(' ')).not.toMatch(/on hold/);
  });
});

describe('substitute notice (164.404(d)(2))', () => {
  it('requires web posting or major media for 10 or more unreachable people', () => {
    expect(obligations(make({ insufficientContact: 10 }), '2026-03-11').substitute).toBe('web-or-media');
    expect(obligations(make({ insufficientContact: 9 }), '2026-03-11').substitute).toBe('alternative');
    expect(obligations(make({ insufficientContact: 0 }), '2026-03-11').substitute).toBe('none');
  });
});

describe('totalAffected', () => {
  it('ignores negative and non-numeric counts', () => {
    expect(totalAffected({ residents: { NC: 10, SC: -4, TN: Number.NaN } })).toBe(10);
  });
});
