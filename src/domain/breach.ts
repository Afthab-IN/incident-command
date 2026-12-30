/**
 * HIPAA Breach Notification Rule, 45 CFR 164.400-414, as an engine.
 *
 * 164.402  Definition of breach, the three exceptions, the presumption of breach and the
 *          four-factor low-probability-of-compromise assessment. Only "unsecured" PHI counts.
 * 164.404  Notice to individuals: without unreasonable delay, no later than 60 calendar days after
 *          discovery. Substitute notice when contact details are missing.
 * 164.406  Notice to prominent media outlets: more than 500 residents of a State or jurisdiction.
 * 164.408  Notice to the Secretary (HHS): 500 or more individuals, contemporaneously with the notice
 *          to individuals; fewer than 500, logged and reported within 60 days after the end of the
 *          calendar year in which the breach was discovered.
 * 164.410  Business associate to covered entity: without unreasonable delay, no later than 60
 *          calendar days after the business associate discovers the breach.
 * 164.412  Law enforcement delay.
 * 164.414  Burden of proof on the covered entity.
 *
 * This is decision support for a privacy officer, not legal advice.
 */
import { addDays, daysBetween, endOfYear, maxDate, type DateString } from './time';
import type { BreachAssessment, BreachException, FactorAnswer } from './types';

export const NOTIFY_DAYS = 60;
export const ORAL_HOLD_MAX_DAYS = 30;
export const HHS_IMMEDIATE_THRESHOLD = 500; // 500 or more individuals
export const MEDIA_THRESHOLD = 500; // more than 500 residents of one State or jurisdiction
export const SUBSTITUTE_WEB_THRESHOLD = 10; // 10 or more with insufficient contact details
export const MIN_NOTE_LENGTH = 20;

export const FACTORS = [
  {
    key: 'fNature',
    cite: '164.402(2)(i)',
    title: 'Nature and extent of the PHI',
    question:
      'What PHI was involved: types of identifiers, how sensitive it is, and how likely it is that the patients can be re-identified?',
    prompts: [
      'Financial data (card or bank numbers) and SSNs raise the risk.',
      'Sensitive diagnoses (mental health, substance use, HIV, reproductive care) raise the risk.',
      'A name with an appointment time is lower risk than a name with a diagnosis.',
    ],
  },
  {
    key: 'fRecipient',
    cite: '164.402(2)(ii)',
    title: 'Who received or used it',
    question: 'Who was the unauthorized person who used the PHI or to whom it was disclosed?',
    prompts: [
      'Another HIPAA covered entity or business associate is obliged to protect it: lower risk.',
      'An unknown party, a criminal group or a public posting: high risk.',
    ],
  },
  {
    key: 'fAcquired',
    cite: '164.402(2)(iii)',
    title: 'Was it actually acquired or viewed',
    question: 'Was the PHI actually acquired or viewed, or was there only an opportunity to do so?',
    prompts: [
      'Forensics or audit logs showing the file was never opened lower the risk.',
      'Ransomware that encrypted the data means the attacker took control of it: HHS treats that as acquisition.',
    ],
  },
  {
    key: 'fMitigation',
    cite: '164.402(2)(iv)',
    title: 'How far the risk was mitigated',
    question: 'To what extent has the risk to the PHI been mitigated?',
    prompts: [
      'A signed attestation from the recipient that the data was deleted and not used or kept.',
      'Remote wipe confirmed, credentials revoked, the data recovered.',
    ],
  },
] as const;

export type FactorKey = (typeof FACTORS)[number]['key'];

export const EXCEPTIONS: Record<Exclude<BreachException, 'none'>, { cite: string; text: string }> = {
  'workforce-good-faith': {
    cite: '164.402(1)(i)',
    text: 'Unintentional acquisition, access or use by a workforce member or person acting under the authority of Cedarline or a business associate, in good faith and within the scope of authority, and not further used or disclosed.',
  },
  'authorized-person': {
    cite: '164.402(1)(ii)',
    text: 'Inadvertent disclosure by a person authorized to access PHI to another person authorized to access PHI at the same covered entity, business associate or organized health care arrangement, and not further used or disclosed.',
  },
  'unable-to-retain': {
    cite: '164.402(1)(iii)',
    text: 'Good faith belief that the unauthorized person would not reasonably have been able to retain the information.',
  },
};

export type Determination =
  | { kind: 'not-phi'; reportable: false; summary: string }
  | { kind: 'open'; reportable: null; summary: string; missing: string[] }
  | { kind: 'secured'; reportable: false; summary: string }
  | { kind: 'exception'; reportable: false; summary: string; exception: Exclude<BreachException, 'none'> }
  | { kind: 'low-probability'; reportable: false; summary: string }
  | { kind: 'presumed-breach'; reportable: true; summary: string; missing: string[] }
  | { kind: 'breach'; reportable: true; summary: string; reasons: string[] };

const noteOk = (s: string) => s.trim().length >= MIN_NOTE_LENGTH;

/**
 * 164.402: an impermissible use or disclosure of PHI is presumed to be a breach unless the covered
 * entity demonstrates a low probability that the PHI has been compromised, based on at least the
 * four factors. "Demonstrates" is read strictly here: every factor must be rated low AND carry a
 * written justification. Any factor rated medium or high makes it a breach.
 */
export function determine(a: BreachAssessment): Determination {
  if (a.phi === 'no') {
    return {
      kind: 'not-phi',
      reportable: false,
      summary: 'No PHI involved. The Breach Notification Rule does not apply.',
    };
  }
  if (a.phi === 'unknown') {
    return {
      kind: 'open',
      reportable: null,
      summary:
        'Not yet known whether PHI is involved. If it is, the 60-day clock runs from the discovery date.',
      missing: ['Confirm whether PHI is involved'],
    };
  }
  if (a.secured === 'yes') {
    if (!noteOk(a.securedNote)) {
      return {
        kind: 'open',
        reportable: null,
        summary: 'Marked as secured PHI, but how it was secured is not documented yet.',
        missing: ['Document the encryption or destruction method and that the key was not compromised'],
      };
    }
    return {
      kind: 'secured',
      reportable: false,
      summary:
        'The PHI was secured (encrypted or destroyed as HHS guidance specifies). Notification applies only to unsecured PHI, so none is required.',
    };
  }
  if (a.exception !== 'none') {
    if (!noteOk(a.exceptionNote)) {
      return {
        kind: 'open',
        reportable: null,
        summary: 'An exception is selected but not justified in writing yet.',
        missing: ['Explain why the exception applies'],
      };
    }
    return {
      kind: 'exception',
      reportable: false,
      exception: a.exception,
      summary: `Not a breach: exception ${EXCEPTIONS[a.exception].cite} applies.`,
    };
  }

  const answers = FACTORS.map((f) => ({ f, ans: a[f.key] as FactorAnswer }));
  const notLow = answers.filter(({ ans }) => ans.rating === 'medium' || ans.rating === 'high');
  if (notLow.length) {
    return {
      kind: 'breach',
      reportable: true,
      summary:
        'Breach of unsecured PHI. Low probability of compromise cannot be shown, so notification is required.',
      reasons: notLow.map(({ f, ans }) => `${f.title}: rated ${ans.rating} (${f.cite})`),
    };
  }
  const missing = answers
    .filter(({ ans }) => ans.rating !== 'low' || !noteOk(ans.note))
    .map(({ f, ans }) => (ans.rating === 'low' ? `Justify "${f.title}" in writing` : `Rate "${f.title}"`));
  if (missing.length) {
    return {
      kind: 'presumed-breach',
      reportable: true,
      summary:
        'Presumed breach. Until all four factors are assessed and documented, HIPAA presumes this is a breach and the clock is running.',
      missing,
    };
  }
  return {
    kind: 'low-probability',
    reportable: false,
    summary:
      'Low probability of compromise, demonstrated on all four factors. Not a breach. Keep this assessment for six years (164.530(j)).',
  };
}

export type NoticeStatus = 'met' | 'late' | 'open' | 'overdue';

export interface Obligation {
  key: string;
  label: string;
  cite: string;
  due: DateString;
  sentOn: DateString | null;
  status: NoticeStatus;
  detail: string;
}

export interface Obligations {
  /** The date Cedarline's own clock starts. */
  discoveredOn: DateString | null;
  discoveryBasis: string;
  totalIndividuals: number;
  individuals: Obligation | null;
  media: Obligation[];
  hhs: (Obligation & { route: 'immediate' | 'annual' }) | null;
  baNotice: Obligation | null;
  /** States with residents affected: state law may add shorter deadlines or attorney general notice. */
  stateChecks: { state: string; count: number }[];
  substitute: 'none' | 'alternative' | 'web-or-media';
  hold: { endsOn: DateString; basis: string } | null;
  notes: string[];
}

export function statusOf(due: DateString, sentOn: DateString | null, today: DateString): NoticeStatus {
  if (sentOn) return sentOn <= due ? 'met' : 'late';
  return today > due ? 'overdue' : 'open';
}

/** The date Cedarline (the covered entity) is treated as having discovered the breach. */
export function coveredEntityDiscovery(a: BreachAssessment): { on: DateString | null; basis: string } {
  if (a.origin === 'internal') {
    return {
      on: a.discoveredOn,
      basis:
        'First day the breach was known, or by exercising reasonable diligence would have been known, to any workforce member (164.404(a)(2)).',
    };
  }
  if (a.baAgent) {
    return {
      on: a.discoveredOn,
      basis:
        'The business associate acts as an agent of Cedarline, so its discovery date is imputed to Cedarline (HHS commentary to 164.404).',
    };
  }
  return {
    on: a.baNotifiedOn,
    basis:
      'The business associate is an independent contractor, so the clock starts when it notified Cedarline.',
  };
}

/** Law enforcement delay under 164.412. Returns the date notification may resume. */
export function holdEnd(a: BreachAssessment): { endsOn: DateString; basis: string } | null {
  if (a.holdKind === 'written' && a.holdUntil) {
    return {
      endsOn: a.holdUntil,
      basis: 'Written statement from law enforcement specifying the delay (164.412(a)).',
    };
  }
  if (a.holdKind === 'oral' && a.holdStatedOn) {
    return {
      endsOn: addDays(a.holdStatedOn, ORAL_HOLD_MAX_DAYS),
      basis:
        'Oral statement, documented: delay no longer than 30 days unless a written statement follows (164.412(b)).',
    };
  }
  return null;
}

export function totalAffected(a: Pick<BreachAssessment, 'residents'>): number {
  return Object.values(a.residents).reduce((s, n) => s + (Number.isFinite(n) && n > 0 ? n : 0), 0);
}

/** 60 days after the end of the calendar year of discovery: 1 March, or 29 February in a leap year. */
export function annualHhsDue(discoveredOn: DateString): DateString {
  return addDays(endOfYear(discoveredOn), NOTIFY_DAYS);
}

/**
 * Every notice owed for a breach, with its due date. Computed for confirmed and presumed breaches;
 * the BA notice is computed whenever the incident started at a business associate.
 */
export function obligations(a: BreachAssessment, today: DateString): Obligations {
  const d = determine(a);
  const { on, basis } = coveredEntityDiscovery(a);
  const total = totalAffected(a);
  const hold = holdEnd(a);
  const notes: string[] = [];

  let baNotice: Obligation | null = null;
  if (a.origin === 'business-associate' && a.discoveredOn) {
    const due = addDays(a.discoveredOn, NOTIFY_DAYS);
    baNotice = {
      key: 'ba',
      label: `${a.baName || 'Business associate'} to Cedarline`,
      cite: '164.410(b)',
      due,
      sentOn: a.baNotifiedOn,
      status: statusOf(due, a.baNotifiedOn, today),
      detail:
        'The business associate must notify the covered entity without unreasonable delay and no later than 60 calendar days after it discovers the breach, identifying each individual affected.',
    };
  }

  const out: Obligations = {
    discoveredOn: on,
    discoveryBasis: basis,
    totalIndividuals: total,
    individuals: null,
    media: [],
    hhs: null,
    baNotice,
    stateChecks: Object.entries(a.residents)
      .filter(([, n]) => n > 0)
      .map(([state, count]) => ({ state, count }))
      .sort((x, y) => y.count - x.count || x.state.localeCompare(y.state)),
    substitute:
      a.insufficientContact >= SUBSTITUTE_WEB_THRESHOLD
        ? 'web-or-media'
        : a.insufficientContact > 0
          ? 'alternative'
          : 'none',
    hold,
    notes,
  };

  if (!d.reportable || !on) {
    if (d.reportable && !on) notes.push('Enter the discovery date to start the clock.');
    return out;
  }

  const base = addDays(on, NOTIFY_DAYS);
  const due = hold ? maxDate(base, hold.endsOn) : base;
  if (hold && hold.endsOn > base) {
    notes.push(
      `Law enforcement delay runs to ${hold.endsOn}, past the normal 60-day date. Notify promptly once it ends.`,
    );
  }
  if (hold && today < hold.endsOn) {
    notes.push('Notification is on hold at the request of law enforcement. Do not send notices yet.');
  }

  out.individuals = {
    key: 'individuals',
    label: 'Affected individuals',
    cite: '164.404(b)',
    due,
    sentOn: a.sentIndividuals,
    status: statusOf(due, a.sentIndividuals, today),
    detail:
      'Written notice by first-class mail (or email if the person agreed to it) without unreasonable delay, and no later than 60 calendar days after discovery. The date is an outer limit, not a target.',
  };

  out.media = out.stateChecks
    .filter((s) => s.count > MEDIA_THRESHOLD)
    .map((s) => {
      const sent = a.sentMedia[s.state] ?? null;
      return {
        key: `media:${s.state}`,
        label: `Media serving ${s.state}`,
        cite: '164.406',
        due,
        sentOn: sent,
        status: statusOf(due, sent, today),
        detail: `${s.count.toLocaleString('en-US')} residents of ${s.state}, more than 500: notify prominent media outlets serving the state, on the same timeline as individuals.`,
      };
    });

  if (total >= HHS_IMMEDIATE_THRESHOLD) {
    out.hhs = {
      key: 'hhs',
      label: 'HHS Secretary (breach portal)',
      cite: '164.408(b)',
      route: 'immediate',
      due,
      sentOn: a.sentHhs,
      status: statusOf(due, a.sentHhs, today),
      detail: `${total.toLocaleString('en-US')} individuals, 500 or more: notify HHS contemporaneously with the notice to individuals.`,
    };
  } else if (total > 0) {
    const annual = annualHhsDue(on);
    out.hhs = {
      key: 'hhs',
      label: `HHS annual log (${on.slice(0, 4)} breaches)`,
      cite: '164.408(c)',
      route: 'annual',
      due: annual,
      sentOn: a.sentHhs,
      status: statusOf(annual, a.sentHhs, today),
      detail: `${total} ${total === 1 ? 'individual' : 'individuals'}, fewer than 500: log it and report to HHS no later than 60 days after the end of ${on.slice(0, 4)}.`,
    };
  } else {
    notes.push('Enter the number of affected individuals by state to work out the HHS and media notices.');
  }

  if (out.substitute === 'web-or-media') {
    notes.push(
      `${a.insufficientContact} people have out-of-date contact details: substitute notice by a conspicuous website posting for 90 days or major print or broadcast media, plus a toll-free number active for at least 90 days (164.404(d)(2)(ii)).`,
    );
  } else if (out.substitute === 'alternative') {
    notes.push(
      `${a.insufficientContact} ${a.insufficientContact === 1 ? 'person has' : 'people have'} out-of-date contact details: use an alternative form of written notice, telephone or other means (164.404(d)(2)(i)).`,
    );
  }
  return out;
}

/** Every obligation in date order, for countdown lists. */
export function allObligations(o: Obligations): Obligation[] {
  const list = [o.baNotice, o.individuals, ...o.media, o.hhs].filter((x): x is Obligation => x !== null);
  return list.sort((x, y) => x.due.localeCompare(y.due) || x.key.localeCompare(y.key));
}

/** Days left until the end of the due date; 0 on the day itself, negative once past. */
export function daysLeft(due: DateString, today: DateString): number {
  return daysBetween(today, due);
}

/** Required content of the individual notice, 164.404(c)(1). */
export const NOTICE_ELEMENTS = [
  'A brief description of what happened, including the date of the breach and the date of discovery, if known',
  'The types of unsecured PHI involved (for example name, date of birth, diagnosis, account number)',
  'Steps individuals should take to protect themselves from potential harm',
  'What Cedarline is doing to investigate, mitigate harm and protect against further breaches',
  'Contact procedures: a toll-free number, an email address, a website or a postal address',
] as const;

export const NOT_LEGAL_ADVICE =
  'Decision support for the privacy officer, not legal advice. Confirm every determination and deadline with counsel, and check state breach laws, which can be stricter than HIPAA.';
