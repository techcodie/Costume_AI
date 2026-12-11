/** Students workspace — Register as a student: sir's 10 December form, sent to the studio for approval (0191). */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { StudentRegistrationPage } from '../../../components/students/StudentRegistration';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="students" workspace="students" title={<>Register as a <em>Student</em></>} crumb={session === null ? 'Not signed in' : 'Your enrolment'}>
      {session === null ? <NoSession /> : (
        <div data-testid="streg-page">
          <StudentRegistrationPage />
        </div>
      )}
    </PageShell>
  );
}
