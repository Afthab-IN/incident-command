import type { IncidentType, Role, RunbookCheck } from './types';

export type Phase = 'contain' | 'assess' | 'recover' | 'notify';

export const PHASES: Record<Phase, string> = {
  contain: 'Contain',
  assess: 'Assess',
  recover: 'Recover',
  notify: 'Notify and close',
};

export interface Step {
  id: string;
  phase: Phase;
  text: string;
  role: Role;
  /** Part of the HIPAA record: the step produces evidence or feeds the breach assessment. */
  hipaa?: boolean;
  why?: string;
}

export interface Runbook {
  type: IncidentType;
  title: string;
  steps: Step[];
}

const s = (id: string, phase: Phase, role: Role, text: string, extra: Partial<Step> = {}): Step => ({
  id,
  phase,
  role,
  text,
  ...extra,
});

export const RUNBOOKS: Record<IncidentType, Runbook> = {
  ransomware: {
    type: 'ransomware',
    title: 'Ransomware',
    steps: [
      s(
        'rw-isolate',
        'contain',
        'ops',
        'Isolate affected hosts from the network. Pull the cable or isolate in EDR. Do not power them off.',
        {
          why: 'Powering off destroys memory evidence and can corrupt partially encrypted files.',
        },
      ),
      s(
        'rw-accounts',
        'contain',
        'ops',
        'Disable accounts seen on affected hosts and any admin account used in the last 24 hours.',
      ),
      s(
        'rw-shares',
        'contain',
        'ops',
        'Set file shares read-only and stop sync clients at the affected site.',
      ),
      s(
        'rw-downtime',
        'contain',
        'comms',
        'Tell affected clinics to switch to EHR downtime procedures (paper packets, downtime report).',
      ),
      s(
        'rw-evidence',
        'assess',
        'scribe',
        'Preserve evidence: ransom note, EDR alerts, firewall and VPN logs, hashes of the encryptor.',
        {
          hipaa: true,
        },
      ),
      s(
        'rw-strain',
        'assess',
        'ops',
        'Identify the strain and initial access path. Check for data exfiltration indicators.',
      ),
      s(
        'rw-scope',
        'assess',
        'ops',
        'List every encrypted system and which ones hold PHI (EHR extracts, scanned documents, billing files).',
        {
          hipaa: true,
        },
      ),
      s(
        'rw-insurer',
        'assess',
        'ic',
        'Call the cyber insurance carrier hotline before engaging outside responders.',
        {
          why: 'Most policies require using the panel firm and early notice to keep coverage.',
        },
      ),
      s(
        'rw-fbi',
        'assess',
        'ic',
        'Report to the FBI field office or IC3. Record the case number on the timeline.',
      ),
      s(
        'rw-ransom',
        'assess',
        'ic',
        'Ransom decision: leadership and counsel only. Check sanctions (OFAC) exposure before any discussion of payment.',
      ),
      s(
        'rw-backups',
        'recover',
        'ops',
        'Verify backups are intact and offline before restoring. Restore to clean, patched hosts.',
      ),
      s(
        'rw-creds',
        'recover',
        'ops',
        'Reset passwords for affected and privileged accounts, rotate service account secrets and krbtgt twice.',
      ),
      s(
        'rw-reconcile',
        'recover',
        'comms',
        'Clinics reconcile paper downtime records back into ChartWell EHR.',
      ),
      s(
        'rw-breach',
        'notify',
        'ic',
        'Complete the HIPAA breach assessment. HHS guidance: encryption of PHI by ransomware is presumed a breach unless a low probability of compromise is shown.',
        {
          hipaa: true,
        },
      ),
      s('rw-pm', 'notify', 'scribe', 'Schedule the postmortem within 5 business days of resolution.'),
    ],
  },
  'lost-device': {
    type: 'lost-device',
    title: 'Lost or stolen device',
    steps: [
      s('ld-lock', 'contain', 'ops', 'Send a remote lock from the MDM console and record the command time.'),
      s(
        'ld-encryption',
        'assess',
        'ops',
        'Export the device encryption status from MDM (FileVault or BitLocker, last check-in, recovery key escrowed).',
        {
          hipaa: true,
          why: 'Encryption that meets HHS guidance, with the key not on or with the device, makes the PHI "secured".',
        },
      ),
      s(
        'ld-session',
        'contain',
        'ops',
        "Revoke the user's sessions and tokens, reset the password and re-register MFA.",
      ),
      s(
        'ld-wipe',
        'contain',
        'ic',
        'Decide on a remote wipe. Wipe if the device is not recovered within 24 hours.',
      ),
      s(
        'ld-data',
        'assess',
        'scribe',
        'Interview the user: where and when it was lost, what was on it (downloads, exports, cached email).',
        {
          hipaa: true,
        },
      ),
      s('ld-police', 'assess', 'comms', 'For theft, file a police report and record the report number.'),
      s(
        'ld-replace',
        'recover',
        'ops',
        'Issue a replacement device enrolled in MDM with encryption enforced.',
      ),
      s(
        'ld-breach',
        'notify',
        'ic',
        'Complete the HIPAA breach assessment. If encrypted with the key not compromised, record the safe harbor.',
        {
          hipaa: true,
        },
      ),
    ],
  },
  'ehr-outage': {
    type: 'ehr-outage',
    title: 'EHR outage',
    steps: [
      s(
        'eh-confirm',
        'contain',
        'ops',
        'Confirm scope: which clinics, which functions (login, charting, e-prescribing, scheduling, labs).',
      ),
      s(
        'eh-downtime',
        'contain',
        'comms',
        'Tell affected clinics to start downtime procedures and print the downtime schedule report.',
      ),
      s(
        'eh-vendor',
        'assess',
        'ops',
        'Open a priority case with ChartWell support. Record the case number and vendor status page state.',
      ),
      s(
        'eh-network',
        'assess',
        'ops',
        'Rule out the local side: site internet and VPN tunnel, DNS, the interface engine, certificates.',
      ),
      s(
        'eh-erx',
        'contain',
        'ic',
        'Decide on e-prescribing fallback (paper or phone-in) if the outage passes 1 hour.',
      ),
      s('eh-cadence', 'contain', 'comms', 'Post clinic updates on cadence, even when there is no change.'),
      s(
        'eh-restore',
        'recover',
        'ops',
        'Confirm restoration with a test login and test order at each clinic.',
      ),
      s(
        'eh-reconcile',
        'recover',
        'comms',
        'Clinics enter downtime records into ChartWell and confirm nothing is missing.',
      ),
      s(
        'eh-integrity',
        'notify',
        'ic',
        'Check the EHR audit log for gaps or unexpected access during the outage.',
        { hipaa: true },
      ),
      s('eh-pm', 'notify', 'scribe', 'Schedule the postmortem and ask the vendor for its root-cause report.'),
    ],
  },
  'misdirected-phi': {
    type: 'misdirected-phi',
    title: 'Misdirected email with PHI',
    steps: [
      s(
        'md-recall',
        'contain',
        'ops',
        'Try a message recall and purge the message from any internal mailboxes it reached.',
      ),
      s(
        'md-recipient',
        'contain',
        'comms',
        'Contact the recipient: ask them to delete it, not forward it, and sign the deletion attestation.',
        {
          hipaa: true,
        },
      ),
      s(
        'md-contents',
        'assess',
        'scribe',
        'Record exactly what PHI was in the message and attachments (identifiers, diagnoses, financial data).',
        {
          hipaa: true,
        },
      ),
      s(
        'md-who',
        'assess',
        'comms',
        'Record who the recipient is. Another covered entity or business associate lowers the risk.',
        {
          hipaa: true,
        },
      ),
      s('md-count', 'assess', 'scribe', 'Count affected patients by state of residence.', { hipaa: true }),
      s(
        'md-cause',
        'recover',
        'ops',
        'Find what made the mistake easy (autocomplete, similar names, a shared template) and fix it.',
      ),
      s(
        'md-breach',
        'notify',
        'ic',
        'Complete the four-factor breach assessment and sign the determination.',
        { hipaa: true },
      ),
    ],
  },
  phishing: {
    type: 'phishing',
    title: 'Phishing compromise',
    steps: [
      s(
        'ph-reset',
        'contain',
        'ops',
        'Reset the password, revoke all sessions and refresh tokens, and re-register MFA.',
      ),
      s(
        'ph-rules',
        'contain',
        'ops',
        'Remove inbox rules, forwarding and OAuth app grants the attacker added.',
      ),
      s(
        'ph-block',
        'contain',
        'ops',
        'Block the sender and URL, and purge the same message from every mailbox.',
      ),
      s(
        'ph-signins',
        'assess',
        'ops',
        'Review sign-in logs: attacker IPs, first and last access, MFA method used.',
        { hipaa: true },
      ),
      s(
        'ph-mailbox',
        'assess',
        'scribe',
        'Search the mailbox audit log for items the attacker opened, sent or downloaded.',
        {
          hipaa: true,
          why: 'This answers factor 3 of the breach assessment: was PHI actually acquired or viewed.',
        },
      ),
      s(
        'ph-outbound',
        'assess',
        'comms',
        'Check for phishing sent from the account to patients or partners and warn them.',
      ),
      s(
        'ph-phi',
        'assess',
        'scribe',
        'List PHI in the accessed items and count affected patients by state.',
        { hipaa: true },
      ),
      s(
        'ph-train',
        'recover',
        'comms',
        'Targeted training for the user, without blame. Report the lure to the security awareness program.',
      ),
      s(
        'ph-breach',
        'notify',
        'ic',
        'Complete the four-factor breach assessment and sign the determination.',
        { hipaa: true },
      ),
    ],
  },
};

export interface RunbookProgress {
  total: number;
  done: number;
  skipped: number;
  open: number;
  pct: number;
  byPhase: Record<Phase, { total: number; closed: number }>;
  /** HIPAA-relevant steps still open. */
  hipaaOpen: number;
}

/** Progress counts a step as closed when done or skipped as not applicable. */
export function progress(type: IncidentType, incidentId: string, checks: RunbookCheck[]): RunbookProgress {
  const rb = RUNBOOKS[type];
  const state = new Map(checks.filter((c) => c.incidentId === incidentId).map((c) => [c.stepId, c.state]));
  const byPhase = {
    contain: { total: 0, closed: 0 },
    assess: { total: 0, closed: 0 },
    recover: { total: 0, closed: 0 },
    notify: { total: 0, closed: 0 },
  };
  let done = 0;
  let skipped = 0;
  let hipaaOpen = 0;
  for (const step of rb.steps) {
    const st = state.get(step.id) ?? 'open';
    byPhase[step.phase].total++;
    if (st === 'done') done++;
    if (st === 'skipped') skipped++;
    if (st !== 'open') byPhase[step.phase].closed++;
    else if (step.hipaa) hipaaOpen++;
  }
  const total = rb.steps.length;
  return {
    total,
    done,
    skipped,
    open: total - done - skipped,
    pct: Math.floor(((done + skipped) / total) * 100),
    byPhase,
    hipaaOpen,
  };
}

export function checkId(incidentId: string, stepId: string): string {
  return `${incidentId}:${stepId}`;
}

export function findStep(stepId: string): Step | undefined {
  for (const rb of Object.values(RUNBOOKS)) {
    const st = rb.steps.find((x) => x.id === stepId);
    if (st) return st;
  }
  return undefined;
}
