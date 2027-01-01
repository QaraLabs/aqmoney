import { IoCloudOffline, IoDownload, IoEyeOff, IoServer } from "react-icons/io5";

import { IconChip } from "#/components/icon-chip.tsx";
import { privacyPage } from "@aqmoney/core/lib/repository.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Column } from "./landing-parts.tsx";

const ANSWERS = [
  {
    icon: IoServer,
    color: "var(--category-2)",
    question: m.landing_answer_data_title,
    answer: m.landing_answer_data_text,
  },
  {
    icon: IoCloudOffline,
    color: "var(--category-1)",
    question: m.landing_answer_offline_title,
    answer: m.landing_answer_offline_text,
  },
  {
    icon: IoEyeOff,
    color: "var(--category-6)",
    question: m.landing_answer_privacy_title,
    answer: m.landing_answer_privacy_text,
    link: { label: m.landing_answer_privacy_link, page: privacyPage },
  },
  {
    icon: IoDownload,
    color: "var(--category-4)",
    question: m.landing_answer_export_title,
    answer: m.landing_answer_export_text,
  },
];

/** What a reader asks about the app itself, each answered in a line or two. */
export function LandingAnswers() {
  return (
    <Column className="grid gap-x-12 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
      {ANSWERS.map(({ icon: Icon, color, question, answer, link }) => (
        <div key={color} className="flex flex-col items-start gap-4">
          <IconChip color={color}>
            <Icon />
          </IconChip>
          <div className="flex flex-col gap-1">
            <h2 className="type-title">{question()}</h2>
            <p className="max-w-[40ch] type-body text-muted-foreground">{answer()}</p>
            {link && (
              <a
                href={link.page()}
                target="_blank"
                rel="noreferrer"
                className="self-start rounded-md type-body underline decoration-muted-foreground underline-offset-4 hover:decoration-current"
              >
                {link.label()}
              </a>
            )}
          </div>
        </div>
      ))}
    </Column>
  );
}
