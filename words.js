import { items } from "./goods.js?v=56cff4d032f9";

// What the codes on the server are called here.
const pick = (table) => (code) => table[code] ?? code;

export const reason = pick({
  low_accuracy: "定位不夠準",
  out_of_range: "離地點太遠",
  unknown_place: "找不到這個地點",
  rate_limited: "打卡太頻繁",
  simulated_location: "疑似假定位",
  too_fast: "移動太快",
  too_fast_no_hsr: "移動太快（不在高鐵上）",
  too_smooth: "定位太規律，疑似造假",
  clock_ahead: "手機時間太快",
  low_trust: "信任分數太低",
  attest_failed: "裝置驗證沒過",
  attest_missing: "沒有裝置驗證",
  attest_unavailable: "裝置驗證暫時不能用",
  attest_penalty: "裝置驗證沒過，扣信任分數",
  expired: "打卡太晚送到",
});
export const verdict = pick({ accepted: "成功", rejected: "沒過", pending: "待確認" });
export const placement = pick({
  rail_folder: "車票夾橫幅",
  rail_line: "路線頁橫幅",
  friend_progress: "好友進度橫幅",
  place_book: "收藏夾橫幅",
  journey_list: "行程橫幅",
  gold_ticket: "金色車票",
  draw_again: "再抽一次",
  collection_tip: "收集提示",
  walking_radar: "散步雷達",
  stamp_silhouette: "章的剪影",
  daily_gift: "每日禮物",
  streak_rescue: "補救連續天數",
  fragments: "拿印花",
  pet_snack: "寵物點心",
  plant_water: "遠方澆水",
  telescope: "望遠鏡",
  lantern: "提燈",
  interstitial: "全螢幕（預先載入）",
  interstitial_stamp: "全螢幕（打卡後）",
  interstitial_collection: "全螢幕（收藏夾）",
  interstitial_exploration: "全螢幕（探索後）",
});
export const moderation = pick({
  visible: "正常",
  pending: "暱稱暫時隱藏，等複核",
  cleared: "複核通過",
  reset: "暱稱被清空，等玩家重取",
});
export const signIn = pick({ anonymous: "沒登入", apple: "Apple", google: "Google", email: "Email" });
export const action = pick({
  review: "處理檢舉",
  exclude_player: "設定自己人",
  reset_nickname: "清空暱稱",
  give_shells: "調整貝殼",
  give_coins: "調整印花",
  send_mail: "寄信送印花",
  review_fragments: "處理太多的碎片",
  save_event: "修改活動",
  save_draws: "修改抽獎機率",
  save_coupon: "儲存優惠券",
  save_maintenance: "維護設定",
});
const pets = {
  ragdoll: "布偶貓",
  corgi: "柯基",
  capybara: "水豚",
};
const goods = {
  telescope: "望遠鏡 1 小時",
  lantern: "提燈 1 小時",
  support: "後台調整",
  snack: "寵物點心",
  mail: "信箱領取",
};
export function good(code) {
  if (code.startsWith("seed:")) return `種子 ${code.slice(5)}`;
  if (code.startsWith("pet:")) return pets[code.slice(4)] ?? code;
  const pack = code.match(/shells\.(\d+)$/);
  return pack ? `儲值 ${pack[1]} 貝殼` : goods[code] ?? items[code] ?? code;
}
export const ledger = pick({ topup: "儲值", refund: "退款", purchase: "購買", gift: "後台調整" });
export const coin = pick({
  checkin: "打卡",
  task: "完成任務",
  level: "升級",
  duplicate: "重複的道具",
  plant: "種出植物",
  ad: "看廣告",
  convert: "碎片換印花",
  draw: "抽獎",
  purchase: "購買",
  gift: "後台調整",
});
/** Prices in Taiwan. Other countries pay close to it. */
export const packPrice = { 30: 30, 95: 90, 185: 170, 370: 330, 1150: 990 };
export const job = pick({
  "stationfog-achievement-backfill": "補發成就",
  "stationfog-achievement-counts": "成就人數",
  "stationfog-admin-log": "清掉一年前的後台紀錄",
  "stationfog-coupon-pin-failures": "清掉優惠券錯誤代碼",
  "stationfog-data-retention": "清掉過期資料",
  "stationfog-master-refresh": "更新站長",
  "stationfog-nickname-notices": "檢舉通知",
  "stationfog-nickname-retention": "清掉舊檢舉",
  "stationfog-place-comment-review-holds": "心得複核期限",
  "stationfog-player-scores": "排行榜",
  "stationfog-push-send": "送出推播",
  "stationfog-rail-observation-retention": "清掉舊時刻紀錄",
  "stationfog-rail-timetable-refresh": "更新火車時刻",
  "stationfog-rail-timetable-refresh-alert": "火車時刻過期提醒",
  "stationfog-rail-timetable-retention": "清掉舊時刻表",
  "stationfog-rail-timetable-shadow": "比對火車時刻",
  "stationfog-room-note-reports": "清掉舊留言檢舉",
  "stationfog-stamp-owners": "章的擁有人數",
  "stationfog-player-devices": "清掉舊手機型號",
  "stationfog-mails": "清掉舊信件",
});
/** Apple's codes, from Xcode's `simctl list devicetypes`. Others show as they are. */
const phoneNames = pick({
  "iPhone19,4": "iPhone Duo",
  "iPhone19,3": "iPhone 18 Pro Max",
  "iPhone19,2": "iPhone 18 Pro",
  "iPhone18,5": "iPhone 17e",
  "iPhone18,4": "iPhone Air",
  "iPhone18,3": "iPhone 17",
  "iPhone18,2": "iPhone 17 Pro Max",
  "iPhone18,1": "iPhone 17 Pro",
  "iPhone17,5": "iPhone 16e",
  "iPhone17,4": "iPhone 16 Plus",
  "iPhone17,3": "iPhone 16",
  "iPhone17,2": "iPhone 16 Pro Max",
  "iPhone17,1": "iPhone 16 Pro",
  "iPhone16,2": "iPhone 15 Pro Max",
  "iPhone16,1": "iPhone 15 Pro",
  "iPhone15,5": "iPhone 15 Plus",
  "iPhone15,4": "iPhone 15",
  "iPhone15,3": "iPhone 14 Pro Max",
  "iPhone15,2": "iPhone 14 Pro",
  "iPhone14,8": "iPhone 14 Plus",
  "iPhone14,7": "iPhone 14",
  "iPhone14,6": "iPhone SE 3",
  "iPhone14,5": "iPhone 13",
  "iPhone14,4": "iPhone 13 mini",
  "iPhone14,3": "iPhone 13 Pro Max",
  "iPhone14,2": "iPhone 13 Pro",
  "iPhone13,4": "iPhone 12 Pro Max",
  "iPhone13,3": "iPhone 12 Pro",
  "iPhone13,2": "iPhone 12",
  "iPhone13,1": "iPhone 12 mini",
  "iPhone12,8": "iPhone SE 2",
  "iPhone12,5": "iPhone 11 Pro Max",
  "iPhone12,3": "iPhone 11 Pro",
  "iPhone12,1": "iPhone 11",
  "iPhone11,8": "iPhone XR",
  "iPhone11,4": "iPhone XS Max",
  "iPhone11,2": "iPhone XS",
});
/** iPhone99 codes are on no iPhone that is sold. Other developers see them too and
 * believe they are Apple's own test devices; Apple has not said so. */
export const phone = (code) =>
  /^iPhone99,/.test(code) ? `可能是 Apple 內部裝置（${code}）` : phoneNames(code);
