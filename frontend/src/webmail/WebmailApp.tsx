import { SuiteGate } from "../suite/session";
import { Mailbox } from "./Mailbox";

/** PSIPROD Mail (mail.psiprod.com, or /mail on any domain). */
export default function WebmailApp() {
  return (
    <SuiteGate app="mail">
      <Mailbox />
    </SuiteGate>
  );
}
