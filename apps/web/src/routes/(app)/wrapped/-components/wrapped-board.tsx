import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { IoCopy, IoDownload } from "react-icons/io5";
import { useSelector } from "@tanstack/react-store";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "#/components/ui/button.tsx";
import { Label } from "#/components/ui/label.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { toast } from "#/components/ui/toast.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { qaraAqsha } from "@aqmoney/core/lib/device-preferences.ts";
import { appName } from "#/lib/document-title.ts";
import { downloadFile } from "#/lib/download.ts";
import { formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { ratio } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { boardBlob, boardSize, drawBoard } from "../-lib/board-image.ts";
import type { Board, BoardTile } from "../-lib/board-image.ts";
import { posterOf } from "../-lib/posters.ts";
import { mondayFirst } from "../-lib/wrapped.ts";
import type { CardOf, WrappedCard, YearWrapped } from "../-lib/wrapped.ts";
import { monthName, useWriteMoney, weekdayName } from "./wrapped-cards.tsx";

// The end of Year Wrapped: every finding as a tile of one board, which is itself the picture to
// save or copy. It is drawn in this browser and nothing is uploaded.

const HIDDEN = "••••";

const failed = () => toast.add({ title: m.wrapped_save_failed(), type: "error" });

const cardOf = <K extends WrappedCard["kind"]>(wrapped: YearWrapped, kind: K) =>
  wrapped.cards.find((card): card is CardOf<K> => card.kind === kind);

export function BoardCard({ wrapped, ledger }: { wrapped: YearWrapped; ledger: Ledger }) {
  const locale = useSelector(localeAtom);
  const inverted = useSelector(qaraAqsha.atom);
  const write = useWriteMoney(ledger);
  const tall = useMediaQuery("(max-width: 1023px)");
  const [hideAmounts, setHideAmounts] = useState(false);
  const switchId = useId();
  const canvas = useRef<HTMLCanvasElement>(null);
  const months = cardOf(wrapped, "months");

  const amount = (value: Money, signed = false) =>
    hideAmounts ? HIDDEN : write(value, { whole: true, signed });
  const tileOf = (card: WrappedCard): BoardTile | null => {
    const poster = posterOf(card);
    switch (card.kind) {
      case "total": {
        const share = ratio(card.kept, card.income);
        return share !== null && share >= 0
          ? { poster, value: formatPercent(share, locale), label: m.wrapped_kept_share() }
          : {
              poster,
              value: amount({ ...card.kept, units: Math.abs(card.kept.units) }),
              label: m.wrapped_over_income(),
            };
      }
      case "category":
        return {
          poster,
          value: card.tag.title,
          label: m.wrapped_of_spending({ share: formatPercent(card.share, locale) }),
        };
      case "payee":
        return { poster, value: card.payee, label: `${m.wrapped_visits()}: ${card.visits}` };
      case "purchase":
        return {
          poster,
          value: amount(card.purchase.value),
          label: m.wrapped_purchase(),
        };
      case "habits":
        return {
          poster,
          value: weekdayName(card.weekday, locale),
          label: m.wrapped_weekday(),
          art: {
            kind: "days",
            days: card.days.map((day) => day.purchases),
            offset: mondayFirst(card.days[0]?.date ?? card.weekday),
            row: mondayFirst(card.weekday),
          },
        };
      case "worth":
        return {
          poster,
          value: amount(card.change, true),
          label: m.block_net_worth(),
          art: { kind: "line", values: card.path.map((money) => money.units) },
        };
      // `months` is the large tile, and what `bloom` counts is told by it and the first one
      case "bloom":
      case "months":
        return null;
    }
  };
  const board: Board = {
    name: appName(inverted),
    title: m.wrapped_title({ year: String(wrapped.year) }),
    hero: months && {
      label: m.wrapped_busiest(),
      value: monthName(months.busiest.month, locale, "long"),
      note: `${m.wrapped_spent()} ${amount(months.busiest.total)}`,
      months: months.all.map(({ month, total }) => ({
        name: monthName(month, locale, "initial"),
        value: total.units,
      })),
    },
    tiles: wrapped.cards.map(tileOf).filter((tile) => tile !== null),
  };
  const save = async () => {
    try {
      if (canvas.current) {
        downloadFile(`aqmoney-${wrapped.year}.png`, await boardBlob(canvas.current), "image/png");
      }
    } catch {
      failed();
    }
  };
  const copy = async () => {
    try {
      if (canvas.current) {
        // the promise itself: Safari takes the picture only from within the press
        const image = new ClipboardItem({ "image/png": boardBlob(canvas.current) });
        await navigator.clipboard.write([image]);
        toast.add({ title: m.token_copied(), type: "success" });
      }
    } catch {
      failed();
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-4 px-5 pt-2 sm:px-10 sm:pt-8 lg:gap-6">
      <DialogPrimitive.Title className="w-full max-w-5xl type-poster text-(length:--board-title) [--board-title:clamp(26px,3vw,40px)]">
        {m.wrapped_say_summary()}
      </DialogPrimitive.Title>
      <div className="flex min-h-0 w-full flex-1 items-center justify-center">
        <Picture ref={canvas} board={board} tall={tall} />
      </div>
      <div className="flex w-full max-w-5xl flex-wrap items-center justify-between gap-3">
        <Label htmlFor={switchId} className="flex items-center gap-3">
          <Switch id={switchId} checked={hideAmounts} onCheckedChange={setHideAmounts} />
          {m.wrapped_hide_amounts()}
        </Label>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => void copy()}>
            <IoCopy data-icon="inline-start" />
            {m.wrapped_copy_image()}
          </Button>
          <Button onClick={() => void save()}>
            <IoDownload data-icon="inline-start" />
            {m.wrapped_save_image()}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** The board, drawn at the size it is saved in. */
function Picture({
  ref,
  board,
  tall,
}: {
  ref: React.RefObject<HTMLCanvasElement | null>;
  board: Board;
  tall: boolean;
}) {
  useEffect(() => {
    if (ref.current) {
      void drawBoard(ref.current, board, { tall });
    }
  }, [ref, board, tall]);
  return (
    <canvas
      ref={ref}
      {...boardSize(tall)}
      role="img"
      aria-label={[
        board.title,
        ...(board.hero ? [`${board.hero.label}: ${board.hero.value}`] : []),
        ...board.tiles.map(({ value, label }) => `${label}: ${value}`),
      ].join(". ")}
      className="max-h-full max-w-full animate-in rounded-[2.75%] shadow-2xl duration-500 fade-in-0 zoom-in-95 motion-reduce:animate-none"
    />
  );
}
