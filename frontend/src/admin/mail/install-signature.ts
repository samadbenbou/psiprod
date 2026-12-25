import { api } from "../../lib/api";
import { uploadSignature, type SignaturePerson } from "../../lib/signature-art";

type Team = { address: string; people: (Pick<SignaturePerson, "name" | "title" | "phone" | "photo"> & { id: number })[]; mailboxes: { id: number; email: string; owner: number }[] };

/**
 * Puts the PSIPROD signature in a mailbox that was just created. `userId`: its owner, when known.
 * Not blocking: without it, the webmail makes the signature when the mailbox is opened.
 */
export async function installSignature(accountId: number, userId?: number): Promise<boolean> {
  try {
    const team = await api<Team>("admin/mail-accounts/signatures");
    const box = team.mailboxes.find((m) => m.id === accountId);
    const person = team.people.find((p) => p.id === (userId ?? box?.owner));
    if (!box || !person) return false;
    const pieces = await uploadSignature({ ...person, email: box.email, address: team.address }, "admin/mail-accounts/signatures/piece");
    await api("admin/mail-accounts/signatures", { method: "POST", json: { account_id: box.id, user_id: person.id, pieces } });
    return true;
  } catch {
    return false;
  }
}
