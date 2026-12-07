import assert from "node:assert/strict";
import { test } from "node:test";
import { Result } from "@cprussin/option-result";
// The SDK does not export its internal system-call module, but the shell
// bundle uses the patched build and this test must exercise that exact code.
// @ts-expect-error internal module
import { system } from "../node_modules/@domicile-desktop/sdk/dist/desktop/system-calls.js";

type Request = Record<string, any> & { id: number };

const fakeHost = () => {
  const requests: Request[] = [];
  let systemListener: ((event: { data: string }) => void) | undefined;
  return {
    requests,
    callSystem(id: number, request: string) {
      requests.push({ id, ...(JSON.parse(request) as Record<string, any>) });
    },
    addEventListener(type: string, listener: (event: { data: string }) => void) {
      if (type === "system") systemListener = listener;
    },
    removeEventListener() {},
    fire(message: Record<string, any>) {
      systemListener?.({ data: JSON.stringify(message) });
    },
  };
};

test("the patched SDK keeps the sent number and sends an answer", async () => {
  const host = fakeHost();
  const calls = system(host);
  const pending = calls.shellCommands(
    [{ usage: "layout", description: "Switch layout." }],
    [{ mode: "default", chord: "Meta+Shift+l", action: "send-shell layout" }],
  );
  const subscribe = host.requests[0];
  assert.equal(subscribe?.call, "shell_commands");
  assert.equal(subscribe?.commands?.[0]?.usage, "layout");
  host.fire({
    type: "system_reply",
    id: subscribe.id,
    reply: { kind: "started" },
  });
  const result = await pending;
  assert.equal(result.isOk(), true);
  const listening = result.match({
    Ok: (value: any) => value,
    Err: (error: unknown) => {
      throw new Error(String(error));
    },
  });
  const reader = listening.items.getReader();
  host.fire({
    type: "system_event",
    id: subscribe.id,
    event: { kind: "shell_command", command: ["layout"], sent: 7 },
  });
  const next = await reader.read();
  assert.deepEqual(next.value, { sent: 7, words: ["layout"] });
  const answered = calls.answerShellCommand(7, Result.Ok("ran"));
  const answer = host.requests[1];
  assert.equal(answer?.call, "answer_shell_command");
  assert.equal(answer?.sent, 7);
  assert.equal(answer?.output, undefined);
  assert.equal(answer?.refused, undefined);
  host.fire({ type: "system_reply", id: answer.id, reply: { kind: "set" } });
  await answered;
  await reader.cancel();
  listening.stop();
});

test("a refused command answers with the reason", async () => {
  const host = fakeHost();
  const calls = system(host);
  const pending = calls.answerShellCommand(9, Result.Err("not now"));
  assert.deepEqual(host.requests[0], {
    id: host.requests[0]?.id,
    call: "answer_shell_command",
    sent: 9,
    refused: "not now",
  });
  host.fire({
    type: "system_reply",
    id: host.requests[0]?.id ?? 0,
    reply: { kind: "set" },
  });
  await pending;
});
