import * as api from "./api.js?v=56cff4d032f9";
import * as words from "./words.js?v=56cff4d032f9";

const live = api.env === "live";
const root = document.querySelector("#app");
const dialog = document.querySelector("#dialog");
const toast = document.querySelector("#toast");
let me;

// ---- Small tools -----------------------------------------------------------

/** Every text goes in as text, so nothing a player wrote can run here. */
function h(tag, props, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (name === "value") node.value = value;
    else node.setAttribute(name, value === true ? "" : value);
  }
  node.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
const zone = "Asia/Taipei";
const number = (value) => value === null || value === undefined ? "—" : value.toLocaleString("zh-TW");
const format = (options) => {
  const formatter = new Intl.DateTimeFormat("zh-TW", { timeZone: zone, ...options });
  return (value) => value ? formatter.format(new Date(value)) : "—";
};
const time = (value) => h("span", { class: "time" }, moment(value));
const date = format({ year: "numeric", month: "numeric", day: "numeric" });
const moment = format({ year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function ago(value) {
  if (!value) return "從來沒有";
  const minutes = Math.floor((Date.now() - new Date(value)) / 60000);
  if (minutes < 1) return "剛剛";
  if (minutes < 60) return `${minutes} 分鐘前`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} 小時前`;
  return `${Math.floor(minutes / 1440)} 天前`;
}
/** For a date field: Taipei time, whatever this computer is set to. */
const fieldTime = (value) => new Date(new Date(value).getTime() + 8 * 3600_000).toISOString().slice(0, 16);
const fromField = (value, seconds) => new Date(`${value}:${seconds}+08:00`).toISOString();

let toastTimer;
function say(text, bad = false) {
  toast.textContent = text;
  toast.className = bad ? "bad" : "";
  // Shown again each time, so it lies on top of an open dialog.
  toast.hidePopover();
  toast.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.hidePopover(), bad ? 7000 : 3000);
}
function closeDialog() {
  dialog.close();
  dialog.replaceChildren();
}
dialog.addEventListener("click", (event) => event.target === dialog && closeDialog());

/** Asks before a change, sends it, then shows the page again. */
function confirmChange({ title, body, button, danger = false, op, input, done = "完成" }) {
  const go = h("button", { class: danger ? "danger" : "primary", type: "button" }, button);
  go.addEventListener("click", async () => {
    go.disabled = true;
    try {
      await api.write(op, typeof input === "function" ? input() : input);
      closeDialog();
      say(done);
      await refresh();
    } catch (cause) {
      go.disabled = false;
      fail(cause);
    }
  });
  dialog.replaceChildren(
    h("p", { class: "where" }, live ? "正式版，玩家會看到" : "測試版"),
    h("h2", {}, title),
    ...[body].flat(),
    h("div", { class: "row end" }, h("button", { type: "button", onclick: closeDialog }, "取消"), go),
  );
  dialog.showModal();
}
async function fail(cause) {
  // The password is done and only the code is missing: ask for the code.
  if (cause.code === "second_factor" && api.signedIn()) {
    if (dialog.open) closeDialog();
    try {
      return await codePage();
    } catch (problem) {
      cause = problem;
      if (cause.code !== "offline") {
        await api.signOut();
        cause = new api.Problem("unauthorized", "登入過期了，請重新登入");
      }
    }
  }
  if (cause.code === "unauthorized") {
    if (dialog.open) closeDialog();
    say(cause.message, true);
    return signInPage();
  }
  if (!(cause instanceof api.Problem)) console.error(cause);
  say(cause instanceof api.Problem ? cause.message : "畫面出錯了，請重新整理", true);
}

function table(heads, rows, empty) {
  if (!rows.length) return h("p", { class: "empty" }, empty);
  return h("div", { class: "scroll" }, h("table", {},
    h("thead", {}, h("tr", {}, heads.map((head) =>
      typeof head === "string" ? h("th", { class: head.startsWith("#") && "num", scope: "col" }, head.replace("#", "")) : head))),
    h("tbody", {}, rows.map((row) => h("tr", {}, row.map((cell, i) =>
      h("td", { class: (typeof heads[i] === "string" ? heads[i].startsWith("#") : heads[i].classList.contains("num")) && "num" }, cell)))))));
}
const section = (title, note, ...children) =>
  h("section", {}, h("h2", {}, title), note && h("p", { class: "note" }, note), children);
const facts = (rows) =>
  h("dl", {}, rows.filter(Boolean).map(([name, value]) => h("div", {}, h("dt", {}, name), h("dd", {}, value))));
const tag = (text, kind = "") => h("span", { class: `tag ${kind}` }, text);
const playerLink = (code, name) => h("a", { href: `#player/${code}` }, name || code);

/** One value a day, one colour. Hover, tap or use the arrow keys to read a day. */
function chart(title, daily, key) {
  const top = Math.max(...daily.map((d) => d[key]), 1);
  const total = daily.reduce((sum, d) => sum + d[key], 0);
  const label = (d) => `${Number(d.day.slice(5, 7))}/${Number(d.day.slice(8))}`;
  const last = daily.at(-1);
  const readout = h("span", { class: "readout" });
  const show = (d) => readout.textContent = `${d === last ? "今天" : label(d)} ${number(d[key])}`;
  show(last);
  const bars = daily.map((d) =>
    h("i", { "data-zero": d[key] === 0, style: `--v:${d[key] / top}`, onpointerenter: () => pick(d), onclick: () => pick(d) }));
  let at = daily.length - 1;
  const pick = (d) => {
    bars[at].classList.remove("on");
    at = daily.indexOf(d);
    bars[at].classList.add("on");
    show(d);
  };
  const plot = h("div", {
    class: "bars", tabindex: 0, role: "img",
    "aria-label": `${title}，${daily.length} 天共 ${total}，最多一天 ${top}`,
    onpointerleave: () => (pick(last), bars[at].classList.remove("on")),
    onkeydown: (event) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (step && daily[at + step]) pick(daily[at + step]);
    },
  }, bars);
  return h("figure", {},
    h("figcaption", {}, h("b", {}, title), readout),
    h("div", { class: "axis" }, h("span", {}, `最多 ${number(top)}`)),
    plot,
    h("div", { class: "axis" }, h("span", {}, label(daily[0])), h("span", {}, "今天")));
}

// ---- Pages -----------------------------------------------------------------

let days = 30;
async function overviewPage() {
  const o = await api.read("overview", { days });
  const today = o.daily.at(-1);
  const yesterday = o.daily.at(-2);
  const waiting = o.waiting.nicknames + o.waiting.comments + o.waiting.notes;
  const stat = (name, value, note) => h("div", { class: "stat" }, h("span", {}, name), h("b", {}, number(value)), note && h("small", {}, note));
  return [
    waiting > 0 && h("a", { class: "notice", href: "#reports" }, `有 ${waiting} 件檢舉等你處理`),
    h("div", { class: "stats" },
      stat("玩家", o.totals.players, `${number(o.totals.collectors)} 人打過卡`),
      stat("今天有玩", today.active, `昨天 ${number(yesterday.active)}`),
      stat("今天打卡", today.checkins, `昨天 ${number(yesterday.checkins)}`),
      stat("今天新玩家", today.joined, `昨天 ${number(yesterday.joined)}`),
      stat("收下的章", o.totals.stamps)),
    h("section", {},
      h("div", { class: "row between" }, h("h2", {}, "每天的變化"),
        h("div", { class: "choice", role: "group", "aria-label": "天數" }, [7, 30, 90].map((n) =>
          h("button", { type: "button", "aria-pressed": String(n === days), onclick: () => (days = n, refresh()) }, `${n} 天`)))),
      h("div", { class: "charts" },
        chart("打卡", o.daily, "checkins"), chart("有玩的人", o.daily, "active"), chart("新玩家", o.daily, "joined")),
      h("details", {}, h("summary", {}, "看每天的數字"),
        table(["日期", "#打卡", "#有玩的人", "#新玩家"], o.daily.toReversed().map((d) =>
          [d.day, number(d.checkins), number(d.active), number(d.joined)]), "")),
      h("p", { class: "note" }, `${o.totals.excluded ? `數字不含你標成「自己人」的 ${o.totals.excluded} 個帳號。` : "你和測試員的帳號也算在內。到玩家頁標成「自己人」就會排除。"}關掉「分享使用統計」的玩家，沒打卡的日子不會算進「有玩的人」。`)),
    h("div", { class: "two" },
      section(`最常打卡的地點`, `最近 ${days} 天`,
        table(["地點", "#打卡", "#人數"], o.places.map((p) =>
          [h("span", {}, p.name, h("small", {}, p.collection)), number(p.checkins), number(p.people)]), "這段時間還沒有人打卡")),
      section("廣告", `最近 ${days} 天，只算願意分享統計的玩家。實際收入請看 AdMob`,
        table(["位置", "#出現", "#看完"], o.ads.map((a) =>
          [words.placement(a.placement ?? "沒有標示"), number(a.impressions), a.rewards ? number(a.rewards) : "—"]), "這段時間沒有廣告紀錄"))),
    section("玩家用的版本", `最近 ${days} 天開過 App 的人`,
      table(["版本", "#人數"], o.versions.map((v) => [v.version, number(v.people)]), "還沒有紀錄")),
    o.phones && h("div", { class: "two" },
      section("玩家的手機", `最近 ${days} 天，1.7 以後的版本才有`,
        table(["機型", "#人數"], o.phones.models.map((m) => [words.phone(m.name), number(m.people)]), "還沒有紀錄")),
      section("系統版本", "決定最低支援到哪一版時看這裡",
        table(["系統", "#人數"], o.phones.systems.map((s) => [s.name, number(s.people)]), "還沒有紀錄"))),
  ];
}

async function reportsPage() {
  const { nicknames, comments, notes } = await api.read("reports");
  const card = ({ kind, id, revision, text, who, meta, keep, remove, keepNote, removeNote }) => {
    const ask = (isKeep) => confirmChange({
      title: isKeep ? keep : remove,
      body: [h("blockquote", {}, text), h("p", {}, isKeep ? keepNote : removeNote)],
      button: isKeep ? keep : remove,
      danger: !isKeep,
      op: "review",
      input: { kind, id, revision, keep: isKeep },
      done: "處理好了",
    });
    return h("article", { class: "card" },
      h("blockquote", {}, text),
      h("p", { class: "note" }, playerLink(who), ` · ${meta.filter(Boolean).join(" · ")}`),
      h("div", { class: "row" },
        h("button", { type: "button", onclick: () => ask(true) }, keep),
        h("button", { type: "button", class: "danger", onclick: () => ask(false) }, remove)));
  };
  const group = (title, cards) =>
    section(`${title}（${cards.length}）`, null, cards.length ? h("div", { class: "cards" }, cards) : h("p", { class: "empty" }, "沒有待處理的檢舉"));
  return [
    group("暱稱", nicknames.map((c) => card({
      kind: "nickname", id: c.case_id, text: c.nickname ?? "（沒有暱稱）", who: c.player_id,
      meta: [`${c.report_count} 人檢舉`, ago(c.first_report), c.auto_hidden && "已暫時隱藏",
        c.current_nickname && c.current_nickname !== c.nickname && `現在改叫「${c.current_nickname}」`],
      keep: "暱稱沒問題", remove: "清空暱稱",
      keepNote: "結案，暱稱照常顯示。", removeNote: "暱稱會被清掉，玩家可以馬上取新的。如果玩家已經改名，只會結案。",
    }))),
    group("地點心得", comments.map((c) => card({
      kind: "comment", id: c.comment_id, revision: c.revision, text: c.body, who: c.player_id,
      meta: [c.place_name, `${c.report_count} 人檢舉`, c.first_report && ago(c.first_report), c.hidden && "已暫時隱藏",
        c.reported_versions?.some((v) => v.body !== c.body) && `被檢舉時寫的是「${c.reported_versions[0].body}」`],
      keep: "心得沒問題", remove: "刪除心得",
      keepNote: "檢舉會清掉，心得照常顯示。", removeNote: "心得會永久刪除。這位玩家 30 天內在同一個地點再寫，會先等你看過。",
    }))),
    me.features.notes && group("房間留言", notes.map((n) => card({
      kind: "note", id: n.report_id, text: n.body ?? `貼圖 ${n.sticker}`, who: n.player_id,
      meta: [ago(n.reported_at), n.earlier_reports > 0 && `以前被檢舉過 ${n.earlier_reports} 次`, !n.still_there && "作者已經刪掉"],
      keep: "留言沒問題", remove: "刪除留言",
      keepNote: "留言會放回房間主人的留言本。", removeNote: "留言會永久刪除。",
    }))),
  ];
}

let query = "";
const list = { sort: "created_at", ascending: false, excluded: false, active: false };
async function playersPage() {
  const results = h("div", {});
  let turn = 0;
  const search = async () => {
    const mine = ++turn;
    const { players, total, hidden } = await api.read("players", { q: query, ...list });
    if (mine !== turn) return;
    const change = (next) => {
      Object.assign(list, next);
      return search().catch(fail);
    };
    const sorter = (name, key) => {
      const on = list.sort === key;
      return h("th", { class: key === "stamps" && "num", scope: "col", "aria-sort": on ? (list.ascending ? "ascending" : "descending") : "none" },
        h("button", { type: "button", class: "sort", "data-sort": key,
          onclick: async () => {
            await change({ sort: key, ascending: on && !list.ascending });
            results.querySelector(`[data-sort="${key}"]`)?.focus();
          } }, name, h("i", { "aria-hidden": "true" }, on ? (list.ascending ? "↑" : "↓") : "↕")));
    };
    results.replaceChildren(
      players.length || !query
        ? table(["玩家", sorter("章", "stamps"), sorter("最近打卡", "last_checkin"), sorter("加入", "created_at")], players.map((p) => [
          h("span", {}, playerLink(p.player_id, p.nickname ?? "還沒取暱稱"), h("small", {}, p.player_id),
            p.excluded && tag("自己人"), p.moderation === "pending" && tag("等複核", "warn")),
          number(p.stamps), ago(p.last_checkin), date(p.created_at),
        ]), list.active ? "還沒有打過卡的玩家" : "還沒有玩家")
        : h("p", { class: "empty" }, "找不到。可以輸入 6 碼玩家編號，或暱稱的一部分"),
      total > players.length ? h("p", { class: "note" }, `共 ${number(total)} 位，這裡列前 ${players.length} 位。`) : "",
      hidden ? h("p", { class: "note" }, `另有 ${number(hidden)} 位自己人沒列出來。`) : "",
    );
  };
  const option = (id, label, key) => {
    const box = h("input", { type: "checkbox", id, checked: list[key],
      onchange: () => (list[key] = box.checked, search().catch(fail)) });
    return h("div", { class: "check" }, box, h("label", { for: id }, label));
  };
  let timer;
  await search();
  return [
    h("input", { type: "search", class: "search", placeholder: "玩家編號或暱稱", "aria-label": "找玩家", maxlength: 40, value: query,
      oninput: (event) => {
        query = event.target.value.trim();
        clearTimeout(timer);
        timer = setTimeout(() => search().catch(fail), 300);
      } }),
    h("div", { class: "options" }, option("active", "只看打過卡的", "active"), option("own", "也列出自己人", "excluded")),
    results,
  ];
}

/** Gives or takes back one of the two currencies. */
function giveForm(p, currency, balance) {
  const [unit, most] = { shells: ["貝殼", 2000], coins: ["印花", 20000] }[currency];
  const amount = h("input", { type: "number", id: `${currency}-amount`, step: 1, min: -most, max: most, inputmode: "numeric", placeholder: "例如 30，收回填 -30" });
  const note = h("input", { type: "text", id: `${currency}-note`, maxlength: 100, placeholder: "例如：付款成功但沒收到" });
  return h("form", { class: "form", onsubmit: (event) => {
    event.preventDefault();
    const value = Number(amount.value);
    const why = note.value.trim();
    if (!Number.isInteger(value) || !value || !why) return say(`請填${unit}數和原因`, true);
    if (balance + value < 0) return say(`最多只能收回 ${number(Math.max(balance, 0))} ${unit}`, true);
    confirmChange({
      title: value > 0 ? `送 ${value} ${unit}` : `收回 ${-value} ${unit}`,
      body: h("p", {}, `給 ${p.nickname ?? p.player_id}，餘額從 ${number(balance)} 變成 ${number(balance + value)}。原因：${why}`),
      button: value > 0 ? "送出" : "收回", danger: value < 0,
      op: `give_${currency}`, input: { player_id: p.player_id, amount: value, note: why },
    });
  } },
    h("label", { for: `${currency}-amount` }, `${unit}數`), amount,
    h("label", { for: `${currency}-note` }, "原因（只有你看得到）"), note,
    h("button", { class: "primary" }, "繼續"));
}

function mailForm(p) {
  const message = h("textarea", { id: "mail-message", maxlength: 300, rows: 4, placeholder: "例如：謝謝你回報問題，這是一點心意。" });
  const amount = h("input", { type: "number", id: "mail-coins", step: 1, min: 1, max: 20000, inputmode: "numeric", placeholder: "例如 100" });
  return h("form", { class: "form", onsubmit: (event) => {
    event.preventDefault();
    const words = message.value.trim();
    const coins = Number(amount.value);
    if (!words) return say("請寫一段話", true);
    if (!Number.isInteger(coins) || coins < 1 || coins > 20000) return say("印花要 1 到 20,000 個", true);
    confirmChange({
      title: `寄信並送 ${number(coins)} 印花`,
      body: h("div", {},
        h("p", {}, `給 ${p.nickname ?? p.player_id}。寄出後不能收回，對方 30 天內要按「領取」。`),
        h("blockquote", {}, words)),
      button: "寄出", op: "send_mail", input: { player_id: p.player_id, message: words, coins },
    });
  } },
    h("label", { for: "mail-message" }, "寫給玩家的話（照你寫的顯示，不會翻譯）"), message,
    h("label", { for: "mail-coins" }, "印花數"), amount,
    h("button", { class: "primary" }, "繼續"));
}

const mailState = (mail) => h("span", {}, ...mail.claimed_at ? [time(mail.claimed_at), " 領了"]
  : new Date(mail.expires_at) <= new Date() ? ["過期，沒有領"] : ["還沒領，", time(mail.expires_at), " 到期"]);

async function playerPage(code) {
  const p = await api.read("player", { player_id: code });
  return [
    h("a", { class: "back", href: "#players" }, "回玩家列表"),
    h("h1", {}, p.nickname ?? "還沒取暱稱", " ", h("small", {}, p.player_id), p.excluded && tag("自己人")),
    facts([
      p.level !== null && ["等級", number(p.level)],
      ["章", number(p.stamps)],
      p.shells !== null && ["貝殼", number(p.shells)],
      p.coins && ["印花", number(p.coins.balance)],
      ["好友", number(p.friends)],
      ["登入方式", p.sign_in ? words.signIn(p.sign_in) : "不明"],
      ["App 版本", p.app_version ?? "沒有紀錄"],
      p.phone !== undefined && ["手機", p.phone ? words.phone(p.phone.model) : "沒有紀錄"],
      p.phone !== undefined && ["系統版本", p.phone?.os ?? "沒有紀錄"],
      ["加入", moment(p.created_at)],
      ["最近打卡", p.last_checkin ? moment(p.last_checkin) : "從來沒有"],
      ["可收通知的裝置", number(p.devices)],
      ["信任分數", `${p.trust_score} / 100`],
      ["排行榜", p.leaderboard_opt_out ? "玩家選擇不參加" : p.trust_score < 10 ? "信任分數太低，不列入" : "有列入"],
      ["暱稱狀態", words.moderation(p.moderation)],
    ]),
    section("最近 30 天的打卡", "玩家說打不了卡時看這裡。為了保護隱私，這裡看不到玩家去過哪裡",
      p.checkins.length
        ? [h("p", {}, p.checkins.map((c) => `${words.verdict(c.verdict)} ${c.count} 次`).join("、")),
          p.reasons.length > 0 && table(["沒過的原因", "#次數"], p.reasons.map((r) => [words.reason(r.reason), number(r.count)]), "")]
        : h("p", { class: "empty" }, "沒有打卡")),
    p.shells !== null && section("貝殼紀錄", null,
      table(["時間", "項目", "#貝殼"], p.ledger.map((l) =>
        [time(l.at), `${words.ledger(l.reason)}${l.reason === "purchase" ? `：${words.good(l.item)}` : ""}`, (l.amount > 0 ? "+" : "") + number(l.amount)]), "還沒有紀錄")),
    me.features.gifts && section("補貝殼或收回", `玩家現在看不到貝殼：App 還沒開賣貝殼，所以不顯示餘額，也不能用。想送禮物請用${me.features.mail ? "信箱送印花" : "下面的「補印花或收回」"}。`, giveForm(p, "shells", p.shells)),
    me.features.mail && section("信箱", "送一段話和印花。玩家會收到手機通知（沒關掉的話），在「我」的信箱按「領取」才會拿到",
      p.coins && p.mailbox ? mailForm(p) : h("p", {}, "這位玩家的 App 還沒有信箱，更新到有信箱的版本並打開一次後就能寄。"),
      p.mails.length > 0 && table(["寄出", "內容", "#印花", "領取"], p.mails.map((m) =>
        [time(m.sent_at), m.message, number(m.coins), mailState(m)]), "")),
    p.coins && section("印花紀錄", `從 ${number(p.coins.converted)} 個碎片換過來。打卡、任務和廣告賺的，跟貝殼分開算`,
      table(["時間", "項目", "#印花"], p.coin_ledger.map((l) =>
        [time(l.at), `${words.coin(l.reason)}${l.item ? `：${words.good(l.item)}` : ""}`, (l.amount > 0 ? "+" : "") + number(l.amount)]), "還沒有紀錄")),
    p.coins ? section("補印花或收回", "玩家的紀錄會顯示「官方調整」", giveForm(p, "coins", p.coins.balance))
      : me.features.coins && section("補印花或收回", "這位玩家還沒開始用印花。對方更新到 1.7 以後的版本，並打開一次 App 就能補。"),
    p.names.length > 0 && section("用過的暱稱", null, table(["暱稱", "換掉的時間"], p.names.map((n) => [n.nickname, time(n.replaced_at)]), "")),
    section("管理", null, h("div", { class: "row" },
      h("button", { type: "button", onclick: () => confirmChange({
        title: p.excluded ? "取消自己人" : "標成自己人",
        body: h("p", {}, p.excluded ? "這個帳號會重新算進總覽的數字。" : "你的手機、測試員和審核人員可以標起來，總覽的數字就不會算進去。玩家那邊沒有變化。"),
        button: "確定", op: "exclude_player", input: { player_id: p.player_id, excluded: !p.excluded },
      }) }, p.excluded ? "取消自己人" : "標成自己人"),
      p.nickname && h("button", { type: "button", class: "danger", onclick: () => confirmChange({
        title: "清空暱稱", body: h("p", {}, `「${p.nickname}」會被清掉，不能復原。玩家可以馬上取新的。`),
        button: "清空暱稱", danger: true, op: "reset_nickname", input: { player_id: p.player_id },
      }) }, "清空暱稱"))),
  ];
}

function periodFields(item) {
  const starts = h("input", { type: "datetime-local", id: "starts", required: true, value: item ? fieldTime(item.starts_at) : "" });
  const ends = h("input", { type: "datetime-local", id: "ends", required: true, value: item ? fieldTime(item.ends_at) : "" });
  return {
    nodes: [h("label", { for: "starts" }, "開始（台灣時間）"), starts, h("label", { for: "ends" }, "結束（台灣時間）"), ends],
    // An unchanged time keeps its seconds.
    values: () => ({
      starts_at: item && starts.value === fieldTime(item.starts_at) ? item.starts_at : fromField(starts.value, "00"),
      ends_at: item && ends.value === fieldTime(item.ends_at) ? item.ends_at : fromField(ends.value, "59"),
    }),
  };
}
const check = (id, text, checked) => {
  const box = h("input", { type: "checkbox", id, checked });
  return { box, node: h("label", { class: "check", for: id }, box, h("span", {}, text)) };
};
function state(item) {
  const now = Date.now();
  if (!item.enabled) return tag("關閉");
  if (now < new Date(item.starts_at)) return tag("還沒開始", "wait");
  return now > new Date(item.ends_at) ? tag("已結束") : tag("進行中", "good");
}
/** A form in the dialog that sends itself. */
function editDialog(title, op, fields, values, done, { button = "儲存", danger = false } = {}) {
  const save = h("button", { class: danger ? "danger" : "primary" }, button);
  dialog.replaceChildren(
    h("p", { class: "where" }, live ? "正式版，玩家會看到" : "測試版"),
    h("h2", {}, title),
    h("form", { class: "form", onsubmit: async (event) => {
      event.preventDefault();
      save.disabled = true;
      try {
        await api.write(op, values());
        closeDialog();
        say(done);
        await refresh();
      } catch (cause) {
        save.disabled = false;
        fail(cause);
      }
    } }, fields, h("div", { class: "row end" }, h("button", { type: "button", onclick: closeDialog }, "取消"), save)));
  dialog.showModal();
}

async function eventsPage() {
  const { events, devices } = await api.read("events");
  const edit = (e) => {
    const period = periodFields(e);
    const on = check("enabled", "開放這個活動", e.enabled);
    const push = check("notify", e.notified ? "開始那天通知玩家（已經通知過，不會再送）" : `開始那天通知玩家（目前 ${number(devices)} 台裝置）`, e.notify_on_start);
    editDialog(e.name, "save_event", [on.node, period.nodes, push.node], () => ({
      slug: e.slug, enabled: on.box.checked, notify_on_start: push.box.checked, ...period.values(),
    }), "活動更新了");
  };
  const report = async (e) => {
    const r = await api.read("event_report", { slug: e.slug, min_people: 1 });
    dialog.replaceChildren(
      h("h2", {}, e.name),
      h("p", { class: "note" }, "只算願意分享統計的玩家。給贊助商的報告要另外做，人數少的不能寫。"),
      facts([["看到活動", number(r.saw ?? 0)], ["點進活動", number(r.joined ?? 0)], ["拿到限定章", number(r.people ?? 0)],
        ["打卡次數", number(r.checkins ?? 0)], ["新玩家", number(r.newcomers ?? 0)], ["打過的地點", number(r.places ?? 0)]]),
      table(["地點", "#人數", "#打卡"], r.by_place.slice(0, 20).map((p) => [p.name, number(p.people), number(p.checkins)]), "還沒有人打卡"),
      h("div", { class: "row end" }, h("button", { type: "button", onclick: closeDialog }, "關閉")));
    dialog.showModal();
  };
  return [
    h("p", { class: "note" }, "這裡可以開關活動和改日期。新活動要先畫章、寫好四種語言的文字，不能在這裡新增。"),
    h("div", { class: "cards" }, events.map((e) => h("article", { class: "card" },
      h("h3", {}, e.name, " ", state(e)),
      h("p", {}, `${moment(e.starts_at)} 到 ${moment(e.ends_at)}`),
      h("p", { class: "note" }, `${number(e.people)} 人拿到限定章${e.enabled && e.notify_on_start && !e.notified && new Date(e.starts_at) > new Date() ? "，開始那天會通知玩家" : ""}`),
      h("div", { class: "row" },
        h("button", { type: "button", onclick: () => edit(e) }, "修改"),
        h("button", { type: "button", onclick: () => report(e).catch(fail) }, "看成效"))))),
  ];
}

const languages = [["zh-Hant", "中文"], ["en", "英文"], ["ja", "日文"], ["ko", "韓文"]];
async function couponsPage() {
  const coupons = await api.read("coupons");
  const edit = (c) => {
    const period = periodFields(c);
    const field = (id, name, props) => {
      const input = h("input", { type: "text", id, ...props });
      return { input, nodes: [h("label", { for: id }, name), input] };
    };
    const merchant = field("merchant", "店名", { maxlength: 40, required: true, value: c?.merchant ?? "" });
    const pin = field("pin", "店家代碼（4 個數字，店員在玩家手機上輸入）", { maxlength: 4, pattern: "[0-9]{4}", inputmode: "numeric", required: true, value: c?.pin ?? "" });
    const limit = field("limit", "最多幾張（不填就不限）", { type: "number", min: 1, max: 1000000, value: c?.total_limit ?? "" });
    const texts = languages.map(([code, name]) => ({
      code,
      title: field(`title-${code}`, `${name}優惠`, { maxlength: 60, required: code === "zh-Hant", value: c?.title[code] ?? "" }),
      terms: field(`terms-${code}`, `${name}使用說明`, { maxlength: 500, value: c?.terms[code] ?? "" }),
    }));
    const collect = (kind) => Object.fromEntries(texts.map((t) => [t.code, t[kind].input.value.trim()]));
    const chosen = new Map((c?.places ?? []).map((p) => [p.id, p.name]));
    const list = h("div", { class: "row wrap" });
    const show = () => list.replaceChildren(...[...chosen].map(([id, name]) =>
      h("button", { type: "button", class: "chip", "aria-label": `移除 ${name}`, onclick: () => (chosen.delete(id), show()) }, `${name} ×`)));
    show();
    const found = h("div", { class: "found" });
    let timer, turn = 0;
    const search = h("input", { type: "search", id: "place", maxlength: 40, placeholder: "輸入地點名稱", oninput: () => {
      clearTimeout(timer);
      const mine = ++turn;
      timer = setTimeout(async () => {
        const q = search.value.trim();
        const places = q ? await api.read("places", { q }).catch((cause) => (fail(cause), [])) : [];
        if (mine === turn) found.replaceChildren(...places.map((p) =>
          h("button", { type: "button", onclick: () => (chosen.set(p.id, p.name), show()) }, p.name, h("small", {}, p.collection))));
      }, 300);
    } });
    const on = check("enabled", "開放給玩家", c?.enabled ?? false);
    const [main, ...others] = texts;
    editDialog(c ? "修改優惠券" : "新增優惠券", "save_coupon", [
      merchant.nodes, main.title.nodes, main.terms.nodes,
      h("details", {}, h("summary", {}, "其他語言（不填就顯示中文）"), others.map((t) => [t.title.nodes, t.terms.nodes])),
      h("label", { for: "place" }, "在哪裡打卡可以拿"), list, search, found,
      period.nodes, limit.nodes, pin.nodes, on.node,
    ], () => ({
      ...(c && { id: c.id }), merchant: merchant.input.value, title: collect("title"), terms: collect("terms"),
      place_ids: [...chosen.keys()], total_limit: limit.input.value ? Number(limit.input.value) : null,
      pin: pin.input.value, enabled: on.box.checked, ...period.values(),
    }), "優惠券存好了");
  };
  return [
    h("div", { class: "row" }, h("button", { type: "button", class: "primary", onclick: () => edit() }, "新增優惠券")),
    coupons.length
      ? h("div", { class: "cards" }, coupons.map((c) => h("article", { class: "card" },
        h("h3", {}, c.merchant, " ", state(c)),
        h("p", {}, c.title["zh-Hant"]),
        h("p", { class: "note" }, `${moment(c.starts_at)} 到 ${moment(c.ends_at)}`),
        h("p", { class: "note" }, `${c.places.map((p) => p.name).join("、")} · 用了 ${number(c.redeemed_count)}${c.total_limit ? ` / ${number(c.total_limit)}` : ""} 張`),
        h("div", { class: "row" }, h("button", { type: "button", onclick: () => edit(c) }, "修改")))))
      : h("p", { class: "empty" }, "還沒有優惠券。找到合作的店家後，在這裡新增"),
  ];
}

async function shopPage() {
  const s = await api.read("shop");
  const real = s.packs.filter((p) => p.environment === "Production");
  const income = (key) => real.reduce((sum, p) => sum + p[key] * (words.packPrice[p.shells] ?? 0), 0);
  const stat = (name, value, note) => h("div", { class: "stat" }, h("span", {}, name), h("b", {}, value), note && h("small", {}, note));
  return [
    h("div", { class: "stats" },
      stat("真實收入", `NT$${number(income("paid"))}`, `最近 30 天 NT$${number(income("recent"))}`),
      stat("賣出的貝殼", number(s.totals.bought)),
      stat("花掉的貝殼", number(s.totals.spent)),
      stat("還沒花的貝殼", number(s.totals.unspent), "玩家手上的餘額"),
      stat("後台調整", number(s.totals.given))),
    h("p", { class: "note" }, "收入用台灣定價估算，沒扣 Apple 抽成，退款不算。測試付款不算收入。正確金額請看 App Store Connect。貝殼數不含自己人。"),
    h("div", { class: "two" },
      section("儲值方案", null, table(["方案", "#成交", "#退款"], s.packs.map((p) =>
        [h("span", {}, `${number(p.shells)} 貝殼`, p.environment !== "Production" && tag("測試付款")), number(p.paid), number(p.refunded)]), "還沒有人儲值")),
      section("賣得最好", null, table(["商品", "#賣出", "#貝殼"], s.items.map((i) => [words.good(i.item), number(i.sold), number(i.shells)]), "還沒有人買東西"))),
    section("最近的付款", "最多 50 筆", table(["時間", "玩家", "#貝殼", "狀態"], s.payments.map((p) => [
      time(p.signed_at), p.player_id ? playerLink(p.player_id, p.nickname) : "帳號已刪除", number(p.shells),
      h("span", { class: "tags" }, p.refunded ? tag("已退款", "warn") : tag("成功", "good"), p.environment !== "Production" && tag("測試付款")),
    ]), "還沒有付款")),
    s.coins && [
      h("h2", {}, "印花"),
      h("p", { class: "note" }, "打卡、任務和廣告賺的，不能儲值，所以不算收入。不含自己人。"),
      s.coins.held.length > 0 && section("碎片太多，等你決定", "換印花時先給了 500 個碎片的份，其他的留在這裡。看起來正常就全部換給玩家",
        table(["玩家", "#原本的碎片", "#還沒換的", ""], s.coins.held.map((p) => {
          const decide = (keep) => () => confirmChange({
            title: keep ? "全部換成印花" : "不換",
            body: h("p", {}, keep ? `${p.nickname ?? p.player_id} 會再拿到 ${number(p.held * 10)} 印花。` : `${p.nickname ?? p.player_id} 剩下的 ${number(p.held)} 個碎片不換，不能復原。已經換的不會收回。`),
            button: keep ? "換給玩家" : "不換", danger: !keep, op: "review_fragments", input: { player_id: p.player_id, keep },
          });
          return [playerLink(p.player_id, p.nickname), number(p.converted), number(p.held),
            h("div", { class: "row" }, h("button", { type: "button", onclick: decide(true) }, "換"), h("button", { type: "button", class: "danger", onclick: decide(false) }, "不換"))];
        }), "")),
      h("div", { class: "two" },
        section("從哪裡來、花到哪裡", null, table(["項目", "#人數", "#最近 7 天", "#全部"], s.coins.reasons.map((r) =>
          [words.coin(r.reason), number(r.people), number(r.recent), number(r.total)]), "還沒有人拿到印花")),
        section("用印花換最多的", null, table(["商品", "#賣出", "#印花"], s.coins.items.map((i) => [words.good(i.item), number(i.sold), number(i.coins)]), "還沒有人用印花買東西"))),
    ],
  ].flat();
}

const drawTypes = { new: "新地點", old: "去過的", again: "看廣告再抽", board: "戳戳樂" };
const drawGames = { wheel: "輪盤", goldfish: "撈金魚", scratch: "刮刮樂", gacha: "扭蛋機", punch: "戳戳樂", auto: "自動抽" };
async function drawsPage() {
  const s = await api.read("draws");
  const c = s.settings;
  const share = (list, index) => {
    const total = list.reduce((sum, n) => sum + n, 0);
    return total ? `${(list[index] / total * 100).toFixed(1)}%` : "—";
  };
  const set = { new: c.new, old: c.old, again: [0, ...c.new.slice(1)], board: [...c.board, 0] };
  const edit = () => {
    const inputs = {};
    const row = (key, name, parts) => {
      const list = [c[key]].flat();
      inputs[key] = list.map((value, index) => h("input", {
        type: "number", min: 0, step: 1, required: true, value, id: `${key}${index}`, "aria-label": parts ? `${name}，${parts[index]}` : name,
      }));
      return [h("label", { for: `${key}0` }, name), parts
        ? h("div", { class: "shares" }, inputs[key].map((input, index) => h("div", {}, h("small", {}, parts[index]), input)))
        : inputs[key]];
    };
    const kinds = ["沒中", "印花", "道具", "大獎"];
    editDialog("修改抽獎機率", "save_draws", [
      h("p", { class: "note" }, "填的是份數，不是百分比：四個數字加起來就是全部。存檔後下一次抽獎馬上用新的，App 裡的「機率」也會跟著改。戳戳樂要等玩家換新的一張。"),
      row("new", "新地點", kinds), row("old", "去過的地點", kinds), row("board", "戳戳樂 36 格", kinds.slice(0, 3)),
      row("rarity", "道具稀有度", ["N", "R", "SR", "SSR"]), row("big", "大獎稀有度", ["SR", "SSR"]),
      row("times", "印花一份幾個（一次給 1 到 6 份）", ["新地點", "去過的"]),
      row("luck", "連續幾次沒中，下一次一定中"), row("dry", "新地點連續幾次沒道具，下一次一定有"),
      row("starter", "新玩家前幾次一定中"), row("per_day", "一天最多抽幾次"), row("ads_per_day", "一天最多看廣告再抽幾次"),
    ], () => ({
      from: s.updated_at,
      ...Object.fromEntries(Object.entries(inputs).map(([key, list]) => {
        const numbers = list.map((input) => Number(input.value));
        return [key, Array.isArray(c[key]) ? numbers : numbers[0]];
      })),
    }), "機率改好了");
  };
  return [
    h("p", { class: "note" }, "最近 30 天，不含自己人。括號裡是設定的機率；新玩家保底和幸運值會讓中獎比設定的多一點。"),
    table(["種類", "#抽了", "#沒中", "#印花", "#道具", "#大獎"], s.results.map((r) => [
      drawTypes[r.type], number(r.draws),
      ...["miss", "coins", "item", "big"].map((kind, index) =>
        `${share([r.miss, r.coins, r.item, r.big], index)}（${share(set[r.type], index)}）`),
    ]), "還沒有人抽過"),
    h("div", { class: "row" }, h("button", { type: "button", onclick: edit }, "修改機率")),
    facts([
      ["還沒抽的", number(s.waiting)], ["一天最多", `${number(c.per_day)} 次，廣告再抽 ${number(c.ads_per_day)} 次`],
      ["保底", `連續 ${c.luck} 次沒中，下一次一定中；新地點連續 ${c.dry} 次沒道具，下一次一定有`],
      ["上次修改", moment(s.updated_at)],
    ]),
    h("div", { class: "two" },
      section("每天", null, table(["日期", "#人數", "#抽了", "#中獎", "#道具", "#再抽", "#印花"], s.days.map((d) =>
        [d.day, number(d.people), number(d.draws), number(d.won), number(d.items), number(d.again), number(d.coins)]), "還沒有人抽過")),
      section("玩哪一種", null, table(["玩法", "#次數"], s.games.map((g) => [drawGames[g.game], number(g.draws)]), "還沒有人抽過"))),
  ];
}

async function systemPage() {
  const s = await api.read("system");
  const broken = s.jobs.filter((j) => j.status === "failed");
  const late = s.push_waiting > 0 && s.push_waiting >= 20;
  return [
    broken.length || late
      ? h("p", { class: "notice" }, [broken.length && `${broken.length} 個排程上次失敗`, late && `${s.push_waiting} 則推播還沒送出`].filter(Boolean).join("，"))
      : h("p", { class: "notice good" }, "目前看起來正常"),
    facts([
      ["最近一次打卡", ago(s.last_checkin)], ["可打卡的地點", number(s.places)], ["可收通知的裝置", number(s.devices)],
      ["等著送出的推播", number(s.push_waiting)], ["7 天內送失敗的推播", number(s.push_failed)],
      ["資料庫大小", `${number(Math.round(s.database_bytes / 1048576))} MB`], ["資料庫版本", s.version ?? "不明"],
    ]),
    me.features.cron && section("排程", null, table(["工作", "上次執行", "結果"], s.jobs.map((j) => [
      words.job(j.name), j.ran_at ? ago(j.ran_at) : "最近沒有執行",
      h("span", { class: "tags" }, !j.active ? tag("已停用") : j.status === "failed" ? tag("失敗", "warn") : j.status === "succeeded" ? tag("成功", "good") : tag(j.status ? "執行中" : "—"),
        j.message && h("small", {}, j.message)),
    ]), "沒有排程")),
  ];
}

const modes = { open: "正常營運", notice: "已預告", down: "維護中" };
async function maintenancePage() {
  const s = await api.read("maintenance");
  const past = s.ends_at && new Date(s.ends_at) < new Date();
  /** Everything stays as it is, except what this form changes. */
  const save = (change) => ({
    from: s.mode, mode: s.mode, shop_closed: s.shop_closed, reason: s.reason, note: s.note, min_ios: s.min_ios,
    starts_at: s.starts_at, ends_at: s.ends_at, ...change,
  });
  const timeField = (id, name, value) => {
    const input = h("input", { type: "datetime-local", id, required: true, value: value ? fieldTime(value) : "" });
    return { nodes: [h("label", { for: id }, name), input], value: () => fromField(input.value, "00") };
  };
  const wording = () => {
    const reason = h("select", { id: "reason" }, Object.entries(maintenanceReasons).map(([key, text]) =>
      h("option", { value: key, selected: key === s.reason }, text)));
    const note = h("input", { type: "text", id: "note", maxlength: 120, value: s.note ?? "" });
    return {
      nodes: [h("label", { for: "reason" }, "玩家看到的說明（會翻成四種語言）"), reason,
        h("label", { for: "note" }, "再加一句（不一定要填，只有看中文的玩家會看到）"), note],
      values: () => ({ reason: reason.value, note: note.value.trim() }),
    };
  };
  const soon = new Date(Math.ceil(Date.now() / 1800_000) * 1800_000);
  const later = new Date(soon.getTime() + 3600_000);
  const announce = () => {
    const starts = timeField("starts", "幾點開始（台灣時間）", s.mode === "notice" ? s.starts_at : later);
    const ends = timeField("ends", "預計幾點恢復（台灣時間）", s.mode === "notice" ? s.ends_at : new Date(later.getTime() + 3600_000));
    const text = wording();
    editDialog("預告維護", "save_maintenance", [
      h("p", { class: "note" }, "App 最上面會多一行維護時間，玩家可以關掉。時間到了不會自動開始，要回來按「開始維護」。"),
      starts.nodes, ends.nodes, text.nodes,
    ], () => save({ mode: "notice", starts_at: starts.value(), ends_at: ends.value(), ...text.values() }), "預告出去了");
  };
  const start = () => {
    const ends = timeField("ends", "預計幾點恢復（台灣時間）", s.mode !== "open" && !past ? s.ends_at : later);
    const text = wording();
    const now = s.mode === "down";
    editDialog(now ? "修改維護內容" : "開始維護", "save_maintenance", [
      !now && h("p", { class: "notice" }, `最近 15 分鐘有 ${number(s.playing)} 位玩家在用。開始後一分鐘內，他們都會看到維護頁。`),
      h("p", { class: "note" }, "預計時間到了也不會自動恢復，要回來按「結束維護」。1.7 以前的 App 沒有維護頁，只會看到伺服器忙，打卡會先留在手機裡。"),
      ends.nodes, text.nodes,
    ], () => save({ mode: "down", starts_at: null, ends_at: ends.value(), ...text.values() }), now ? "改好了" : "維護開始了",
      now ? {} : { button: "開始維護", danger: true });
  };
  const finish = (title, body, button, done) => () => confirmChange({
    title, button, done, op: "save_maintenance", body: h("p", {}, body),
    input: save({ mode: "open", starts_at: null, ends_at: null, note: null }),
  });
  const shop = () => confirmChange({
    title: s.shop_closed ? "打開商店" : "關閉商店", button: s.shop_closed ? "打開" : "關閉", danger: !s.shop_closed,
    done: s.shop_closed ? "商店打開了" : "商店關起來了", op: "save_maintenance",
    body: h("p", {}, s.shop_closed ? "玩家一分鐘內就能再買東西。" : "玩家會看到「商店整理中」，打卡和其他功能照常。已經付錢的貝殼還是會進來。"),
    input: save({ shop_closed: !s.shop_closed }),
  });
  const version = () => {
    const input = h("input", { type: "text", id: "version", maxlength: 11, pattern: "\\d{1,3}(\\.\\d{1,3}){1,2}", placeholder: "例如 1.7", value: s.min_ios ?? "" });
    editDialog("最舊可以用的 iPhone 版本", "save_maintenance", [
      h("p", { class: "note" }, "比這個舊的 App 會看到「請更新」，按了去 App Store。先確認 App Store 上已經有新版。留空就不限制。1.7 以前的 App 不認得這個設定。"),
      h("label", { for: "version" }, "版本"), input,
    ], () => save({ min_ios: input.value.trim() }), "改好了");
  };
  const button = (text, onclick, kind) => h("button", { type: "button", class: kind, onclick }, text);
  return [
    s.mode === "down" ? h("p", { class: "notice" }, past ? "維護中，已經超過預計的時間" : "維護中，玩家現在進不去")
      : h("p", { class: "notice good" }, s.mode === "notice" ? "正常營運，已經預告維護" : "正常營運"),
    facts([
      ["狀態", modes[s.mode]],
      s.down_since && ["開始維護", moment(s.down_since)],
      s.mode === "notice" && ["預告開始", moment(s.starts_at)],
      s.mode !== "open" && ["預計恢復", moment(s.ends_at)],
      s.mode !== "open" && ["說明", [maintenanceReasons[s.reason], s.note].filter(Boolean).join(" ")],
      ["15 分鐘內有在用的玩家", number(s.playing)],
    ]),
    h("div", { class: "row wrap" },
      s.mode === "down"
        ? [button("結束維護", finish("結束維護", "玩家一分鐘內就能回來，存在手機裡的打卡會自動送出。", "結束維護", "維護結束了"), "primary"), button("改時間或文字", start)]
        : [button("開始維護", start, "danger"), button(s.mode === "notice" ? "改預告" : "預告維護", announce),
          s.mode === "notice" && button("取消預告", finish("取消預告", "App 最上面那一行會不見。", "取消預告", "預告取消了"))]),
    h("p", { class: "note" }, "維護中還是可以打開 App 的，只有標成「自己人」的帳號和後台管理員。今天有維護的話，玩家的連續打卡不會因為今天斷掉。"),
    me.features.shop && section("商店", null, h("p", {}, s.shop_closed ? tag("整理中", "warn") : tag("營業中", "good")),
      h("div", { class: "row" }, button(s.shop_closed ? "打開商店" : "關閉商店", shop, !s.shop_closed && "danger"))),
    section("最舊可以用的版本", null, h("p", {}, s.min_ios ? `iPhone ${s.min_ios}` : "不限制"), h("div", { class: "row" }, button("修改", version))),
  ];
}
const maintenanceReasons = {
  update: "我們在更新站滿台灣，很快就好。",
  repair: "我們在修一個問題，修好就開門。",
  data: "我們在整理資料，你的章和道具都還在。",
};

function logDetail({ action, detail: d }) {
  switch (action) {
    case "give_shells": return `${d.amount > 0 ? "+" : ""}${d.amount} 貝殼，${d.note}`;
    case "give_coins": return `${d.amount > 0 ? "+" : ""}${d.amount} 印花，${d.note}`;
    case "review_fragments": return `${d.fragments} 個碎片，${d.keep ? "換成印花" : "不換"}`;
    case "exclude_player": return d.excluded ? "標成自己人" : "取消自己人";
    case "review": return `${{ nickname: "暱稱", comment: "心得", note: "留言" }[d.kind]}，${d.keep ? "沒問題" : "移除"}`;
    case "save_event": return `${d.enabled ? "開放" : "關閉"}，${date(d.starts_at)} 到 ${date(d.ends_at)}`;
    case "save_maintenance": return [d.from === d.mode ? modes[d.mode] : `${modes[d.from]} → ${modes[d.mode]}`,
      d.mode !== "open" && `預計 ${moment(d.ends_at)} 恢復`, d.shop_closed && "商店關閉", d.min_ios && `最舊 ${d.min_ios}`].filter(Boolean).join("，");
    case "save_draws": return Object.keys(d.after).filter((key) => String(d.before[key]) !== String(d.after[key]))
      .map((key) => `${key} ${d.before[key]} → ${d.after[key]}`).join("；") || "沒有改變";
    case "save_coupon": return `${d.merchant}，${d.new ? "新增" : "修改"}，${d.enabled ? "開放" : "關閉"}`;
    default: return "";
  }
}
async function logPage() {
  const rows = await api.read("log");
  return [
    h("p", { class: "note" }, "在後台改過的東西都記在這裡，保留一年。"),
    table(["時間", "做了什麼", "對象", "內容"], rows.map((r) => [
      time(r.at), words.action(r.action),
      /^[2-9A-HJ-NP-Z]{6}$/.test(r.target) ? playerLink(r.target) : r.target.length > 30 ? "—" : r.target, logDetail(r),
    ]), "還沒有紀錄"),
  ];
}

// ---- Frame -----------------------------------------------------------------

const pages = {
  overview: ["總覽", overviewPage],
  reports: ["檢舉", reportsPage],
  players: ["玩家", playersPage],
  events: ["活動", eventsPage],
  coupons: ["優惠券", couponsPage],
  shop: ["商店", shopPage],
  draws: ["抽獎", drawsPage],
  maintenance: ["維護", maintenancePage],
  system: ["系統", systemPage],
  log: ["紀錄", logPage],
};
const seal = () => h("span", { class: "seal", "aria-hidden": "true" }, live ? "正式" : "測試");

let turn = 0;
async function refresh() {
  if (!api.signedIn()) return signInPage();
  const mine = ++turn;
  const [name, code] = location.hash.slice(1).split("/");
  const current = name === "player" ? "players" : Object.hasOwn(pages, name) ? name : "overview";
  root.setAttribute("aria-busy", "true");
  try {
    me = await api.read("me");
    const content = name === "player" && code ? await playerPage(code) : await pages[current][1]();
    if (mine !== turn) return;
    const waiting = me.waiting.nicknames + me.waiting.comments + me.waiting.notes;
    const main = h("main", {}, me.down && current !== "maintenance" && h("p", { class: "notice" }, h("a", { href: "#maintenance" }, "維護中，玩家現在進不去")), name !== "player" && h("h1", {}, pages[current][0]), content);
    root.replaceChildren(
      h("header", {},
        h("div", { class: "brand" }, seal(), h("strong", {}, "站滿台灣後台")),
        h("nav", { "aria-label": "後台" }, Object.entries(pages).filter(([key]) => !["shop", "draws", "maintenance"].includes(key) || me.features[key]).map(([key, [title]]) =>
          h("a", { href: `#${key}`, "aria-current": key === current && "page" }, title, key === "reports" && waiting > 0 && h("b", { class: "count" }, waiting)))),
        h("button", { type: "button", class: "out", onclick: async () => (await api.signOut(), signInPage()) }, "登出")),
      main);
    root.querySelector('nav [aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  } catch (cause) {
    if (mine !== turn) return;
    await fail(cause);
    if (root.querySelector(".loading")) {
      root.replaceChildren(h("div", { class: "door" }, h("p", {}, cause.message),
        h("button", { type: "button", onclick: refresh }, "再試一次"),
        h("button", { type: "button", onclick: async () => (await api.signOut(), signInPage()) }, "登出")));
    }
  } finally {
    if (mine === turn) root.removeAttribute("aria-busy");
  }
}

function door(...children) {
  turn++;
  root.removeAttribute("aria-busy");
  root.replaceChildren(h("div", { class: "door" }, seal(), h("h1", {}, "站滿台灣後台"), children));
}
/** Runs a sign-in step with its button held down. */
const step = (work) => async (event) => {
  event.preventDefault();
  const button = event.target.querySelector("button");
  button.disabled = true;
  toast.hidePopover();
  try {
    await work();
  } catch (cause) {
    if (cause.code === "unauthorized") return fail(cause);
    say(cause.message, true);
  }
  button.disabled = false;
};

function signInPage() {
  const email = h("input", { type: "email", id: "email", autocomplete: "username", required: true });
  const secret = h("input", { type: "password", id: "password", autocomplete: "current-password", required: true });
  door(h("form", { class: "form", onsubmit: step(async () => {
    await api.password(email.value.trim(), secret.value);
    try {
      await api.read("me");
      await refresh();
    } catch (cause) {
      if (cause.code === "second_factor") return await codePage();
      await api.signOut();
      throw cause;
    }
  }) }, h("label", { for: "email" }, "Email"), email, h("label", { for: "password" }, "密碼"), secret,
    h("button", { class: "primary" }, "登入")));
  email.focus();
}

async function codePage() {
  const factor = await api.secondFactor();
  const code = h("input", { type: "text", id: "code", inputmode: "numeric", autocomplete: "one-time-code", pattern: "[0-9]{6}", required: true });
  // Some apps copy the code with a space in the middle.
  code.addEventListener("input", () => {
    const digits = code.value.replace(/\D/g, "").slice(0, 6);
    if (digits !== code.value) code.value = digits;
  });
  door(
    factor.picture && [
      h("p", {}, "第一次登入，請用手機的驗證碼 App（1Password、Google Authenticator 都可以）掃這個圖。如果重新打開這一頁，圖會換新的，要再掃一次。"),
      h("img", { class: "qr", alt: "驗證碼設定圖", src: factor.picture.startsWith("data:") ? factor.picture : `data:image/svg+xml,${encodeURIComponent(factor.picture)}` }),
      h("details", {}, h("summary", {}, "不能掃的話"), h("p", {}, h("a", { href: factor.link }, "在這台裝置開啟驗證碼 App")), h("p", {}, "或手動輸入：", h("code", {}, factor.secret))),
    ],
    h("form", { class: "form", onsubmit: step(async () => {
      await api.verify(factor.id, code.value);
      await refresh();
    }) }, h("label", { for: "code" }, "驗證碼 App 上的 6 個數字"), code, h("button", { class: "primary" }, "確認"),
      h("button", { type: "button", onclick: async () => (await api.signOut(), signInPage()) }, "用別的帳號登入")),
  );
  code.focus();
}

// A page that shows this one inside itself could trick a click out of someone.
if (top !== self) root.replaceChildren(h("p", {}, "請直接開啟後台。"));
else {
  addEventListener("hashchange", () => (scrollTo(0, 0), refresh()));
  document.addEventListener("visibilitychange", () => {
    // Not while signing in: people leave to fetch the code.
    if (!document.hidden && root.querySelector("main") && !dialog.open && location.hash.match(/^(#overview|#system)?$/)) refresh();
  });
  refresh();
}
