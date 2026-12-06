/**
 * Scripted content for the public demo (/demo) and the welcome-page preview.
 * Nothing here calls the AI: answers are pre-written from the sample text, so the
 * demo is instant and costs no quota. Citations point at passage ids below.
 */

export type DemoPassage = { id: string; text: string };
export type DemoBlock = { label: string; passages: DemoPassage[] };
export type DemoDoc = {
  id: string;
  filename: string;
  pages: number | null;
  summary: string;
  blocks: DemoBlock[];
};

export type DemoCitation = { ref: number; passageId: string; docId: string; locator: string; excerpt: string };
export type DemoAnswer = {
  question: string;
  /** Shown when a follow-up was rewritten into a standalone search. */
  understoodAs?: string;
  answer: string;
  citations: DemoCitation[];
};

export const HANDBOOK: DemoDoc = {
  id: "handbook",
  filename: "northwind-handbook.pdf",
  pages: 3,
  summary:
    "Northwind Robotics' 2026 employee handbook: leave, expenses, remote work and security rules, plus who to contact for each policy.",
  blocks: [
    {
      label: "Page 1",
      passages: [
        {
          id: "h-overview",
          text: "Northwind Robotics was founded in 2014 by Amara Okafor and Lukas Brenner in Tallinn, Estonia. The company designs autonomous warehouse robots, and its flagship product line is the Heron series. Headquarters moved to Rotterdam in 2021 to be closer to European logistics hubs. Policies in this handbook are reviewed every year by people operations together with legal counsel. Where local law grants more generous terms, local law takes precedence.",
        },
      ],
    },
    {
      label: "Page 2",
      passages: [
        {
          id: "h-leave",
          text: "Leave policy. Full-time employees receive 27 days of paid annual leave per calendar year, plus public holidays of their country of employment. Unused leave of up to 5 days may be carried over into the first quarter of the following year; anything beyond that expires on March 31. Parental leave is 20 weeks at full pay for the primary caregiver and 8 weeks for the secondary caregiver.",
        },
        {
          id: "h-expenses",
          text: "Expense reimbursement. Expenses must be submitted within 45 days through the Ledgerly portal. Receipts are mandatory for any single expense above 25 euros. Hotel stays are capped at 180 euros per night in tier-one cities and 120 euros elsewhere. Business-class flights are allowed only for flights longer than 7 hours.",
        },
      ],
    },
    {
      label: "Page 3",
      passages: [
        {
          id: "h-remote",
          text: "Remote work. Employees may work remotely up to 3 days per week. Fully remote arrangements require director approval and a signed remote work agreement. The company provides a one-time home office stipend of 750 euros and a monthly internet allowance of 40 euros.",
        },
        {
          id: "h-security",
          text: "Security rules. All laptops must use full-disk encryption. Passwords must be at least 14 characters. Lost devices must be reported to the security desk within 2 hours. Production database access requires a hardware key and approval from the on-call lead.",
        },
        {
          id: "h-training",
          text: "Training. Every employee has an annual learning budget of 1,200 euros. Engineers must complete the robotics safety certification, internal course RS-101, within their first 60 days.",
        },
      ],
    },
  ],
};

export const CHECKLIST: DemoDoc = {
  id: "checklist",
  filename: "it-onboarding-checklist.docx",
  pages: null,
  summary: "IT's checklist for new starters: what to set up on day one, in the first week, and in the first month.",
  blocks: [
    {
      label: "First day",
      passages: [
        {
          id: "c-day1",
          text: "Collect your laptop from the IT desk and sign the equipment form. Sign in with your temporary password and set a new one straight away. Join the #it-help channel for questions.",
        },
      ],
    },
    {
      label: "First week",
      passages: [
        {
          id: "c-week1",
          text: "Turn on full-disk encryption (IT verifies it remotely by Friday). Enrol your hardware security key at the IT desk; you need it before any production access. Install the VPN client and the password manager, and book your RS-101 safety course slot.",
        },
      ],
    },
    {
      label: "First month",
      passages: [
        {
          id: "c-month1",
          text: "Complete the security awareness module. Review which shared drives your team uses and request access through the service portal.",
        },
      ],
    },
  ],
};

export const DEMO_DOCS = [HANDBOOK, CHECKLIST];

export function passageText(id: string): string {
  for (const doc of DEMO_DOCS) for (const b of doc.blocks) for (const p of b.passages) if (p.id === id) return p.text;
  return "";
}

const cite = (ref: number, docId: string, passageId: string, locator: string): DemoCitation => ({
  ref,
  passageId,
  docId,
  locator,
  excerpt: passageText(passageId),
});

/** Questions about the handbook (step 2). */
export const DOC_QUESTIONS: DemoAnswer[] = [
  {
    question: "How many days of paid leave do I get?",
    answer:
      "Full-time employees get **27 days of paid annual leave** per calendar year, on top of the public holidays of the country they're employed in [1]. Parental leave is separate: 20 weeks at full pay for the primary caregiver and 8 weeks for the secondary caregiver [1].",
    citations: [cite(1, "handbook", "h-leave", "p. 2")],
  },
  {
    question: "What's the hotel limit on business trips?",
    answer:
      "Hotels are capped at **180 euros per night in tier-one cities** and **120 euros elsewhere** [1]. Keep receipts for anything over 25 euros, and submit expenses through the Ledgerly portal within 45 days [1].",
    citations: [cite(1, "handbook", "h-expenses", "p. 2")],
  },
  {
    question: "Can I work from home?",
    answer:
      "Yes, **up to 3 days a week** [1]. Working fully remotely needs director approval and a signed remote work agreement. You also get a one-time 750 euro home office stipend and a 40 euro monthly internet allowance [1].",
    citations: [cite(1, "handbook", "h-remote", "p. 3")],
  },
];

/** Follow-up that only makes sense with the previous answer (step 4). */
export const FOLLOW_UP: DemoAnswer = {
  question: "How many of those can I carry over?",
  understoodAs: "How many unused paid annual leave days can be carried over to next year?",
  answer:
    "Up to **5 unused days** carry over into the first quarter of the next year. Anything beyond that expires on **March 31** [1].",
  citations: [cite(1, "handbook", "h-leave", "p. 2")],
};

/** Workspace question across both documents (step 5). */
export const WORKSPACE_QUESTION: DemoAnswer = {
  question: "What do I need to get done in my first week?",
  answer:
    "Across your onboarding documents, the first week comes down to security setup:\n\n- **Turn on full-disk encryption** on your laptop. IT checks it by Friday [1], and the handbook requires it on every laptop [2].\n- **Enrol your hardware security key** at the IT desk. You'll need it for any production access [1], which also requires the on-call lead's approval [2].\n- **Install the VPN client and password manager** [1].\n- **Book your RS-101 safety course**. Engineers must complete it within their first 60 days [1][3].",
  citations: [
    cite(1, "checklist", "c-week1", "it-onboarding-checklist · First week"),
    cite(2, "handbook", "h-security", "northwind-handbook · p. 3"),
    cite(3, "handbook", "h-training", "northwind-handbook · p. 3"),
  ],
};
