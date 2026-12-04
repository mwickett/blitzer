import { stableEventId } from "../eventIds";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

it("gives the same key the same UUID every time, and other keys another", () => {
  const id = stableEventId("user_signed_up:user_1");
  expect(id).toMatch(UUID);
  expect(stableEventId("user_signed_up:user_1")).toBe(id);
  expect(stableEventId("user_signed_up:user_2")).not.toBe(id);
});
