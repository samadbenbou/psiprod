import { SuiteGate } from "../suite/session";
import { Mailbox } from "./Mailbox";
import { disablePush } from "./push";

/** PSIPROD Mail (mail.psiprod.com, or /mail on any domain). */
export default function WebmailApp() {
  return (
    <SuiteGate app="mail" onBeforeLogout={disablePush}>
      <Mailbox />
    </SuiteGate>
  );
}
