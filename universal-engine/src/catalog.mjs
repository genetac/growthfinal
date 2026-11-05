import data from "./catalog-data.json" with { type: "json" };
import { fail, id, int } from "./core.mjs";
export class Catalog {
  constructor(engine) {
    this.e = engine;
  }
  describe() {
    return structuredClone(data);
  }
  async select(
    token,
    business,
    key,
    { id: selectionId, selected, expected = 0 },
  ) {
    id(selectionId);
    int(expected, "revision");
    if (
      !Array.isArray(selected) ||
      selected.length > 83 ||
      new Set(selected).size !== selected.length ||
      selected.some((x) => !data.modules.some((m) => m.id === x))
    )
      fail("invalid_input", "Unknown or duplicate module");
    return this.e.execute(
      token,
      "catalog.select",
      business,
      key,
      { id: selectionId, selected, expected },
      async (s) => {
        const b = await this.e.required(s, business, "business", business);
        if (!b.data.identityConfirmed) fail("identity_unconfirmed");
        return {
          changes: [
            {
              type: "module-selection",
              id: selectionId,
              expected,
              data: {
                selected,
                mode: "proposed-selection",
                installedByThisCommand: false,
                foundations: data.foundations,
              },
            },
          ],
          events: [
            { kind: "catalog.selection-recorded", subject: selectionId },
          ],
          result: {
            id: selectionId,
            revision: expected + 1,
            selected,
            mode: "proposed-selection",
          },
        };
      },
    );
  }
}
