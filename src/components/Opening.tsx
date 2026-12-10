import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import StarField from "./StarField";
import { INTRO } from "../constants/intro";
import { playOpeningSound } from "../lib/openingSound";

interface OpeningProps {
  onOpen: () => void;
}

type OpeningPhase = "sealed" | "flap" | "letter" | "message" | "done";

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

/**
 * オープニング。封筒は勝手に開かない。
 * 「招待状をひらく」（または封筒そのもの）をタップして初めて開封演出が始まり、
 * ゆったりした緩急で便箋が出て、メッセージと本編への入口が現れる。
 * 同一タブ内の再訪（sessionStorage フラグあり）では、タップでそのまま本編へ進む。
 */
export default function Opening({ onOpen }: OpeningProps) {
  const [phase, setPhase] = useState<OpeningPhase>("sealed");
  const [entered, setEntered] = useState(false);
  const [anticipating, setAnticipating] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isShortMode, setIsShortMode] = useState(false);

  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const disposedRef = useRef(false);
  const hasOpenedRef = useRef(false);

  const SESSION_STORAGE_KEY = "disney-invitation:v1:opening-done";

  // OSのモーション設定と再訪フラグを確認し、封筒を静かに登場させる
  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = () => setReducedMotion(mediaQuery.matches);
    updateMotionPreference();
    mediaQuery.addEventListener("change", updateMotionPreference);

    try {
      setIsShortMode(window.sessionStorage.getItem(SESSION_STORAGE_KEY) === "1");
    } catch {
      /* sessionStorage アクセス失敗時は通常モードとして扱う */
    }

    const t = setTimeout(() => setEntered(true), 60);
    return () => {
      mediaQuery.removeEventListener("change", updateMotionPreference);
      clearTimeout(t);
    };
  }, []);

  // アンマウント時の非同期処理を停止
  useEffect(() => {
    disposedRef.current = false;
    return () => {
      disposedRef.current = true;
      timersRef.current.forEach(clearTimeout);
      timersRef.current = [];
    };
  }, []);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  }, []);

  const schedule = useCallback((callback: () => void, delay: number) => {
    const timer = setTimeout(() => {
      timersRef.current = timersRef.current.filter((current) => current !== timer);
      if (disposedRef.current || hasOpenedRef.current) return;
      callback();
    }, delay);
    timersRef.current.push(timer);
  }, []);

  const saveOpeningDone = useCallback(() => {
    try {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, "1");
    } catch {
      /* sessionStorage アクセス失敗時も通常のオープニング操作を継続 */
    }
  }, []);

  // 本編への遷移は必ず一度だけ実行
  const proceed = useCallback(() => {
    if (disposedRef.current || hasOpenedRef.current) return;
    hasOpenedRef.current = true;
    clearTimers();
    setPhase("done");
    saveOpeningDone();
    onOpen();
  }, [clearTimers, onOpen, saveOpeningDone]);

  // 封蝋が割れる瞬間に散る光の粒（決定的な配置で毎回同じ見え方にする）
  const burstParticles = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => {
        const angle = (i / 16) * Math.PI * 2 + (i % 3) * 0.22;
        const dist = 46 + ((i * 37) % 44);
        return {
          dx: `${Math.round(Math.cos(angle) * dist)}px`,
          dy: `${Math.round(Math.sin(angle) * dist * 0.72 - 14)}px`,
          delay: `${(i % 5) * 36}ms`,
          size: 4 + (i % 3),
        };
      }),
    [],
  );

  // 開封開始: タップで初めて演出が動き出す
  const startOpening = useCallback(() => {
    if (phase !== "sealed") return;
    playOpeningSound();
    if (isShortMode) {
      proceed();
      return;
    }
    if (reducedMotion) {
      setPhase("message");
      return;
    }
    // 予備動作: フラップが開く前に封筒がわずかに沈む（50ms開始・150ms）
    schedule(() => setAnticipating(true), 50);
    schedule(() => {
      setAnticipating(false);
      setPhase("flap");
    }, 200);
    schedule(() => setPhase("letter"), 1450);
    schedule(() => setPhase("message"), 2700);
  }, [phase, isShortMode, reducedMotion, proceed, schedule]);

  if (phase === "done") return null;

  const isFlapOpen = phase === "flap" || phase === "letter" || phase === "message";
  const isLetterOut = phase === "letter" || phase === "message";
  const showSkip = phase === "flap" || phase === "letter";

  const fadeStyle = (
    visible: boolean,
    translateY = 14,
    delayMs = 0,
  ): React.CSSProperties => {
    if (reducedMotion) {
      return { opacity: visible ? 1 : 0, transform: "none", transition: "none" };
    }
    return {
      opacity: visible ? 1 : 0,
      transform: visible ? "translateY(0)" : `translateY(${translateY}px)`,
      transition: `opacity 1100ms ${EASE} ${delayMs}ms, transform 1100ms ${EASE} ${delayMs}ms`,
    };
  };

  return (
    <>
      <StarField />

      <main className="opening layer-content">
        {/* Skipは開封演出中のみ表示 */}
        {showSkip && (
          <button type="button" className="opening__skip" onClick={proceed}>
            {INTRO.skipLabel}
          </button>
        )}

        <div className="opening__content">
          {/* 封筒ステージ（封筒そのものもタップで開封できる） */}
          <div
            className={`opening__stage${phase === "sealed" ? " opening__stage--sealed" : ""}${anticipating ? " opening__stage--anticipating" : ""}`}
            aria-hidden="true"
            style={fadeStyle(entered, 24, 160)}
            onClick={startOpening}
          >
            <div
              className="opening__envelope"
              style={{
                transform: anticipating
                  ? "translateY(2px) rotateX(-5deg)"
                  : "translateY(0) rotateX(0deg)",
                transformOrigin: "50% 100%",
                transition: reducedMotion ? "none" : `transform 150ms ${EASE}`,
              }}
            >
              {/* 封筒の背景・背面 */}
              <div className="opening__envelope-back" />

              {/* 便箋 */}
              <div
                className="opening__letter"
                style={{
                  bottom: isLetterOut ? "36%" : "6%",
                  transform: isLetterOut ? "translateY(-8px)" : "translateY(0)",
                  transition: reducedMotion
                    ? "none"
                    : `bottom 1300ms ${EASE}, transform 1300ms ${EASE}`,
                }}
              >
                <div className="opening__letter-border">
                  <span className="opening__letter-text">A Special Invitation</span>
                  <div className="opening__letter-line" />
                </div>
              </div>

              {/* 封筒の前面ポケット */}
              <div className="opening__envelope-pocket" />

              {/* フラップ（蓋） */}
              <div
                className="opening__envelope-flap"
                style={{
                  transform: isFlapOpen ? "rotateX(180deg)" : "rotateX(0deg)",
                  transition: reducedMotion ? "none" : `transform 1100ms ${EASE}`,
                }}
              />

              {/* 封蝋（シーリングスタンプ） */}
              <div
                className="opening__seal"
                style={{
                  opacity: isFlapOpen ? 0 : 1,
                  transform: isFlapOpen
                    ? "translate(-50%, -50%) scale(0.7)"
                    : "translate(-50%, -50%) scale(1)",
                  transition: reducedMotion
                    ? "none"
                    : `opacity 500ms ease, transform 650ms ${EASE}`,
                  pointerEvents: "none",
                }}
              >
                <div className="opening__seal-emblem">
                  <span className="opening__seal-initial">D</span>
                </div>
              </div>

              {/* 封蝋が割れる瞬間の光の粒 */}
              {isFlapOpen && !reducedMotion && (
                <div className="opening__burst" aria-hidden="true">
                  {burstParticles.map((p, i) => (
                    <span
                      key={i}
                      className="opening__burst-particle"
                      style={
                        {
                          "--dx": p.dx,
                          "--dy": p.dy,
                          animationDelay: p.delay,
                          width: p.size,
                          height: p.size,
                        } as React.CSSProperties
                      }
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* オーナメント */}
          <div
            className="ornament opening__ornament"
            style={fadeStyle(entered, 8, 0)}
            aria-hidden="true"
          >
            <span className="ornament__gem" />
          </div>

          {/* 英字ラベル */}
          <p className="latin-label opening__label" style={fadeStyle(entered, 10, 80)}>
            {INTRO.label}
          </p>

          {/* 日本語タイトル（開封後に現れる） */}
          <h1 className="opening__title gold-text" style={fadeStyle(phase === "message", 12, 320)}>
            {INTRO.title}
          </h1>

          {/* 開封前: 招待状をひらく / 開封後: メッセージと本編への入口 */}
          <div className="opening__message-area" aria-live="polite">
            {phase === "sealed" && (
              <div style={fadeStyle(entered, 16, 480)}>
                <button
                  type="button"
                  className="btn btn--gold opening__cta"
                  onClick={startOpening}
                >
                  {INTRO.buttonLabel}
                </button>
                <p className="opening__hint">封筒をタップしても開けます</p>
              </div>
            )}

            {phase === "message" && (
              <div style={fadeStyle(true, 16, 480)}>
                <p className="opening__lead">{INTRO.lead}</p>
                <button
                  type="button"
                  className="btn btn--gold opening__cta"
                  onClick={proceed}
                >
                  {INTRO.enterLabel}
                </button>
              </div>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
