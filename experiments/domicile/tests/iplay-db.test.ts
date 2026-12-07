import assert from "node:assert/strict";
import { test } from "node:test";
import { parseLaunchOption } from "../src/iplay-db";

test("ProtonDB launch options become IPlay env and arguments", () => {
  const plain = parseLaunchOption("--use-d3d11");
  assert.deepEqual(plain.env, []);
  assert.equal(plain.args, "--use-d3d11");

  const gamemode = parseLaunchOption("PROTON_ENABLE_WAYLAND=1 gamemoderun %command% --use-d3d11");
  assert.deepEqual(gamemode.env, ["PROTON_ENABLE_WAYLAND=1", "PW_USE_GAMEMODE=1"]);
  assert.equal(gamemode.args, "--use-d3d11");

  const mango = parseLaunchOption("mangohud %command%");
  assert.deepEqual(mango.env, ["PW_MANGOHUD=1"]);
  assert.equal(mango.args, "");

  const vkd3d = parseLaunchOption("VKD3D_CONFIG=descriptor_heap %command%");
  assert.deepEqual(vkd3d.env, ["VKD3D_CONFIG=descriptor_heap"]);
  assert.equal(vkd3d.args, "");
});

test("ProtonDB launch parser keeps quoted arguments and skips unset", () => {
  const parsed = parseLaunchOption('unset SDL_VIDEODRIVER; %command% --arg="hello world"');
  assert.deepEqual(parsed.env, []);
  assert.equal(parsed.args, "'--arg=hello world'");
});

test("ProtonDB launch arguments are shell-safe", () => {
  const parsed = parseLaunchOption("%command% --name='two words' --x;rm -rf ~");
  assert.equal(parsed.args, "'--name=two words' '--x;rm' -rf '~'");
});
