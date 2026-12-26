import * as api from "./api.js?v=ab09a2456412";
import * as words from "./words.js?v=ab09a2456412";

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

async function playerPage(code) {
  const p = await api.read("player", { player_id: code });
  const amount = h("input", { type: "number", id: "amount", step: 1, min: -2000, max: 2000, inputmode: "numeric", placeholder: "例如 30，收回填 -30" });
  const note = h("input", { type: "text", id: "note", maxlength: 100, placeholder: "例如：付款成功但沒收到" });
  return [
    h("a", { class: "back", href: "#players" }, "回玩家列表"),
    h("h1", {}, p.nickname ?? "還沒取暱稱", " ", h("small", {}, p.player_id), p.excluded && tag("自己人")),
    facts([
      p.level !== null && ["等級", number(p.level)],
      ["章", number(p.stamps)],
      p.shells !== null && ["貝殼", number(p.shells)],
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
    me.features.gifts && section("補貝殼或收回", "只用在付款出錯這類情況。玩家的紀錄會顯示「官方調整」",
      h("form", { class: "form", onsubmit: (event) => {
        event.preventDefault();
        const value = Number(amount.value);
        const why = note.value.trim();
        if (!Number.isInteger(value) || !value || !why) return say("請填貝殼數和原因", true);
        if (p.shells + value < 0) return say(`最多只能收回 ${number(Math.max(p.shells, 0))} 貝殼`, true);
        confirmChange({
          title: value > 0 ? `送 ${value} 貝殼` : `收回 ${-value} 貝殼`,
          body: h("p", {}, `給 ${p.nickname ?? p.player_id}，餘額從 ${number(p.shells)} 變成 ${number(p.shells + value)}。原因：${why}`),
          button: value > 0 ? "送出" : "收回", danger: value < 0,
          op: "give_shells", input: { player_id: p.player_id, amount: value, note: why },
        });
      } },
        h("label", { for: "amount" }, "貝殼數"), amount,
        h("label", { for: "note" }, "原因（只有你看得到）"), note,
        h("button", { class: "primary" }, "繼續"))),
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
function editDialog(title, op, fields, values, done) {
  const save = h("button", { class: "primary" }, "儲存");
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

function logDetail({ action, detail: d }) {
  switch (action) {
    case "give_shells": return `${d.amount > 0 ? "+" : ""}${d.amount} 貝殼，${d.note}`;
    case "exclude_player": return d.excluded ? "標成自己人" : "取消自己人";
    case "review": return `${{ nickname: "暱稱", comment: "心得", note: "留言" }[d.kind]}，${d.keep ? "沒問題" : "移除"}`;
    case "save_event": return `${d.enabled ? "開放" : "關閉"}，${date(d.starts_at)} 到 ${date(d.ends_at)}`;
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
    const main = h("main", {}, name !== "player" && h("h1", {}, pages[current][0]), content);
    root.replaceChildren(
      h("header", {},
        h("div", { class: "brand" }, seal(), h("strong", {}, "站滿台灣後台")),
        h("nav", { "aria-label": "後台" }, Object.entries(pages).filter(([key]) => key !== "shop" || me.features.shop).map(([key, [title]]) =>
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
