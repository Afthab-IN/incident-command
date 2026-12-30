/**
 * The demo dataset. Every timestamp is relative to the moment the demo was first opened, so the live
 * incidents are always live and the breach clocks always have real time left on them. The content
 * itself is fixed, so tests and screenshots are stable.
 */
import { siteNames, TYPES } from '../domain/catalog';
import { annualHhsDue, coveredEntityDiscovery } from '../domain/breach';
import { classify, EMPTY_MATRIX, SEVERITY_LEVELS } from '../domain/severity';
import { RUNBOOKS, checkId } from '../domain/runbooks';
import { encodeStamp, stampAll } from '../domain/sync';
import { addDays, localDate } from '../domain/time';
import type {
  ActionItem,
  ActionCategory,
  Audience,
  BreachAssessment,
  EventKind,
  FactorAnswer,
  Incident,
  IncidentType,
  Postmortem,
  Priority,
  Role,
  RunbookCheck,
  Severity,
  SeverityInput,
  Status,
  TimelineEvent,
} from '../domain/types';
import { DEFAULT_ROLES } from './people';

export interface SeedData {
  incidents: Incident[];
  events: TimelineEvent[];
  actions: ActionItem[];
  postmortems: Postmortem[];
  checks: RunbookCheck[];
  assessments: BreachAssessment[];
}

type LogLine = [offsetMin: number, kind: EventKind, text: string, role: Role];
type ActionSpec = [
  title: string,
  owner: string,
  dueDays: number,
  priority: Priority,
  category: ActionCategory,
  status: ActionItem['status'],
  closedDays?: number,
  note?: string,
];

interface Spec {
  key: string;
  /** Detection time: minutes before the seed moment for live incidents, or days ago at a local time. */
  minutesAgo?: number;
  daysAgo?: number;
  at?: [number, number];
  type: IncidentType;
  title: string;
  sites: string[];
  matrix: Partial<SeverityInput>;
  severity?: Severity;
  /** Why the commander overrode the matrix, when `severity` differs from it. */
  overrideReason?: string;
  summary: string;
  workaround: string;
  detected: string;
  tta: number;
  ttm?: number;
  ttr?: number;
  status?: Status;
  roles?: Partial<Record<Role, string>>;
  log: LogLine[];
  pm?: Partial<Postmortem> & { state: Postmortem['state'] };
  actions?: ActionSpec[];
  breach?: Partial<BreachAssessment>;
  /** Steps to leave open (live incidents) or mark not applicable. */
  openSteps?: 'all' | string[];
  doneSteps?: string[];
  skipSteps?: string[];
}

const f = (rating: FactorAnswer['rating'], note: string): FactorAnswer => ({ rating, note });
const blank: FactorAnswer = { rating: null, note: '' };

/** The specification of the demo: three live incidents and twenty from the past year. */
function specs(): Spec[] {
  return [
    // ---------------------------------------------------------------- live
    {
      key: 'live-ransomware',
      minutesAgo: 52,
      type: 'ransomware',
      title: 'Ransomware on the Roanoke file server',
      sites: ['ROA'],
      matrix: {
        care: 'stopped-one',
        phi: 'possible',
        spread: 'site',
        activeThreat: true,
        coreSystemDown: false,
      },
      summary:
        'ROA-FS01 is encrypting files in the scanned documents share. Roanoke cannot pull referrals or scanned intake forms.',
      workaround:
        'Roanoke is on EHR downtime procedures: paper intake, no scanned referrals until further notice.',
      detected: 'EDR alert: mass file renames with a .lockd extension on ROA-FS01 (Roanoke file server)',
      tta: 8,
      status: 'identified',
      log: [
        [3, 'event', 'Roanoke front desk calls: files in the Scans folder will not open', 'scribe'],
        [
          10,
          'decision',
          'Isolate the Roanoke site from the WAN at the core switch. Do not power off ROA-FS01.',
          'ic',
        ],
        [12, 'action', 'Rafael isolating ROA-FS01 and ROA-FS02 in the EDR console', 'ops'],
        [14, 'event', 'Ransom note README_LOCKD.txt found in \\\\ROA-FS01\\Scans', 'ops'],
        [
          17,
          'update',
          'Roanoke staff: switch to downtime procedures now. Do not open files on the S: drive. Next update by the half hour.',
          'comms',
        ],
        [
          21,
          'decision',
          'Disable svc-scan and the two admin accounts used on ROA-FS01 in the last 24 hours',
          'ic',
        ],
        [24, 'event', 'EDR shows no encryption activity outside Roanoke', 'ops'],
        [28, 'action', 'Calling the cyber insurance carrier hotline; claim number pending', 'ic'],
        [32, 'status', 'Status Investigating to Identified', 'ic'],
        [
          34,
          'note',
          'EDR vendor intel matches the encryptor to a known ransomware family; no public decryptor',
          'ops',
        ],
        [
          38,
          'update',
          'SEV1 update for leadership: Roanoke isolated, spread contained to one server, backups being verified. Possible PHI in scanned intake forms; privacy officer engaged.',
          'comms',
        ],
        [
          43,
          'event',
          'Last good snapshot of ROA-FS01 from 02:00 is intact on the offline backup copy',
          'ops',
        ],
        [48, 'note', 'Roanoke seeing patients on paper, about 20 minute delays at check-in', 'scribe'],
      ],
      doneSteps: ['rw-isolate', 'rw-accounts', 'rw-shares', 'rw-downtime'],
      breach: {
        phi: 'yes',
        secured: 'no',
      },
    },
    {
      key: 'live-laptop',
      minutesAgo: 20 * 60 + 15,
      type: 'lost-device',
      title: 'Laptop stolen from a car in Charlotte',
      sites: ['CLT'],
      matrix: { phi: 'possible', records: 40, spread: 'single' },
      summary: "A nurse manager's laptop was taken from a parked car after an evening home visit.",
      workaround: 'Loaner laptop issued from the Charlotte spare pool.',
      detected: 'Charlotte nurse manager reports the laptop stolen from her car (police called)',
      tta: 25,
      ttm: 55,
      status: 'mitigated',
      roles: { ic: 'P01', comms: 'P04', ops: 'P03', scribe: 'P02' },
      log: [
        [30, 'action', 'Remote lock sent from MDM; device last checked in 3 hours before the theft', 'ops'],
        [
          38,
          'event',
          'MDM shows FileVault on, compliant, recovery key escrowed in MDM, not on the device',
          'ops',
        ],
        [45, 'decision', 'Wipe automatically if the laptop is not recovered within 24 hours', 'ic'],
        [55, 'status', 'Status Investigating to Mitigated', 'ic'],
        [70, 'note', 'Police report filed by the user; number recorded in the case notes', 'scribe'],
      ],
      doneSteps: ['ld-lock', 'ld-encryption', 'ld-session', 'ld-data', 'ld-police'],
      breach: {
        phi: 'yes',
        secured: 'yes',
        securedNote:
          'FileVault (XTS-AES-128) verified enabled in MDM at the last check-in 3 hours before the theft. Recovery key escrowed in MDM only; the user did not have it written down.',
      },
    },
    {
      key: 'phish-breach',
      daysAgo: 9,
      at: [10, 20],
      type: 'phishing',
      title: 'Revenue-cycle mailbox compromised after a phishing email',
      sites: ['RCM'],
      matrix: { phi: 'confirmed', records: 1318, spread: 'single' },
      summary:
        'An attacker signed in to a billing mailbox for 3 days and synced 214 messages, including remittance files with patient details.',
      workaround: 'Account secured; billing team working from the shared queue.',
      detected:
        'Northgate Billing Services reports a payment-change request from our billing mailbox that looks fraudulent',
      tta: 18,
      ttm: 95,
      ttr: 6 * 60,
      roles: { ic: 'P01', comms: 'P04', ops: 'P02', scribe: 'P03' },
      log: [
        [22, 'action', 'Password reset, sessions revoked, MFA re-registered for the mailbox owner', 'ops'],
        [35, 'event', 'Inbox rule found forwarding messages with "remit" to an outside address', 'ops'],
        [41, 'decision', 'Treat as a possible PHI breach; privacy officer leads the assessment', 'ic'],
        [60, 'event', 'Sign-in logs: attacker IMAP access from 3 foreign IPs over 3 days', 'ops'],
        [95, 'status', 'Status Investigating to Mitigated', 'ic'],
        [
          180,
          'event',
          'Mailbox audit: 214 messages synced, 38 with remittance files covering 1,318 patients',
          'scribe',
        ],
        [240, 'decision', 'Notify all 1,318 patients; HHS and North Carolina media notice required', 'ic'],
        [360, 'status', 'Status Mitigated to Resolved', 'ic'],
      ],
      pm: {
        state: 'draft',
        wentWell:
          'The billing partner spotted the fraudulent payment-change request and called within the hour. Containment took 22 minutes.',
        wentPoorly: '',
        factors: [
          {
            category: 'technology',
            text: 'Legacy IMAP access was still enabled for the billing mailbox, which bypassed the conditional access policy.',
          },
        ],
        problem: 'An attacker read a billing mailbox for 3 days before anyone noticed',
        whys: [
          'The attacker used IMAP, which our sign-in alerts did not cover.',
          'IMAP stayed enabled because an old scanner workflow used it.',
          '',
          '',
          '',
        ],
      },
      actions: [
        [
          'Disable IMAP and POP tenant-wide; move the scanner to SMTP relay',
          'P02',
          14,
          'P1',
          'prevent',
          'in-progress',
        ],
        ['Alert on new inbox forwarding rules to outside domains', 'P02', 21, 'P1', 'detect', 'open'],
      ],
      breach: {
        phi: 'yes',
        secured: 'no',
        fNature: f(
          'high',
          'Names, dates of birth, insurance member IDs and procedure codes in remittance files. Enough to commit medical identity fraud.',
        ),
        fRecipient: f(
          'high',
          'Unknown attacker using foreign IP addresses; the same actor attempted payment fraud.',
        ),
        fAcquired: f('high', 'IMAP sync logs show the 38 messages with attachments were downloaded.'),
        fMitigation: f(
          'medium',
          'Access cut off and forwarding removed, but the data cannot be recovered from the attacker.',
        ),
        residents: { NC: 742, SC: 389, TN: 151, VA: 36 },
        insufficientContact: 14,
        signedBy: 'P01',
      },
    },
    // ---------------------------------------------------------------- recent past
    {
      key: 'gvl-circuit',
      daysAgo: 3,
      at: [7, 48],
      type: 'ehr-outage',
      title: 'Greenville internet circuit down, EHR unreachable',
      sites: ['GVL'],
      matrix: { care: 'stopped-one', coreSystemDown: true, spread: 'site' },
      summary:
        'Fiber cut on the carrier side took Greenville offline before opening. ChartWell EHR and phones were unreachable.',
      workaround: 'Downtime packets; calls forwarded to Spartanburg.',
      detected: 'Network monitor: GVL edge router unreachable',
      tta: 12,
      ttm: 70,
      ttr: 4 * 60 + 35,
      log: [
        [15, 'action', 'Carrier ticket opened; carrier confirms a fiber cut on their side', 'ops'],
        [25, 'decision', 'Forward Greenville main line to Spartanburg front desk', 'ic'],
        [70, 'event', 'LTE backup brought up with a hotspot; ChartWell usable but slow', 'ops'],
        [275, 'event', 'Carrier restores fiber; site back on primary circuit', 'ops'],
      ],
      actions: [
        [
          'Order a second circuit from a different carrier for Greenville',
          'P01',
          30,
          'P2',
          'prevent',
          'open',
        ],
      ],
    },
    {
      key: 'ransom-blocked',
      daysAgo: 21,
      at: [13, 5],
      type: 'ransomware',
      title: 'Ransomware blocked on a Knoxville reception PC',
      sites: ['KNX'],
      matrix: { phi: 'possible', records: 0, spread: 'single' },
      severity: 2,
      overrideReason: 'Ransomware is SEV2 at minimum until forensics rule out spread.',
      summary: 'EDR blocked an encryptor launched from a malicious invoice attachment. One PC quarantined.',
      workaround: 'Reception moved to the second front desk PC.',
      detected: 'EDR blocked process: encryptor launched from Downloads on KNX-REC-02',
      tta: 9,
      ttm: 20,
      ttr: 3 * 60 + 10,
      log: [
        [11, 'action', 'KNX-REC-02 isolated in EDR', 'ops'],
        [16, 'decision', 'Keep SEV2 until forensics rule out spread, per the ransomware policy', 'ic'],
        [80, 'event', 'Forensics: no files encrypted, no lateral movement, no outbound data transfer', 'ops'],
        [190, 'event', 'PC reimaged and returned to reception', 'ops'],
      ],
      pm: {
        state: 'published',
        wentWell: 'EDR blocked the encryptor before any file was touched and isolation took two minutes.',
        wentPoorly:
          'The attachment came through because the mail filter allowed password-protected archives.',
        factors: [
          {
            category: 'technology',
            text: 'Mail filtering allowed encrypted zip attachments from first-time senders.',
          },
          { category: 'process', text: 'Reception PCs allowed running programs from the Downloads folder.' },
        ],
        problem: 'An encryptor ran on a reception PC',
        whys: [
          'A user opened an invoice attachment that contained the encryptor.',
          'The mail filter could not scan inside the password-protected archive and let it through.',
          'Our filter policy treated encrypted archives as allowed by default.',
          'Nobody had reviewed the filter defaults since the 2024 migration.',
          '',
        ],
        lessons:
          'Defaults age. Review mail filter policy twice a year and block encrypted archives from first-time senders.',
      },
      actions: [
        [
          'Quarantine password-protected archives from first-time senders',
          'P02',
          7,
          'P1',
          'prevent',
          'done',
          5,
        ],
        [
          'Block execution from Downloads on front desk PCs via MDM policy',
          'P02',
          14,
          'P1',
          'prevent',
          'done',
          16,
        ],
        ['Schedule twice-yearly mail filter policy review', 'P01', 30, 'P3', 'process', 'done', 20],
      ],
      breach: {
        phi: 'yes',
        secured: 'no',
        fNature: f(
          'low',
          'Reception PC holds the schedule view only; no PHI files stored locally per the forensic image.',
        ),
        fRecipient: f(
          'low',
          'No connection to attacker infrastructure was made; the encryptor was blocked before it ran its network stage.',
        ),
        fAcquired: f('low', 'Forensic review shows no files read, encrypted or transferred.'),
        fMitigation: f(
          'low',
          'PC isolated within two minutes and reimaged; credentials used on it were reset.',
        ),
        signedBy: 'P01',
      },
    },
    {
      key: 'ehr-vendor',
      daysAgo: 37,
      at: [8, 2],
      type: 'ehr-outage',
      title: 'ChartWell EHR vendor outage at all clinics',
      sites: ['AVL', 'CLT', 'DUR', 'GVL', 'KNX', 'ROA', 'CHA', 'SPA', 'BOO', 'RCM'],
      matrix: { care: 'stopped-many', coreSystemDown: true, spread: 'multi' },
      summary:
        "ChartWell's hosted platform failed during a database upgrade. No clinic could open charts or e-prescribe.",
      workaround: 'All clinics on paper downtime procedures; prescriptions phoned in.',
      detected: 'Charlotte and Durham call within a minute of each other: ChartWell login spins',
      tta: 7,
      ttm: 3 * 60 + 5,
      ttr: 3 * 60 + 40,
      log: [
        [9, 'event', 'ChartWell status page shows "investigating"; vendor case opened, priority 1', 'ops'],
        [12, 'decision', 'All clinics to downtime procedures now, do not wait for the vendor', 'ic'],
        [65, 'decision', 'Phone in prescriptions; print schedules from the overnight downtime report', 'ic'],
        [185, 'event', 'Vendor rolls back the database upgrade; logins work', 'ops'],
        [220, 'event', 'Test orders confirmed at all nine clinics', 'ops'],
      ],
      pm: {
        state: 'published',
        wentWell:
          'Downtime packets were current at all clinics because of the October drill. No appointments were cancelled.',
        wentPoorly: 'Two clinics learned about the outage from patients before our first update arrived.',
        factors: [
          {
            category: 'vendor',
            text: 'Vendor ran a database upgrade in business hours without notice to customers.',
          },
          {
            category: 'detection',
            text: 'We had no synthetic login check, so the first signal was a phone call.',
          },
        ],
        problem: 'All clinics lost the EHR for over three hours',
        whys: [
          "The vendor's database upgrade failed and left the platform unusable.",
          'The vendor scheduled the upgrade inside our clinic hours.',
          'Our contract does not require maintenance windows outside clinic hours.',
          '',
          '',
        ],
        lessons:
          'We cannot control the vendor, but we can detect faster and make our contract match our hours.',
      },
      actions: [
        [
          'Add a synthetic ChartWell login check every 5 minutes with paging',
          'P02',
          14,
          'P1',
          'detect',
          'done',
          12,
        ],
        [
          'Negotiate maintenance windows outside clinic hours at contract renewal',
          'P08',
          60,
          'P2',
          'process',
          'in-progress',
        ],
        [
          'Text-message alert list for practice managers for SEV1 updates',
          'P05',
          21,
          'P2',
          'respond',
          'done',
          26,
        ],
      ],
    },
    {
      key: 'mfa-blocked',
      daysAgo: 44,
      at: [16, 40],
      type: 'phishing',
      title: 'Credential phish stopped by MFA, Spartanburg',
      sites: ['SPA'],
      matrix: { spread: 'single' },
      summary:
        "A front desk user entered a password on a fake sign-in page; the attacker's MFA prompt was denied.",
      workaround: 'None needed.',
      detected: 'User reports an MFA prompt they did not start after clicking an email link',
      tta: 40,
      ttm: 55,
      ttr: 2 * 60,
      log: [
        [45, 'action', 'Password reset and sessions revoked', 'ops'],
        [60, 'event', 'Sign-in logs: one failed attempt from a hosting provider IP, MFA denied', 'ops'],
        [90, 'action', 'Lure purged from 31 mailboxes', 'ops'],
      ],
    },
    {
      key: 'durham-cert',
      daysAgo: 58,
      at: [9, 15],
      type: 'ehr-outage',
      title: 'Durham lab interface down after a certificate expired',
      sites: ['DUR'],
      matrix: { care: 'degraded', coreSystemDown: true, spread: 'site' },
      summary: 'Lab orders from Durham stopped reaching Pinecrest Labs. Results queued on the lab side.',
      workaround: 'Lab orders faxed to Pinecrest.',
      detected: 'Pinecrest Labs calls: no orders received from Durham since 07:00',
      tta: 22,
      ttm: 60,
      ttr: 2 * 60 + 50,
      log: [
        [30, 'event', 'Interface engine log: TLS handshake failure, certificate expired at midnight', 'ops'],
        [40, 'decision', 'Fax lab orders until the interface is back', 'ic'],
        [150, 'event', 'New certificate installed; queued orders flowing', 'ops'],
      ],
      pm: {
        state: 'published',
        wentWell: 'Pinecrest noticed quickly and the fax fallback worked within 20 minutes.',
        wentPoorly: 'The certificate expiry was known months in advance but nothing reminded anyone.',
        factors: [
          {
            category: 'detection',
            text: 'No monitoring on certificate expiry dates for interface endpoints.',
          },
        ],
        problem: 'Durham lab orders stopped for half a morning',
        whys: [
          'The interface engine rejected connections.',
          'Its TLS certificate had expired.',
          'Renewal relied on a calendar reminder sent to a shared mailbox nobody watches.',
          'The mailbox was set up by a contractor and never handed over.',
          '',
        ],
        lessons: 'Anything with an expiry date needs monitoring, not a reminder.',
      },
      actions: [
        [
          'Monitor certificate expiry for all interface endpoints, alert at 30 days',
          'P02',
          21,
          'P1',
          'detect',
          'done',
          30,
        ],
        ['Inventory every certificate and its renewal owner', 'P03', 30, 'P2', 'process', 'open'],
      ],
    },
    {
      key: 'misdirected-ce',
      daysAgo: 71,
      at: [11, 30],
      type: 'misdirected-phi',
      title: 'Referral letter emailed to the wrong cardiology practice',
      sites: ['CHA'],
      matrix: { phi: 'confirmed', records: 1, spread: 'single' },
      severity: 3,
      overrideReason: 'Recipient is a covered entity and has agreed to delete it.',
      summary: "A referral with one patient's history went to a cardiology practice with a similar name.",
      workaround: 'Referral re-sent to the correct practice.',
      detected: 'Receiving practice replies: "we think this was meant for someone else"',
      tta: 50,
      ttm: 120,
      ttr: 26 * 60,
      log: [
        [
          60,
          'action',
          "Called the receiving practice's privacy contact; deletion attestation requested",
          'comms',
        ],
        [
          300,
          'event',
          'Signed attestation received: email deleted, attachment not opened, not forwarded',
          'comms',
        ],
      ],
      breach: {
        phi: 'yes',
        secured: 'no',
        fNature: f(
          'low',
          'One patient: name, date of birth and a cardiology referral reason. No SSN or financial data.',
        ),
        fRecipient: f(
          'low',
          'Recipient is a HIPAA covered entity (a cardiology practice) obliged to protect PHI.',
        ),
        fAcquired: f(
          'low',
          'Recipient attests the attachment was not opened; only the cover email was read.',
        ),
        fMitigation: f('low', 'Signed deletion attestation received the same day.'),
        residents: { TN: 1 },
        signedBy: 'P01',
      },
    },
    {
      key: 'phone-lost',
      daysAgo: 88,
      at: [18, 10],
      type: 'lost-device',
      title: 'Clinic phone lost at Boone',
      sites: ['BOO'],
      matrix: {},
      severity: 4,
      overrideReason: 'No PHI apps on the phone and a passcode is enforced.',
      summary: 'A shared clinic phone used for patient callbacks was left in a waiting room and not found.',
      workaround: 'Spare phone assigned.',
      detected: 'Boone practice manager reports the callback phone missing',
      tta: 3 * 60,
      ttm: 4 * 60,
      ttr: 26 * 60,
      log: [
        [190, 'action', 'Remote wipe sent from MDM; wipe confirmed', 'ops'],
        [200, 'event', 'Phone had no PHI apps; call log only, passcode enforced', 'ops'],
      ],
    },
    {
      key: 'ba-mailing',
      daysAgo: 150,
      at: [14, 0],
      type: 'misdirected-phi',
      title: 'Northgate Billing mailed statements to the wrong addresses',
      sites: ['RCM'],
      matrix: { phi: 'confirmed', records: 212, spread: 'single' },
      summary:
        "Our billing business associate's print run shifted address lines, sending 212 statements to other patients.",
      workaround: 'Statement run paused until Northgate fixes the merge.',
      detected: 'Northgate Billing Services notifies Cedarline of a misdirected statement mailing',
      tta: 35,
      ttm: 2 * 60,
      ttr: 3 * 24 * 60,
      log: [
        [40, 'decision', 'Pause all Northgate statement runs until the merge fault is fixed', 'ic'],
        [
          180,
          'event',
          'Northgate list received: 212 patients, statements show name, balance and service dates',
          'scribe',
        ],
        [
          1440,
          'decision',
          'Breach determination signed: notify 212 patients, log for the annual HHS report',
          'ic',
        ],
      ],
      pm: {
        state: 'published',
        wentWell: "Northgate's list identified every affected patient, so letters went out within 30 days.",
        wentPoorly: 'Northgate took 18 days to tell us after their own staff spotted the fault.',
        factors: [
          {
            category: 'vendor',
            text: "The vendor's print merge had no check that address and statement belong to the same account.",
          },
          {
            category: 'process',
            text: 'Our BAA allowed up to 60 days for breach reports, the regulatory maximum.',
          },
        ],
        problem: '212 statements went to the wrong patients',
        whys: [
          'Address lines were shifted by one row in the print merge.',
          'A column was added to the export without updating the merge template.',
          'Export changes at Northgate are not tested against a sample print.',
          '',
          '',
        ],
        lessons: 'Business associate contracts should ask for faster notice than the law allows.',
      },
      actions: [
        [
          'Amend the Northgate BAA: breach notice to Cedarline within 5 business days',
          'P04',
          45,
          'P1',
          'process',
          'done',
          52,
        ],
        [
          'Require a signed sample-print check from Northgate before each run',
          'P11',
          30,
          'P2',
          'prevent',
          'done',
          20,
        ],
      ],
      breach: {
        phi: 'yes',
        secured: 'no',
        origin: 'business-associate',
        baName: 'Northgate Billing Services',
        baAgent: false,
        fNature: f(
          'medium',
          'Name, address, balance and dates of service. No diagnosis codes, but billing amounts reveal care.',
        ),
        fRecipient: f(
          'medium',
          'Other patients, not covered entities. Most are likely to discard it, but there is no obligation to.',
        ),
        fAcquired: f('high', 'Letters were delivered and opened; several recipients called about them.'),
        fMitigation: f('low', 'Recipients asked to destroy or return the statements; 64 returned.'),
        residents: { NC: 160, SC: 41, TN: 11 },
        signedBy: 'P01',
      },
    },
    {
      key: 'gift-card',
      daysAgo: 132,
      at: [10, 45],
      type: 'phishing',
      title: 'Gift card scam email impersonating the CEO',
      sites: ['AVL'],
      matrix: { spread: 'site' },
      severity: 4,
      summary:
        'Several staff received a request from a lookalike CEO address. No one bought cards; no account compromised.',
      workaround: 'None needed.',
      detected: 'Three staff forward a suspicious "urgent favour" email to the IT help mailbox',
      tta: 95,
      ttm: 2 * 60,
      ttr: 5 * 60,
      log: [[100, 'action', 'Lookalike domain blocked and message purged from all mailboxes', 'ops']],
    },
    {
      key: 'lab-results',
      daysAgo: 230,
      at: [15, 20],
      type: 'misdirected-phi',
      title: 'Lab results emailed to the wrong patient',
      sites: ['DUR'],
      matrix: { phi: 'confirmed', records: 1, spread: 'single' },
      severity: 2,
      summary: 'Lab results with a sensitive diagnosis were emailed to a patient with the same name.',
      workaround: 'Correct patient contacted by the care team.',
      detected: 'Patient calls: "I received someone else\'s lab results"',
      tta: 28,
      ttm: 90,
      ttr: 2 * 24 * 60,
      log: [
        [
          45,
          'action',
          'Asked the recipient to delete the email; she agreed but declined to sign anything',
          'comms',
        ],
        [180, 'decision', 'Breach: sensitive diagnosis and no signed attestation. Notify the patient.', 'ic'],
      ],
      pm: {
        state: 'published',
        wentWell: 'The recipient called us immediately and the affected patient heard from us the same week.',
        wentPoorly: 'The patient lookup showed two people with the same name and no date of birth.',
        factors: [
          {
            category: 'technology',
            text: 'The results email workflow picked a patient by name only, without date of birth.',
          },
        ],
        problem: 'Results went to the wrong patient with the same name',
        whys: [
          'The wrong patient was selected in the email workflow.',
          'Both patients had identical names and the picker did not show dates of birth.',
          'The picker was configured before duplicate-name checks were standard.',
          '',
          '',
        ],
        lessons: 'Two identifiers, every time, including in software.',
      },
      actions: [
        ['Show date of birth in the results email patient picker', 'P02', 21, 'P1', 'prevent', 'done', 18],
        ['Add a duplicate-name warning to the results workflow', 'P16', 30, 'P2', 'prevent', 'done', 41],
      ],
      breach: {
        phi: 'yes',
        secured: 'no',
        fNature: f('high', 'Lab results with a sensitive diagnosis, name and date of birth.'),
        fRecipient: f(
          'medium',
          'Another patient, not bound by HIPAA. Cooperative but declined to sign an attestation.',
        ),
        fAcquired: f('high', 'Recipient opened and read the results.'),
        fMitigation: f('medium', 'Verbal assurance of deletion only.'),
        residents: { NC: 1 },
        signedBy: 'P01',
      },
    },
    {
      key: 'tablet',
      daysAgo: 176,
      at: [12, 0],
      type: 'lost-device',
      title: 'Intake tablet missing at Greenville',
      sites: ['GVL'],
      matrix: { phi: 'possible', records: 0, spread: 'single' },
      summary:
        'An intake tablet was missing after a busy Saturday clinic. Found two days later in a storage room.',
      workaround: 'Second tablet used for intake.',
      detected: 'Greenville front desk lead reports an intake tablet missing at closing',
      tta: 2 * 60 + 10,
      ttm: 2 * 60 + 30,
      ttr: 50 * 60,
      log: [
        [140, 'action', 'Tablet locked in MDM; lost mode with a call-back message', 'ops'],
        [
          2990,
          'event',
          'Tablet found in the Greenville storage room; MDM shows no unlock since it went missing',
          'ops',
        ],
      ],
      breach: {
        phi: 'yes',
        secured: 'yes',
        securedNote:
          'iPad with a managed passcode and data protection on; MDM shows it stayed locked from loss until recovery.',
        signedBy: 'P01',
      },
    },
    {
      key: 'ehr-print',
      daysAgo: 198,
      at: [9, 0],
      type: 'ehr-outage',
      title: 'EHR label printing slow at Chattanooga',
      sites: ['CHA'],
      matrix: { care: 'degraded', spread: 'site' },
      severity: 4,
      overrideReason: 'Hand labelling causes no delay to care.',
      summary: 'Specimen labels took up to 2 minutes to print after a driver update.',
      workaround: 'Hand-labelled specimens with a second check.',
      detected: 'Chattanooga lab tech reports label printing delays',
      tta: 4 * 60,
      ttm: 5 * 60,
      ttr: 26 * 60,
      log: [[300, 'action', 'Driver rolled back on CHA print server', 'ops']],
    },
    {
      key: 'exec-phish',
      daysAgo: 214,
      at: [8, 30],
      type: 'phishing',
      title: 'HR mailbox phished, no PHI accessed',
      sites: ['AVL'],
      matrix: { phi: 'possible', records: 0, spread: 'single' },
      severity: 3,
      summary: 'An HR mailbox was accessed for 40 minutes. Audit logs show only HR newsletters were opened.',
      workaround: 'None needed.',
      detected: 'Impossible-travel sign-in alert on the HR director mailbox',
      tta: 14,
      ttm: 30,
      ttr: 7 * 60,
      log: [
        [18, 'action', 'Sessions revoked, password reset, MFA method changed to number matching', 'ops'],
        [
          120,
          'event',
          'Mailbox audit: 6 items opened, all internal newsletters; no PHI in the mailbox',
          'scribe',
        ],
      ],
      breach: {
        phi: 'no',
        signedBy: 'P01',
      },
    },
    {
      key: 'boone-switch',
      daysAgo: 251,
      at: [13, 30],
      type: 'ehr-outage',
      title: 'Boone network switch failure',
      sites: ['BOO'],
      matrix: { care: 'stopped-one', coreSystemDown: true, spread: 'site' },
      summary: 'The only switch at Boone failed; the clinic lost EHR, phones and Wi-Fi.',
      workaround: 'Downtime packets; patients rescheduled for the afternoon.',
      detected: 'Network monitor: all Boone devices down at once',
      tta: 16,
      ttm: 2 * 60 + 20,
      ttr: 5 * 60 + 15,
      log: [
        [25, 'decision', 'Drive a spare switch from Asheville (75 minutes)', 'ic'],
        [140, 'event', "Spare switch installed with last night's config backup", 'ops'],
      ],
      pm: {
        state: 'published',
        wentWell: 'Nightly config backups meant the spare switch came up with the right VLANs first time.',
        wentPoorly: 'The nearest spare was 75 minutes away.',
        factors: [
          { category: 'technology', text: 'Single switch at Boone with no redundancy.' },
          { category: 'environment', text: 'Switch closet had no cooling and ran hot all summer.' },
        ],
        problem: 'Boone lost its network for five hours',
        whys: [
          'The only switch at the site failed.',
          'It overheated in an unventilated closet.',
          'The closet was not part of the site survey when the clinic opened.',
          '',
          '',
        ],
        lessons: 'Small sites need spares on site and a closet check during site surveys.',
      },
      actions: [
        ['Keep a pre-configured spare switch at each mountain site', 'P01', 30, 'P2', 'respond', 'done', 25],
        [
          'Add ventilation to the Boone network closet',
          'P08',
          45,
          'P2',
          'prevent',
          'done',
          60,
          'Facilities installed a vent fan.',
        ],
        [
          'Add closet temperature to the network monitor',
          'P02',
          30,
          'P3',
          'detect',
          'wont-do',
          35,
          'Replaced by the switch refresh, which reports temperature natively.',
        ],
      ],
    },
    {
      key: 'fax',
      daysAgo: 405,
      at: [10, 10],
      type: 'misdirected-phi',
      title: 'Discharge summary faxed to a wrong number',
      sites: ['KNX'],
      matrix: { phi: 'confirmed', records: 3, spread: 'single' },
      severity: 2,
      summary: 'A stale fax number sent three discharge summaries to a closed business line.',
      workaround: 'Summaries re-sent to the right fax.',
      detected: 'Receiving clinic calls asking where the discharge summaries are',
      tta: 45,
      ttm: 120,
      ttr: 3 * 24 * 60,
      log: [
        [
          150,
          'event',
          'Number now belongs to a business that could not confirm what happened to the faxes',
          'comms',
        ],
      ],
      pm: {
        state: 'published',
        wentWell: 'The receiving clinic noticed the gap within a day.',
        wentPoorly: 'We never learned what happened to the faxes.',
        factors: [{ category: 'process', text: 'Fax directory entries had no review date.' }],
        problem: 'Discharge summaries went to a wrong fax number',
        whys: [
          'The fax directory had an out-of-date number.',
          'The partner changed numbers and our directory was not updated.',
          'Nobody owned the fax directory.',
          '',
          '',
        ],
        lessons: 'Every directory needs an owner and a review date.',
      },
      actions: [
        ['Assign an owner and quarterly review to the fax directory', 'P16', 30, 'P2', 'process', 'done', 28],
      ],
      breach: {
        phi: 'yes',
        secured: 'no',
        fNature: f('medium', 'Discharge summaries with diagnoses and medications.'),
        fRecipient: f('high', 'Unknown business; could not confirm handling.'),
        fAcquired: f('medium', 'Unknown whether the faxes were read.'),
        fMitigation: f('high', 'No mitigation possible.'),
        residents: { TN: 2, VA: 1 },
        signedBy: 'P01',
      },
    },
    {
      key: 'mfa-fatigue',
      daysAgo: 290,
      at: [21, 15],
      type: 'phishing',
      title: 'MFA fatigue attempt on a care coordinator',
      sites: ['DUR'],
      matrix: { spread: 'single' },
      summary: 'Dozens of MFA push prompts at night; the user reported instead of approving.',
      workaround: 'None needed.',
      detected: 'User reports 30 MFA prompts in 10 minutes',
      tta: 3 * 60 + 30,
      ttm: 3 * 60 + 40,
      ttr: 14 * 60,
      log: [[215, 'action', 'Password reset; number matching enforced for the account', 'ops']],
    },
    {
      key: 'clt-power',
      daysAgo: 322,
      at: [11, 0],
      type: 'ehr-outage',
      title: 'Charlotte power outage took the clinic offline',
      sites: ['CLT'],
      matrix: { care: 'stopped-one', coreSystemDown: true, spread: 'site' },
      summary: 'Utility outage for most of the afternoon. UPS lasted 20 minutes.',
      workaround: 'Patients moved to the next day; urgent visits sent to Asheville.',
      detected: 'Network monitor: Charlotte on UPS battery',
      tta: 10,
      ttm: 60,
      ttr: 6 * 60,
      log: [
        [15, 'decision', 'Reschedule non-urgent afternoon visits', 'ic'],
        [360, 'event', 'Power restored; systems back', 'ops'],
      ],
      pm: {
        state: 'published',
        wentWell: 'Clinic staff had a printed schedule and phoned patients before they set off.',
        wentPoorly: 'UPS runtime was far shorter than expected.',
        factors: [{ category: 'technology', text: 'UPS batteries were past their replacement date.' }],
        problem: 'Charlotte lost systems during a power cut',
        whys: [
          'The UPS ran out after 20 minutes.',
          'Its batteries were five years old.',
          'Battery replacement was not on any maintenance schedule.',
          '',
          '',
        ],
        lessons: 'Put consumables with a life span on the asset register.',
      },
      actions: [
        [
          'Replace UPS batteries at all sites and add replacement dates to the asset register',
          'P03',
          30,
          'P2',
          'prevent',
          'done',
          33,
        ],
      ],
    },
    {
      key: 'spa-vpn',
      daysAgo: 16,
      at: [8, 20],
      type: 'ehr-outage',
      title: 'Spartanburg VPN tunnel flapping',
      sites: ['SPA'],
      matrix: { care: 'degraded', coreSystemDown: false, spread: 'site' },
      summary: 'The site-to-site tunnel dropped every few minutes, logging users out of ChartWell.',
      workaround: 'Staff re-logged in; some charting deferred.',
      detected: 'Spartanburg reports being kicked out of ChartWell repeatedly',
      tta: 35,
      ttm: 2 * 60,
      ttr: 4 * 60,
      log: [
        [50, 'event', 'Tunnel rekey failures after the firewall firmware update', 'ops'],
        [120, 'action', 'Rekey lifetime aligned on both ends; tunnel stable', 'ops'],
      ],
      actions: [
        ['Add a VPN tunnel stability check to the post-update checklist', 'P02', -2, 'P3', 'process', 'open'],
      ],
    },
  ];
}

function nth(n: number): string {
  return String(n).padStart(3, '0');
}

/** Builds the full dataset for a given "now". Deterministic for a given instant. */
export function buildSeed(seededAt: Date): SeedData {
  const S = Math.floor(seededAt.getTime() / 60_000) * 60_000;
  const today = localDate(S);
  const stamp = encodeStamp(S, 0, 'seed');
  const iso = (ms: number) => new Date(ms).toISOString();

  const detection = (sp: Spec): number => {
    if (sp.minutesAgo !== undefined) return S - sp.minutesAgo * 60_000;
    const base = new Date(S);
    const d = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate() - (sp.daysAgo ?? 0),
      sp.at?.[0] ?? 9,
      sp.at?.[1] ?? 0,
    );
    return d.getTime();
  };

  const all = specs()
    .map((sp) => ({ sp, t0: detection(sp) }))
    .sort((a, b) => a.t0 - b.t0);

  const perYear = new Map<number, number>();
  const out: SeedData = {
    incidents: [],
    events: [],
    actions: [],
    postmortems: [],
    checks: [],
    assessments: [],
  };
  let actionSeq = 0;

  for (const { sp, t0 } of all) {
    const year = new Date(t0).getFullYear();
    const n = (perYear.get(year) ?? 0) + 1;
    perYear.set(year, n);
    const id = `INC-${year}-${nth(n)}`;
    const roles = { ...DEFAULT_ROLES, ...sp.roles };
    const matrix = { ...EMPTY_MATRIX, ...sp.matrix };
    const severity = sp.severity ?? classify(matrix).level;
    const at = (min: number) => iso(t0 + min * 60_000);
    const live = sp.minutesAgo !== undefined;
    const ttm = sp.ttm ?? null;
    const ttr = sp.ttr ?? null;
    const resolvedAt = ttr !== null ? at(ttr) : null;
    const pmState = sp.pm?.state;
    const status: Status =
      sp.status ??
      (resolvedAt === null
        ? 'investigating'
        : SEVERITY_LEVELS[severity].postmortem === 'required'
          ? pmState === 'published'
            ? 'closed'
            : 'resolved'
          : 'closed');
    const closedAt =
      status === 'closed' && resolvedAt
        ? iso(Math.min(S - 60_000, Date.parse(resolvedAt) + 3 * 86_400_000))
        : null;

    const incident = stampAll<Incident>(
      {
        id,
        title: sp.title,
        type: sp.type,
        severity,
        severityOverride:
          severity !== classify(matrix).level
            ? (sp.overrideReason ?? 'Set by the commander after triage.')
            : '',
        matrix,
        status,
        sites: sp.sites,
        summary: sp.summary,
        workaround: sp.workaround,
        detectedAt: at(0),
        declaredAt: at(sp.tta),
        mitigatedAt: ttm !== null ? at(ttm) : null,
        resolvedAt,
        closedAt,
        ...roles,
      },
      stamp,
    );
    out.incidents.push(incident);

    // Timeline
    let e = 0;
    const push = (min: number, kind: EventKind, text: string, role: Role, audience?: Audience) => {
      e++;
      const t = at(min);
      out.events.push({
        id: `${id}-E${nth(e)}`,
        incidentId: id,
        at: t,
        loggedAt: t,
        kind,
        text,
        by: roles[role],
        role,
        ...(audience ? { audience } : {}),
      });
    };
    push(0, 'detected', sp.detected, 'ops');
    push(sp.tta, 'declared', `Declared SEV${severity}: ${sp.title}`, 'ic');
    push(sp.tta, 'role', 'Roles assigned: commander, comms, operations and scribe', 'ic');
    if (incident.severityOverride)
      push(sp.tta + 1, 'severity', `Severity set to SEV${severity}. ${incident.severityOverride}`, 'ic');
    for (const [min, kind, text, role] of sp.log) {
      push(
        min,
        kind,
        text,
        role,
        kind === 'update' ? (text.toLowerCase().includes('leadership') ? 'leadership' : 'staff') : undefined,
      );
    }
    if (!live) {
      // Updates on cadence while open, at most four.
      const every = SEVERITY_LEVELS[severity].updateEveryMin;
      const end = ttr ?? sp.tta;
      let k = 0;
      for (let m = sp.tta + 10; m < end && k < 4; m += every, k++) {
        push(
          m,
          'update',
          k % 2 === 0
            ? `Update to clinic staff: ${sp.workaround}`
            : `Update to leadership: SEV${severity} ${sp.title}, work continuing.`,
          'comms',
          k % 2 === 0 ? 'staff' : 'leadership',
        );
      }
      if (ttm !== null && !sp.log.some(([, kind, text]) => kind === 'status' && text.includes('Mitigated'))) {
        push(ttm, 'status', 'Status Investigating to Mitigated', 'ic');
      }
      if (ttr !== null && !sp.log.some(([, kind, text]) => kind === 'status' && text.includes('Resolved'))) {
        push(ttr, 'status', 'Status Mitigated to Resolved', 'ic');
      }
      if (closedAt) {
        out.events.push({
          id: `${id}-E${nth(++e)}`,
          incidentId: id,
          at: closedAt,
          loggedAt: closedAt,
          kind: 'status',
          text: 'Status Resolved to Closed',
          by: roles.ic,
          role: 'ic',
        });
      }
    } else if (ttm !== null && !sp.log.some(([, kind]) => kind === 'status')) {
      push(ttm, 'status', 'Status Investigating to Mitigated', 'ic');
    }

    // Runbook
    const steps = RUNBOOKS[sp.type].steps;
    const span = (ttr ?? (S - t0) / 60_000) - sp.tta;
    steps.forEach((st, k) => {
      let state: RunbookCheck['state'] | null = null;
      if (sp.doneSteps?.includes(st.id)) state = 'done';
      else if (sp.skipSteps?.includes(st.id)) state = 'skipped';
      else if (!live && sp.doneSteps === undefined) state = 'done';
      if (!state) return;
      const when = at(sp.tta + Math.max(1, Math.round((span * (k + 1)) / (steps.length + 1))));
      out.checks.push(
        stampAll<RunbookCheck>(
          {
            id: checkId(id, st.id),
            incidentId: id,
            stepId: st.id,
            state,
            by: roles[st.role],
            at: when,
            note: '',
          },
          stamp,
        ),
      );
    });

    // Breach assessment
    if (sp.breach) {
      const b = sp.breach;
      const discovered = localDate(t0);
      const base: Omit<BreachAssessment, 'stamps'> = {
        id,
        incidentId: id,
        phi: b.phi ?? 'unknown',
        secured: b.secured ?? 'unknown',
        securedNote: b.securedNote ?? '',
        exception: 'none',
        exceptionNote: '',
        fNature: b.fNature ?? blank,
        fRecipient: b.fRecipient ?? blank,
        fAcquired: b.fAcquired ?? blank,
        fMitigation: b.fMitigation ?? blank,
        origin: b.origin ?? 'internal',
        discoveredOn: b.origin === 'business-associate' ? addDays(discovered, -18) : discovered,
        baName: b.baName ?? '',
        baNotifiedOn: b.origin === 'business-associate' ? discovered : null,
        baAgent: b.baAgent ?? false,
        residents: b.residents ?? {},
        insufficientContact: b.insufficientContact ?? 0,
        holdKind: 'none',
        holdStatedOn: null,
        holdUntil: null,
        sentIndividuals: null,
        sentHhs: null,
        sentMedia: {},
        signedBy: b.signedBy ?? '',
        signedAt: b.signedBy ? at(Math.min(ttr ?? sp.tta + 60, 24 * 60)) : null,
      };
      // Past breaches already notified individuals; annual HHS reports are filed if their deadline has passed.
      const total = Object.values(base.residents).reduce((s, x) => s + x, 0);
      const isBreach = [base.fNature, base.fRecipient, base.fAcquired, base.fMitigation].some(
        (x) => x.rating === 'medium' || x.rating === 'high',
      );
      if (isBreach && sp.key !== 'phish-breach') {
        const ceOn = coveredEntityDiscovery({ ...base, stamps: {} }).on ?? discovered;
        if (addDays(ceOn, 30) < today) base.sentIndividuals = addDays(ceOn, 30);
        const filed = addDays(annualHhsDue(ceOn), -9);
        if (total < 500 && filed < today) base.sentHhs = filed;
      }
      out.assessments.push(stampAll<BreachAssessment>(base, stamp));
    }

    // Postmortem
    if (sp.pm) {
      const pubAt = resolvedAt ? iso(Math.min(S - 120_000, Date.parse(resolvedAt) + 4 * 86_400_000)) : null;
      out.postmortems.push(
        stampAll<Postmortem>(
          {
            id,
            incidentId: id,
            state: sp.pm.state,
            summary: `SEV${severity} ${TYPES[sp.type].noun} at ${siteNames(sp.sites)}. ${sp.summary}`,
            impact: `Sites: ${siteNames(sp.sites)}. Workaround: ${sp.workaround}`,
            detection: `First signal: ${sp.detected}. Acknowledged in ${sp.tta} minutes.`,
            response: `Commander and operations worked the ${RUNBOOKS[sp.type].title.toLowerCase()} runbook; updates went out on cadence.`,
            wentWell: sp.pm.wentWell ?? '',
            wentPoorly: sp.pm.wentPoorly ?? '',
            factors: sp.pm.factors ?? [],
            problem: sp.pm.problem ?? sp.title,
            whys: sp.pm.whys ?? ['', '', '', '', ''],
            lessons: sp.pm.lessons ?? '',
            publishedAt: sp.pm.state === 'published' ? pubAt : null,
            publishedBy: sp.pm.state === 'published' ? roles.ic : '',
          },
          stamp,
        ),
      );
    }

    // Action items
    const anchor = resolvedAt ? Date.parse(resolvedAt) : S;
    for (const [title, owner, dueDays, priority, category, st, closedDays, note] of sp.actions ?? []) {
      actionSeq++;
      const createdAt = iso(Math.min(S - 60_000, anchor + 86_400_000));
      const due = addDays(localDate(anchor), dueDays);
      const closed =
        closedDays !== undefined ? iso(Math.min(S - 60_000, anchor + closedDays * 86_400_000)) : null;
      out.actions.push(
        stampAll<ActionItem>(
          {
            id: `ACT-${nth(actionSeq)}`,
            incidentId: id,
            title,
            owner,
            due,
            priority,
            category,
            status: st,
            createdAt,
            closedAt: st === 'done' || st === 'wont-do' ? (closed ?? createdAt) : null,
            note: note ?? '',
          },
          stamp,
        ),
      );
    }
  }

  out.events.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  return out;
}

/** Titles of the incidents the tour and tests point at. */
export const SEED_TITLES = {
  ransomware: 'Ransomware on the Roanoke file server',
  laptop: 'Laptop stolen from a car in Charlotte',
  phishBreach: 'Revenue-cycle mailbox compromised after a phishing email',
  greenville: 'Greenville internet circuit down, EHR unreachable',
  northgate: 'Northgate Billing mailed statements to the wrong addresses',
} as const;
