import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
const html = readFileSync(
  new URL("./fixtures/blog.html", import.meta.url),
  "utf8",
);
const bundle = readFileSync(
  new URL("../src/index.user.js", import.meta.url),
  "utf8",
);

test("the installed script offers my posts on a discussion without querying them", () => {
  const dom = new JSDOM(
    `<div id="headerNeue2"><ul id="badgeUserPanel"><li class="group">
      <a href="https://chii.in/user/123/blog">日志</a>
    </li></ul></div>`,
    { url: "https://chii.in/group/topic/42#posts", runScripts: "outside-only" },
  );
  const { window } = dom;
  let requests = 0;
  window.fetch = () => requests++;
  window.eval(bundle);
  const link = [...window.document.links].find((a) => a.textContent === "帖子");
  assert.equal(link.href, "https://chii.in/user/123#posts");
  assert.equal(requests, 0);
  window.close();
});

test("installable bundle handles another host, both streams, category navigation and exit", async () => {
  const friend = html.replace(
    /<div class="columns columns-center">[\s\S]*?(?=<div id="footer">)/,
    '<div class="columns clearit"><div id="columnUserSingle" class="column"><ul id="memberUserList"><li>好友</li></ul></div></div>',
  );
  const dom = new JSDOM(friend, {
    url: "https://chii.in/user/sai/friends#posts",
    runScripts: "outside-only",
  });
  dom.window.scrollTo = () => {};
  const requests = [];
  dom.window.fetch = async (url, init) => {
    const u = new URL(url);
    requests.push({
      kind: u.pathname.endsWith("group-topics") ? "group" : "subject",
      credentials: init.credentials,
    });
    return {
      ok: true,
      json: async () => ({
        data: [],
        pagination: {
          total: 0,
          offset: Number(u.searchParams.get("offset")),
          limit: Number(u.searchParams.get("limit")),
          totalIsEstimate: false,
        },
        meta: { executionMs: 0 },
      }),
    };
  };
  const columns = dom.window.document.querySelector(".columns");
  dom.window.eval(bundle);
  for (let i = 0; i < 4; i++)
    await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(requests, [
    { kind: "group", credentials: "omit" },
    { kind: "subject", credentials: "omit" },
  ]);
  assert.equal(
    dom.window.document.querySelectorAll("[data-user-topics-subnav] a").length,
    4,
  );
  dom.window.location.hash = "#posts/group";
  dom.window.dispatchEvent(new dom.window.HashChangeEvent("hashchange"));
  for (let i = 0; i < 4; i++)
    await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(
    dom.window.document.querySelector("[data-user-topics-subnav] a.focus").hash,
    "#posts/group",
  );
  dom.window.location.hash = "#elsewhere";
  dom.window.dispatchEvent(new dom.window.HashChangeEvent("hashchange"));
  assert.equal(dom.window.document.querySelector(".columns"), columns);
  assert.equal(
    dom.window.document.querySelector("[data-user-topics-view]"),
    null,
  );
  dom.window.close();
});
