// Tạo thẻ streak (Total / Current / Longest) từ contribution calendar của GitHub.
// Chạy trong workflow readme-cards.yml:  node .github/scripts/streak-card.mjs <username>
// Cần biến môi trường GITHUB_TOKEN. Ghi ra profile/streak-dark.svg và profile/streak-light.svg.
// Thay cho streak-stats.demolab.com (ảnh bị cache 24h và đếm thiếu contribution).

import { mkdirSync, writeFileSync } from "node:fs";

const user = process.argv[2];
const token = process.env.GITHUB_TOKEN;
if (!user || !token) {
  console.error("usage: GITHUB_TOKEN=... node streak-card.mjs <username>");
  process.exit(1);
}

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors ?? json));
  return json.data;
}

// --- Lấy toàn bộ lịch sử: mỗi truy vấn tối đa 1 năm -------------------------
const { user: info } = await gql(
  `query($login:String!){ user(login:$login){ createdAt contributionsCollection{ contributionYears } } }`,
  { login: user },
);
const years = info.contributionsCollection.contributionYears; // vd [2026, 2025]
const now = new Date();
const days = new Map(); // "YYYY-MM-DD" -> count
for (const y of years) {
  const from = new Date(Date.UTC(y, 0, 1));
  const to = y === now.getUTCFullYear() ? now : new Date(Date.UTC(y, 11, 31, 23, 59, 59));
  const data = await gql(
    `query($login:String!,$from:DateTime!,$to:DateTime!){ user(login:$login){
       contributionsCollection(from:$from,to:$to){ contributionCalendar{ weeks{ contributionDays{ date contributionCount } } } } } }`,
    { login: user, from: from.toISOString(), to: to.toISOString() },
  );
  for (const w of data.user.contributionsCollection.contributionCalendar.weeks)
    for (const d of w.contributionDays) days.set(d.date, d.contributionCount);
}

const dates = [...days.keys()].sort();
const today = dates.at(-1);
const total = [...days.values()].reduce((a, b) => a + b, 0);
const firstActive = dates.find((d) => days.get(d) > 0) ?? today;

// Current streak: hôm nay chưa có contribution thì chưa làm đứt chuỗi.
let i = dates.length - 1;
if (days.get(dates[i]) === 0) i--;
let curLen = 0, curStart = today, curEnd = i >= 0 ? dates[i] : today;
for (; i >= 0 && days.get(dates[i]) > 0; i--) { curLen++; curStart = dates[i]; }

// Longest streak
let best = { len: 0, start: today, end: today }, run = 0, runStart = null;
for (const d of dates) {
  if (days.get(d) > 0) {
    if (run === 0) runStart = d;
    run++;
    if (run > best.len) best = { len: run, start: runStart, end: d };
  } else run = 0;
}

// --- Định dạng ngày ----------------------------------------------------------
const M = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const thisYear = Number(today.slice(0, 4));
const fmt = (d, forceYear = false) => {
  const [y, m, dd] = d.split("-").map(Number);
  return `${M[m - 1]} ${dd}` + (forceYear || y !== thisYear ? `, ${y}` : "");
};
const range = (a, b) => (a === b ? fmt(a) : `${fmt(a)} - ${fmt(b)}`);
const n = (x) => x.toLocaleString("en-US");

// --- SVG -----------------------------------------------------------------------
function render(c) {
  const font = "'Segoe UI', Ubuntu, 'Helvetica Neue', Sans-Serif";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="495" height="195" viewBox="0 0 495 195" role="img" aria-labelledby="t">
  <title id="t">${user}: ${n(total)} contributions, current streak ${curLen} days, longest streak ${best.len} days</title>
  <!-- Tạo tự động bởi .github/scripts/streak-card.mjs — đừng sửa tay. -->
  <style>
    .num { font: 700 28px ${font}; fill: ${c.num}; }
    .lbl { font: 400 14px ${font}; fill: ${c.label}; }
    .cur { font: 700 14px ${font}; fill: ${c.accent}; }
    .date { font: 400 12px ${font}; fill: ${c.label}; }
  </style>
  <defs>
    <mask id="gap"><rect width="495" height="195" fill="#fff"/><circle cx="247.5" cy="29" r="11" fill="#000"/></mask>
  </defs>
  <line x1="165" y1="28" x2="165" y2="170" stroke="${c.stroke}" stroke-width="1"/>
  <line x1="330" y1="28" x2="330" y2="170" stroke="${c.stroke}" stroke-width="1"/>

  <g text-anchor="middle">
    <text class="num" x="82.5" y="79">${n(total)}</text>
    <text class="lbl" x="82.5" y="114">Total Contributions</text>
    <text class="date" x="82.5" y="145">${fmt(firstActive, true)} - Present</text>

    <circle cx="247.5" cy="71" r="40" fill="none" stroke="${c.accent}" stroke-width="5" mask="url(#gap)"/>
    <path transform="translate(239.5 19)" fill="${c.accent}" d="M8 0C9 3 13 5.5 13 10.5 13 14.2 10.8 16.5 8 16.5S3 14.2 3 10.5C3 8.6 3.8 7.1 4.9 6.1 5 7.9 5.9 9.1 6.9 9.4 6.3 6.5 6.9 2.6 8 0Z"/>
    <text class="num" x="247.5" y="81">${n(curLen)}</text>
    <text class="cur" x="247.5" y="135">Current Streak</text>
    <text class="date" x="247.5" y="160">${curLen ? range(curStart, curEnd) : fmt(today)}</text>

    <text class="num" x="412.5" y="79">${n(best.len)}</text>
    <text class="lbl" x="412.5" y="114">Longest Streak</text>
    <text class="date" x="412.5" y="145">${best.len ? range(best.start, best.end) : "-"}</text>
  </g>
</svg>
`;
}

mkdirSync("profile", { recursive: true });
writeFileSync("profile/streak-dark.svg",
  render({ accent: "#F97316", num: "#C9D1D9", label: "#8B949E", stroke: "#30363D" }));
writeFileSync("profile/streak-light.svg",
  render({ accent: "#EA580C", num: "#24292F", label: "#57606A", stroke: "#D0D7DE" }));
console.log(`total=${total} current=${curLen} (${curStart}..${curEnd}) longest=${best.len} (${best.start}..${best.end})`);
