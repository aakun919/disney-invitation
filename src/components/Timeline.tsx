import { useEffect, useMemo, useRef, useState } from "react";
import type { ScheduleItem } from "../types";
import { CATEGORY_LABEL } from "../data/categories";
import { isItemRevealed, jstNowMinutes, jstToday, parseTimeToMinutes } from "../lib/trip";
import { useStoredFlags } from "../hooks/useStoredFlags";
import CheckItem from "./CheckItem";
import FavoriteButton from "./FavoriteButton";

interface TimelineProps {
  items: ScheduleItem[];
  dayLabel?: string;
  /** このタイムラインの日付（"YYYY-MM-DD"）。当日モード（B1）の判定に使う */
  dateISO?: string;
  /** D2: true の間はお気に入りに登録した予定だけを表示する */
  favoritesOnly?: boolean;
}

const STATUS_LABEL: Partial<Record<ScheduleItem["status"], string>> = {
  tentative: "調整中",
  confirmed: "確定",
};

type NowState = "past" | "now" | "upcoming";

/**
 * 日付ごとのタイムライン。
 * - 時刻・タイトル・説明・カテゴリーチップを縦列表示
 * - 確定度（調整中／確定）をステータスチップで明示する。sample は制作段階のため表示しない
 * - B1 当日モード: その日が当日（JST）の場合、現在時刻に当たる予定を「ただいま」で示し、
 *   過ぎた予定は静かに沈ませる（1分ごとに再評価）
 * - B2: 説明文がある予定は「詳しく見る」で展開できる
 * - .reveal クラスでスクロール連動フェードイン（base.css で定義済み）
 * - S10: 読み進めるほど時間軸の金の線が伸びる（--tl-progress）
 * - S16: カードは奥から起き上がるフリップインで登場する
 */
export default function Timeline({ items, dayLabel, dateISO, favoritesOnly }: TimelineProps) {
  // D2: お気に入り絞り込み（保存値の購読。OFF の間は全件そのまま）
  const itemIds = useMemo(() => items.map((i) => i.id), [items]);
  const favFlags = useStoredFlags("favorite", itemIds);
  const visibleItems = useMemo(
    () => (favoritesOnly ? items.filter((i) => favFlags[i.id]) : items),
    [favoritesOnly, items, favFlags]
  );

  const isToday = dateISO !== undefined && dateISO === jstToday();
  const [nowMin, setNowMin] = useState<number>(() => jstNowMinutes());

  // アトラクションは直前まで雲で隠す。?unmask=1 は確認用の全公開スイッチ
  const unmask = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get("unmask") === "1";
    } catch {
      return false;
    }
  }, []);
  const isMasked = (item: ScheduleItem): boolean =>
    item.category === "attraction" &&
    !unmask &&
    !isItemRevealed(dateISO, item.time, jstToday(), nowMin);

  useEffect(() => {
    if (!isToday) return;
    const t = window.setInterval(() => setNowMin(jstNowMinutes()), 60_000);
    return () => window.clearInterval(t);
  }, [isToday]);

  const ranges = useMemo(() => {
    return visibleItems.map((item, i) => {
      const start = parseTimeToMinutes(item.time);
      const explicitEnd = item.endTime ? parseTimeToMinutes(item.endTime) : null;
      const nextStart =
        i + 1 < visibleItems.length ? parseTimeToMinutes(visibleItems[i + 1].time) : null;
      const end = explicitEnd ?? nextStart ?? (start !== null ? start + 60 : null);
      return { start, end };
    });
  }, [visibleItems]);

  // 「ただいま」は重なりがあっても1件だけ（開始が最も遅い＝最も具体的な予定を優先）
  const nowIndex = useMemo(() => {
    if (!isToday) return -1;
    let idx = -1;
    ranges.forEach(({ start, end }, i) => {
      if (start !== null && end !== null && nowMin >= start && nowMin < end) idx = i;
    });
    return idx;
  }, [isToday, ranges, nowMin]);

  // S10: スクロール量に応じて金の線を伸ばす（装飾のみ。当日モードの意味は変えない）
  const sectionRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.style.setProperty("--tl-progress", "1");
      return;
    }
    let raf = 0;
    const update = () => {
      raf = 0;
      const rect = el.getBoundingClientRect();
      const p = (window.innerHeight * 0.78 - rect.top) / Math.max(rect.height, 1);
      el.style.setProperty("--tl-progress", String(Math.min(1, Math.max(0, p))));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [visibleItems.length]);

  const stateOf = (index: number): NowState | null => {
    if (!isToday) return null;
    const { start, end } = ranges[index];
    if (start === null || end === null) return null;
    if (index === nowIndex) return "now";
    if (nowMin >= end) return "past";
    if (nowMin >= start) return null; // 進行中だが、より具体的な予定が「ただいま」
    return "upcoming";
  };

  return (
    <section className="timeline" aria-label={dayLabel ?? undefined} ref={sectionRef}>
      <h2 className="timeline__day-label">{dayLabel}</h2>
      {visibleItems.map((item, i) => (
        <TimelineCard
          key={item.id}
          item={item}
          index={i}
          nowState={stateOf(i)}
          masked={isMasked(item)}
        />
      ))}
      {favoritesOnly && visibleItems.length === 0 && (
        <p className="timeline__empty">この日のお気に入りは、まだありません。</p>
      )}
    </section>
  );
}

function TimelineCard({
  item,
  index,
  nowState,
  masked,
}: {
  item: ScheduleItem;
  index: number;
  nowState: NowState | null;
  masked: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const hasDescription = item.description.trim().length > 0;

  const className = [
    "timeline__item",
    "reveal",
    "reveal--flip",
    nowState === "now" ? "timeline__item--now" : "",
    nowState === "past" ? "timeline__item--past" : "",
    masked ? "timeline__item--masked" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <article
      className={className}
      style={{ "--reveal-delay": `${(index % 3) * 80}ms` } as React.CSSProperties}
    >
      <time
        className={`timeline__time${item.status === "confirmed" ? " timeline__time--confirmed" : ""}`}
        dateTime={item.time}
      >
        {item.time}
        {item.endTime ? ` – ${item.endTime}` : ""}
      </time>
      <div className="timeline__body">
        {masked ? (
          <>
            <h4 className="timeline__title timeline__title--masked">？？？</h4>
            <p className="timeline__masked-note">当日のお楽しみ</p>
          </>
        ) : (
          <>
            <h4 className="timeline__title">{item.title}</h4>
            {item.location && <p className="timeline__location">{item.location}</p>}
          </>
        )}
        {!masked && hasDescription && (
          <>
            <div
              className={`timeline__desc-wrap${expanded ? " is-open" : ""}`}
              aria-hidden={!expanded}
            >
              <div className="timeline__desc-inner">
                <p className="timeline__desc">{item.description}</p>
              </div>
            </div>
            <button
              type="button"
              className="timeline__more"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? "閉じる" : "詳しく見る"}
              <span className="timeline__more-mark" aria-hidden="true">
                {expanded ? "−" : "+"}
              </span>
            </button>
          </>
        )}
        <div className="timeline__chips">
          <span className={`chip chip--${item.category}`}>
            {CATEGORY_LABEL[item.category]}
          </span>
          {STATUS_LABEL[item.status] && (
            <span className={`chip chip--status-${item.status}`}>
              {STATUS_LABEL[item.status]}
            </span>
          )}
          {nowState === "now" && <span className="chip chip--now">ただいま</span>}
        </div>
        {!masked && (
          <div className="timeline__actions">
            <CheckItem item={item} />
            <FavoriteButton id={item.id} label={item.title} />
          </div>
        )}
        {masked && (
          <div className="timeline__cloud" aria-hidden="true">
            <span className="timeline__cloud-blob timeline__cloud-blob--a" />
            <span className="timeline__cloud-blob timeline__cloud-blob--b" />
            <span className="timeline__cloud-blob timeline__cloud-blob--c" />
          </div>
        )}
      </div>
    </article>
  );
}
