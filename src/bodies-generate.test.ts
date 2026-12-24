import { expect, test } from "vitest";
import { bodiesOf, generateBodies } from "#/bodies-generate.ts";

const body = {
  type: "object",
  required: ["name", "channelIds"],
  properties: {
    id: { type: "string" },
    name: { type: "string", maxLength: 80, description: "What the set is called. Shown in lists." },
    channelIds: { type: "array", items: { type: "string" } },
    at: { type: "string", format: "date-time" },
    mode: { enum: ["draft", "schedule"], default: "schedule" },
    patch: {
      type: "object",
      required: ["buttons"],
      properties: {
        buttons: {
          type: "array",
          items: { type: "object", properties: { label: { type: "string" } } },
        },
      },
    },
  },
};
const doc = {
  paths: {
    "/sets": {
      get: { operationId: "channelSets.list" },
      post: {
        operationId: "channelSets.save",
        requestBody: { content: { "application/json": { schema: body } } },
      },
    },
  },
};

test("an operation's body fields, two levels deep, and an example of the required ones", () => {
  const { "channelSets.save": save, ...others } = bodiesOf(doc);
  expect(others).toEqual({});
  expect(save?.fields).toEqual([
    ["id", "string", 0],
    ["name", "string (at most 80 characters)", 1, "What the set is called"],
    ["channelIds", "array of string", 1],
    ["at", "ISO 8601 time", 0],
    ["mode", '"draft" | "schedule"', 0],
    ["patch", "object", 0],
    // the buttons' own fields are a third level: "object" says the rest
    ["patch.buttons", "array of object", 1],
  ]);
  expect(save?.example).toEqual({ name: "<name>", channelIds: ["<channelId>"] });
  expect(generateBodies(doc)).toContain('  "channelSets.save": {"fields":[["id","string",0],');
});
