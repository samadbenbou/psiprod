/** CRM records, as sent by /api/admin/crm (api/_lib/crm.js). */
import type { Tone } from "../biz/calc";

export type Stage = { id: number; key: string; name: string; kind: "open" | "won" | "lost"; probability: number; tone: Tone; sort: number };
export type Person = { id: number; name: string; photo: string };
export type Meta = { stages: Stage[]; people: Person[]; currencies: string[]; fx: Record<string, number>; can_edit_stages: boolean; mail: { ready: boolean; from: string } };

export type NextTask = { id: number; title: string; due_on: string; due_time: string } | null;

export type Deal = {
  id: number;
  title: string;
  contact_id: number | null;
  client_id: number | null;
  stage_id: number;
  kind: Stage["kind"];
  probability: number;
  amount: number;
  currency: string;
  amount_mad: number;
  expected_on: string | null;
  owner_id: number | null;
  owner_name: string | null;
  owner_photo: string | null;
  source: string;
  service: string;
  description: string | null;
  lost_reason: string;
  quote_id: number | null;
  quote_number: string | null;
  quote_status_now: string | null;
  contact_name: string;
  company: string;
  next_task: NextTask;
  stage_at: string;
  closed_at: string | null;
  created_at: string;
};

export type ContactStatus = "lead" | "qualified" | "client" | "inactive";
export type Contact = {
  id: number;
  name: string;
  email: string;
  phone: string;
  company: string;
  job_title: string;
  city: string;
  lang: string;
  source: string;
  status: ContactStatus;
  notes: string | null;
  client_id: number | null;
  client_name: string | null;
  owner_id: number | null;
  owner_name: string | null;
  owner_photo: string | null;
  open_deals: number;
  open_amount: number;
  won_deals: number;
  won_amount: number;
  next_task: NextTask;
  last_at: string;
  created_at: string;
};

export type Activity = {
  id: number;
  type: "note" | "call" | "email" | "whatsapp" | "meeting" | "task" | "stage";
  contact_id: number | null;
  deal_id: number | null;
  title: string;
  body: string | null;
  due_on: string | null;
  due_time: string;
  done_at: string | null;
  assignee_id: number | null;
  assignee_name: string | null;
  user_name: string;
  created_at: string;
  contact_name: string;
  company: string | null;
  phone: string | null;
  email: string | null;
  deal_title: string | null;
};

export type Entry = { key: string; kind: string; at: string; title: string; text: string; to?: string; status?: string; by?: string; amount?: number; currency?: string; activity?: Activity };

export type Company = { client_id: number | null; name: string; contacts: number; people: string[]; city: string; last_at: string; open_deals: number; open_amount: number; won_deals: number; won_amount: number };
