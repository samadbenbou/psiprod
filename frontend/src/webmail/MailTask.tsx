import { useEffect, useRef, useState } from "react";
import TaskModal from "../calendar/TaskModal";
import type { Me } from "../calendar/types";
import { useSuite } from "../suite/session";
import { localInput } from "./format";
import { useT } from "./strings";
import type { EmailFull } from "./types";

/** "Add to tasks": the task window of the calendar, filled in from the message, for today. */
export default function MailTask({ email, onClose }: { email: EmailFull; onClose: () => void }) {
  const t = useT();
  const { call, toast } = useSuite();
  const [me, setMe] = useState<Me | null>(null);
  const failed = useRef(() => {});
  failed.current = () => (toast(t("Something went wrong. Please try again."), "err"), onClose());
  useEffect(() => {
    let on = true;
    call<Me>("calendar/me").then((m) => on && setMe(m), () => on && failed.current());
    return () => void (on = false);
  }, [call]);
  if (!me) return null;
  const today = localInput(new Date()).slice(0, 10);
  return (
    <TaskModal
      me={me}
      prefill={{ title: (email.subject || "").replace(/^(\s*(re|fwd?|tr|rép)\s*:\s*)+/i, ""), start: today, end: today, all_day: true, description: t("E-mail from {name}", { name: email.from_name ? `${email.from_name} (${email.from_address})` : email.from_address }), source_message_id: email.id }}
      onClose={onClose}
      onSaved={() => (toast(t("Added to your tasks")), onClose())}
    />
  );
}
