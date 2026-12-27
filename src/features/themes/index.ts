import { registerCommand } from "../../registry/commands";
import { settingsStore } from "../../state/settingsStore";
import "./christmas.css";
import "./silver.css";

export function registerThemes() {
  const settings = settingsStore(
    "imgvwr.theme",
    { base: "amber", christmas: "seasonal" },
    { base: ["amber", "silver"], christmas: ["seasonal", "on", "off"] },
    { base: "baseTheme", christmas: "christmas" },
  );
  const december = new Date().getMonth() === 11;
  const apply = ({ base, christmas }: { base: string; christmas: string }) => {
    const holiday = christmas === "seasonal" ? december : christmas === "on";
    document.documentElement.dataset.theme = holiday ? "christmas" : base;
  };
  apply(settings.getState());
  settings.subscribe(apply);

  for (const [base, title] of [
    ["amber", "Use Amber Theme (Dark)"],
    ["silver", "Use Silver Theme (Light)"],
  ] as const) {
    registerCommand({
      id: `theme.${base}`,
      title,
      keywords: ["appearance", "colors"],
      input: null,
      menus: [],
      when: () => true,
      run: () => settings.setState({ base, christmas: "off" }),
    });
  }

  registerCommand({
    id: "theme.christmas",
    title: "Toggle Christmas Theme",
    keywords: ["xmas", "holiday", "winter", "appearance"],
    input: null,
    menus: [],
    when: () => true,
    run: () => {
      const enable = document.documentElement.dataset.theme !== "christmas";
      settings.setState({ christmas: enable === december ? "seasonal" : enable ? "on" : "off" });
    },
  });
}
