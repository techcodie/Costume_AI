/**
 * THE JOURNEYS, AS DATA (Update 5, Prompt 15f; Appendix J; D56).
 *
 * Each journey is its steps, in order: who takes the step, what the step is,
 * and the record condition that says it is done. The next step a hub page
 * offers is computed from the record by the server (`GET /v1/next-step`,
 * apps/api/src/routes/next-step.ts) — these are the same steps, named once,
 * so the bar's words and the journeys' words cannot drift apart.
 *
 * Each journey is also an e2e spec in `tests/journeys/`, walked by clicking:
 * a journey that has to type a URL after its first page has found a missing
 * link, and fails there.
 */
export type Who = 'designer' | 'workshop' | 'director' | 'house' | 'cast' | 'freelancer' | 'poster' | 'student';

export interface JourneyStep {
  who: Who;
  /** What a person does at this step, in the journey's words. */
  step: string;
  /** The record condition that says the step is done — read, never stored. */
  done: string;
  /** The next-step key the server computes for it, where a bar offers it. */
  next?: 'upload-script' | 'measure' | 'plan-costumes' | 'send-to-workshop' | 'review-look' | 'record-cost';
}

export interface Journey { key: string; title: string; spec: string; steps: readonly JourneyStep[] }

export const JOURNEYS: readonly Journey[] = [
  {
    key: 'J.1', title: 'Script to screen', spec: 'script-to-screen.spec.ts',
    steps: [
      { who: 'designer', step: 'New production, from the palette', done: 'a production exists' },
      { who: 'designer', step: 'Upload a script; the parser parses it', done: 'the production has a parsed script', next: 'upload-script' },
      { who: 'designer', step: 'Measure <character>; choose the build', done: 'the character has measurements', next: 'measure' },
      { who: 'designer', step: 'Plan <character>’s costumes', done: 'the character has a costume', next: 'plan-costumes' },
      { who: 'designer', step: 'Send to a workshop', done: 'a tailor request names the costume', next: 'send-to-workshop' },
      { who: 'workshop', step: 'Ready for the fitting', done: 'the request is delivered' },
      { who: 'designer', step: 'Review the look', done: 'the look has a review round', next: 'review-look' },
      { who: 'director', step: 'Approve', done: 'the look’s latest round is an approval' },
      { who: 'designer', step: 'Record what it cost', done: 'an invoice is on the costume’s ledger', next: 'record-cost' },
    ],
  },
  {
    key: 'J.2', title: 'A production house decides', spec: 'house-decides.spec.ts',
    steps: [
      { who: 'designer', step: 'Send the proposal', done: 'the proposal is sent' },
      { who: 'house', step: 'Accept, from Needs you', done: 'the proposal is accepted' },
      { who: 'designer', step: 'The activity feed records it', done: 'an activity row says so' },
      { who: 'house', step: 'Approve a look from the portal', done: 'the look reads Approved' },
    ],
  },
  {
    key: 'J.3', title: 'An actor’s own chart', spec: 'cast-chart.spec.ts',
    steps: [
      { who: 'designer', step: 'Invite a cast member for a character', done: 'an invitation exists' },
      { who: 'cast', step: 'Sign up and land in the cast portal', done: 'the cast member is on the production' },
      { who: 'cast', step: 'Share the chart', done: 'a shared chart exists' },
      { who: 'designer', step: 'Copy it in', done: 'the character’s measurements say “Shared by <actor>”' },
    ],
  },
  {
    key: 'J.4', title: 'A workshop’s job', spec: 'workshop-job.spec.ts',
    steps: [
      { who: 'workshop', step: 'Receive a request with its fit card', done: 'the request carries a snapshot' },
      { who: 'workshop', step: 'Quote, then message', done: 'the request is quoted' },
      { who: 'designer', step: 'Change the chest; send the update', done: 'a newer snapshot exists' },
      { who: 'workshop', step: 'Mark delivered', done: 'the request is done' },
    ],
  },
  {
    key: 'J.5', title: 'A freelancer is hired', spec: 'freelancer-hired.spec.ts',
    steps: [
      { who: 'freelancer', step: 'Publish a profile', done: 'a published profile exists' },
      { who: 'poster', step: 'Post a lead', done: 'a published lead exists' },
      { who: 'freelancer', step: 'Find the lead from the palette and apply', done: 'an application exists' },
      { who: 'poster', step: 'Shortlist, then hire', done: 'the application is hired' },
    ],
  },
  {
    key: 'J.6', title: 'A student’s assignment', spec: 'student-assignment.spec.ts',
    steps: [
      { who: 'student', step: 'Open an assignment', done: 'the assignment is open' },
      { who: 'student', step: 'Make a moodboard from it, present it, submit', done: 'a submission exists' },
      { who: 'student', step: 'Feedback appears, linking back to the moodboard', done: 'the submission has feedback' },
    ],
  },
  {
    key: 'J.7', title: 'Money in and out', spec: 'money.spec.ts',
    steps: [
      { who: 'designer', step: 'A budget plan for a costume', done: 'the costume has budget lines' },
      { who: 'designer', step: 'A workshop’s quote, then a purchase order', done: 'an order exists' },
      { who: 'designer', step: 'A paper bill on the ledger', done: 'an invoice is recorded' },
      { who: 'designer', step: 'Its payment voucher prints', done: 'the voucher page reads the invoice' },
    ],
  },
];
