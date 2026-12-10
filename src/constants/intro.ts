/**
 * 開幕画面のコピー定義（冒頭文は2026-12-10にユーザー選択で確定）。
 * コピーはこのファイルを一か所だけ差し替えれば変更可能。
 * サプライズ情報（宿泊先・プロポーズなど）は含めない。
 */
export const INTRO = {
  label: "A WONDERFUL EVENING",
  title: "星の夜へのご招待",
  lead:
    "お誕生日おめでとう。いつもありがとうの気持ちを込めて、特別な旅の招待状をお届けします。夜空に星が瞬くころ、物語の扉がひらきます。2027年3月12日、名古屋を出発します。",
  buttonLabel: "招待状をひらく",
  enterLabel: "旅のしおりへ",
  skipLabel: "演出をスキップ",
} as const;

export const OPENING_SESSION_KEY = "invitation_opening_v1";
