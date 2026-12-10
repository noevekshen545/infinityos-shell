import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";
import {
  frameHasContent,
  looksLikeErrorDocument,
  probeFrameSource,
} from "../src/iframe-health";

const documentWith = (title: string, body: string): Document => {
  const window = new Window({ url: "http://127.0.0.1:8899/" });
  window.document.title = title;
  window.document.body.innerHTML = body;
  return window.document as unknown as Document;
};

test("a legitimate app body is not mistaken for an HTTP error page", () => {
  const pigment = documentWith(
    "Пигмент — графический редактор",
    `<header><b>Пигмент</b><button>Экспорт</button></header>
     <p>Error handling lives in the layers panel; open a project or import an image.</p>`,
  );
  assert.equal(looksLikeErrorDocument(pigment), false);
  assert.equal(frameHasContent(pigment), true);

  const calculator = documentWith("Квант — калькулятор", "<main><section class=device></section></main>");
  assert.equal(looksLikeErrorDocument(calculator), false);
  assert.equal(frameHasContent(calculator), true);
});

test("short 404/500 documents and engines are detected", () => {
  assert.equal(looksLikeErrorDocument(documentWith("404 Not Found", "404")), true);
  assert.equal(looksLikeErrorDocument(documentWith("Internal Server Error", "boom")), true);
  assert.equal(looksLikeErrorDocument(documentWith("", "404 Not Found")), true);
  assert.equal(looksLikeErrorDocument(documentWith("Pigment", "Not found")), false);
  assert.equal(
    looksLikeErrorDocument(
      documentWith(
        "Error tracker",
        "This application starts with the word error but is a real, long page. ".repeat(30),
      ),
    ),
    false,
  );
  assert.equal(looksLikeErrorDocument(documentWith("", "")), false);
  assert.equal(frameHasContent(documentWith("", "")), false);
});

test("the health probe distinguishes served pages, HTTP errors and an offline service", async () => {
  const origin = "http://127.0.0.1:8899";
  const ok = await probeFrameSource(`${origin}/pigment/`, {
    origin,
    fetchImpl: (async () => new Response("", { status: 200 })) as typeof fetch,
  });
  assert.deepEqual(ok, { state: "ok", status: 200 });

  const missing = await probeFrameSource(`${origin}/pigment/`, {
    origin,
    fetchImpl: (async () => new Response("", { status: 404 })) as typeof fetch,
  });
  assert.deepEqual(missing, { state: "http", status: 404 });

  const offline = await probeFrameSource(`${origin}/pigment/`, {
    origin,
    fetchImpl: (async () => {
      throw new Error("ECONNREFUSED");
    }) as typeof fetch,
  });
  assert.equal(offline.state, "offline");
  assert.match(offline.state === "offline" ? offline.error : "", /ECONNREFUSED/);

  let called = 0;
  const crossOrigin = await probeFrameSource("http://localhost:9000/pigment/", {
    origin,
    fetchImpl: (async () => {
      called += 1;
      return new Response("", { status: 200 });
    }) as typeof fetch,
  });
  assert.deepEqual(crossOrigin, { state: "unknown", reason: "cross-origin" });
  assert.equal(called, 0);
});
