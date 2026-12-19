/** One child's approval-email outcome, as the camp endpoints report it. */
export type EmailOutcome = { name: string; message: string };

/** The bulk decision returns "Name: message" strings; the name never contains ": ", the message may. */
export function parseNamedMessages(messages: string[]): EmailOutcome[] {
  return messages.map((m) => {
    const i = m.indexOf(": ");
    return i < 0 ? { name: "", message: m } : { name: m.slice(0, i), message: m.slice(i + 2) };
  });
}

const isSent = (message: string) => message.startsWith("Approval email sent");

const names = (list: string[], show: number) =>
  list.length <= show ? list.join(", ") : `${list.slice(0, show).join(", ")} and ${list.length - show} more`;

/** One line per distinct outcome instead of one per child: a reason shared by 24 children is said once, with their names. */
export function summariseEmailOutcomes(outcomes: EmailOutcome[], show = 6): string[] {
  const lines: string[] = [];
  const sent = outcomes.filter((o) => isSent(o.message));
  if (sent.length) lines.push(`Approval email sent for ${sent.length} ${sent.length === 1 ? "child" : "children"}.`);
  const groups = new Map<string, string[]>();
  for (const o of outcomes.filter((o) => !isSent(o.message))) groups.set(o.message, [...(groups.get(o.message) ?? []), o.name]);
  for (const [message, who] of groups)
    lines.push(`Not emailed for ${who.length} ${who.length === 1 ? "child" : "children"} (${names(who.filter(Boolean), show)}). ${message}`);
  return lines;
}
