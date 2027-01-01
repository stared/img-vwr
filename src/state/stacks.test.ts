import { describe, expect, it } from "vitest";

import type { FileEntry } from "../ipc";
import {
  collapseStacks,
  editedLeads,
  groupStacks,
  isRawEntry,
  leadOf,
  pairedName,
  siblingsOf,
  stackCaption,
  stackFormats,
  stackKeyOf,
} from "./stacks";

function file(path: string): FileEntry {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return {
    path,
    name,
    size: 1,
    modifiedMs: 0,
    formatHint: name.slice(name.lastIndexOf(".") + 1).toLowerCase(),
  };
}

const shoot = [
  file("/p/DSC_0001.JPG"),
  file("/p/DSC_0001.NEF"),
  file("/p/DSC_0002.JPG"),
  file("/p/DSC_0003.NEF"),
];

describe("stackKeyOf", () => {
  it("is the folder plus the name before the extension", () => {
    expect(stackKeyOf(file("/p/DSC_0001.NEF"))).toBe(stackKeyOf(file("/p/DSC_0001.JPG")));
  });

  it("keeps two shoots apart when a camera restarts its numbering", () => {
    expect(stackKeyOf(file("/monday/DSC_0001.NEF"))).not.toBe(
      stackKeyOf(file("/tuesday/DSC_0001.NEF")),
    );
  });

  it("copes with dots in the name and with no extension at all", () => {
    expect(stackKeyOf(file("/p/2026.08.02 walk.NEF"))).toBe("/p/2026.08.02 walk");
    expect(stackKeyOf(file("/p/scan"))).toBe("/p/scan");
  });
});

describe("collapseStacks", () => {
  it("shows the JPG of a pair by default and leaves lone files alone", () => {
    const collapsed = collapseStacks(shoot, {}, "jpg");
    expect(collapsed.map((e) => e.name)).toEqual([
      "DSC_0001.JPG",
      "DSC_0002.JPG",
      "DSC_0003.NEF",
    ]);
  });

  it("shows the raw file when the lead asks for it", () => {
    const collapsed = collapseStacks(shoot, {}, "raw");
    expect(collapsed.map((e) => e.name)).toEqual([
      "DSC_0001.NEF",
      "DSC_0002.JPG",
      "DSC_0003.NEF",
    ]);
  });

  it("keeps each stack where its first member sat, so the sort still holds", () => {
    const reversed = [...shoot].reverse();
    const collapsed = collapseStacks(reversed, {}, "raw");
    expect(collapsed.map((e) => e.name)).toEqual([
      "DSC_0003.NEF",
      "DSC_0002.JPG",
      "DSC_0001.NEF",
    ]);
  });

  it("shows the member that was picked instead, whatever the lead says", () => {
    const picked = collapseStacks(shoot, { "/p/DSC_0001": "/p/DSC_0001.NEF" }, "jpg");
    expect(picked.map((e) => e.name)).toEqual(["DSC_0001.NEF", "DSC_0002.JPG", "DSC_0003.NEF"]);
  });

  it("ignores a preference for a file the query has filtered away", () => {
    // The stored preference names the JPEG, which the filter removed.
    const onlyRaw = shoot.filter((e) => e.formatHint === "nef");
    const collapsed = collapseStacks(onlyRaw, { "/p/DSC_0001": "/p/DSC_0001.JPG" }, "jpg");
    expect(collapsed.map((e) => e.name)).toEqual(["DSC_0001.NEF", "DSC_0003.NEF"]);
  });

  it("changes nothing when a folder holds no pairs", () => {
    const singles = [file("/p/a.JPG"), file("/p/b.JPG")];
    expect(collapseStacks(singles, {}, "jpg")).toEqual(singles);
  });
});

describe("editedLeads", () => {
  it("keeps a pair on the JPEG that carries its only edits", () => {
    expect(editedLeads(shoot, new Set(["/p/DSC_0001.JPG"]))).toEqual({
      "/p/DSC_0001": "/p/DSC_0001.JPG",
    });
  });

  it("leaves the raw in front once it is edited too, and says nothing about lone files", () => {
    const edited = new Set(["/p/DSC_0001.JPG", "/p/DSC_0001.NEF", "/p/DSC_0002.JPG"]);
    expect(editedLeads(shoot, edited)).toEqual({});
  });
});

describe("leadOf", () => {
  it("gives each default its member: the JPG to send, the raw to edit", () => {
    const pair = [file("/p/x.JPG"), file("/p/x.NEF")];
    expect(leadOf(pair, undefined, "jpg")?.name).toBe("x.JPG");
    expect(leadOf(pair, undefined, "raw")?.name).toBe("x.NEF");
  });

  it("falls back to the first member when nothing matches the lead", () => {
    const finished = [file("/p/x.JPG"), file("/p/x.PNG")];
    expect(leadOf(finished, undefined, "raw")?.name).toBe("x.JPG");
    const negatives = [file("/p/x.NEF"), file("/p/x.DNG")];
    expect(leadOf(negatives, undefined, "jpg")?.name).toBe("x.NEF");
  });

  it("has no lead for an empty stack", () => {
    expect(leadOf([], undefined, "jpg")).toBeNull();
  });
});

it("keeps a movie separate from the matching phone still", () => {
  const still = file("/p/IMG_0001.HEIC");
  const clip = file("/p/IMG_0001.MOV");
  expect(siblingsOf([still, clip], still)).toEqual([]);
});

describe("isRawEntry", () => {
  it("knows a negative from a finished picture", () => {
    expect(isRawEntry(file("/p/a.NEF"))).toBe(true);
    expect(isRawEntry(file("/p/a.cr3"))).toBe(true);
    expect(isRawEntry(file("/p/a.JPG"))).toBe(false);
    expect(isRawEntry(file("/p/a.png"))).toBe(false);
  });
});

describe("siblingsOf and stackCaption", () => {
  it("shares the index across consumers and isolates a rescan or filtered subset", () => {
    const raw = file("/p/DSC_0001.NEF");
    const subset = shoot.filter((e) => e.formatHint === "nef");
    expect(groupStacks(shoot)).toBe(groupStacks(shoot));
    expect(siblingsOf(subset, raw)).toEqual([]);
    expect(siblingsOf([...subset, file("/p/DSC_0001.png")], raw)).toEqual([file("/p/DSC_0001.png")]);
    expect(siblingsOf(shoot, raw)).toEqual([file("/p/DSC_0001.JPG")]);
  });

  it("finds the other files that are the same photograph", () => {
    expect(siblingsOf(shoot, file("/p/DSC_0001.NEF")).map((e) => e.name)).toEqual([
      "DSC_0001.JPG",
    ]);
    expect(siblingsOf(shoot, file("/p/DSC_0002.JPG"))).toEqual([]);
  });

  it("says in words what else is in the stack, and nothing when it is alone", () => {
    expect(stackCaption(file("/p/DSC_0001.NEF"), [file("/p/DSC_0001.JPG")])).toBe(
      "DSC_0001.NEF +JPG",
    );
    expect(stackCaption(file("/p/DSC_0002.JPG"), [])).toBe("DSC_0002.JPG");
  });

  it("badges a pile by its formats, the shown one first", () => {
    expect(stackFormats(file("/p/DSC_0001.JPG"), [file("/p/DSC_0001.NEF")])).toBe("JPG+NEF");
    expect(stackFormats(file("/p/DSC_0001.NEF"), [file("/p/DSC_0001.JPG")])).toBe("NEF+JPG");
    expect(stackFormats(file("/p/DSC_0002.JPG"), [])).toBe("JPG");
  });

  it("names the photograph in every format it exists in", () => {
    expect(pairedName(file("/p/DSC_1234.JPG"), [file("/p/DSC_1234.NEF")])).toBe(
      "DSC_1234.JPG+NEF",
    );
    expect(pairedName(file("/p/DSC_1234.NEF"), [file("/p/DSC_1234.JPG")])).toBe(
      "DSC_1234.NEF+JPG",
    );
    expect(pairedName(file("/p/DSC_0002.JPG"), [])).toBe("DSC_0002.JPG");
  });
});
