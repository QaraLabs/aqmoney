import { m } from "@aqmoney/core/shared/i18n/messages.js";
import type { EditorProblem } from "@aqmoney/core/transaction-editor/draft.ts";

const messages: Record<EditorProblem, () => string> = {
  "amount-invalid": m.editor_problem_amount_invalid,
  "amount-not-positive": m.editor_problem_amount_not_positive,
  "currency-mismatch": m.editor_problem_currency_mismatch,
  "received-missing": m.editor_problem_received_missing,
  "charged-missing": m.editor_problem_charged_missing,
  "account-missing": m.editor_problem_account_missing,
  "account-not-yours": m.editor_problem_account_not_yours,
  "person-missing": m.editor_problem_person_missing,
  "same-account": m.editor_problem_same_account,
};

export const problemMessage = (problem: EditorProblem): string => messages[problem]();
