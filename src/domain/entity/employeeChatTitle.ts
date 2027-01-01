export const EMPLOYEE_CHAT_TITLE_MAX_LENGTH = 80;

export function employeeChatTitleOf(text: string): string {
  const firstLine = text.split("\n")[0] ?? "";
  return Array.from(firstLine.trim())
    .slice(0, EMPLOYEE_CHAT_TITLE_MAX_LENGTH)
    .join("");
}
